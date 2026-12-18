/**
 * Webhook HTTPS da WhatsApp Cloud API (Meta).
 *
 * GET  — verificação (hub.challenge) com META_WA_VERIFY_TOKEN
 * POST — mensagens / button_reply → aceite ou recusa de convite de evento
 *
 * URL (produção): https://us-central1-<project>.cloudfunctions.net/whatsappWebhook
 */
import { onRequest } from 'firebase-functions/v2/https'
import { logger } from 'firebase-functions'
import { getAuth } from 'firebase-admin/auth'
import { FieldValue, getFirestore, type DocumentData } from 'firebase-admin/firestore'
import { HttpsError } from 'firebase-functions/v2/https'
import {
  acceptInviteAsAdmin,
  declineInviteById,
} from './inviteAcceptance'
import { parseInviteButtonId } from './inviteWhatsApp'
import { parseGuestRsvpButtonId } from './guestWhatsApp'
import { isChannelEnabled } from './notificationPrefs'
import {
  getMetaVerifyToken,
  normalizePhoneE164,
  sendTextMessage,
  verifyMetaWebhookSignature,
} from './metaWhatsApp'

const db = getFirestore()

function appOrigin(): string {
  return (process.env.APP_ORIGIN || 'https://app.promoverexperience.com.br').replace(/\/+$/, '')
}

function inviteCadastroLink(token: string): string {
  return `${appOrigin()}/cadastro?invite=${encodeURIComponent(token)}`
}

async function findPendingInviteForWhatsApp(input: {
  inviteId?: string
  phoneE164: string | null
}): Promise<{ id: string; data: DocumentData } | null> {
  if (input.inviteId) {
    const snap = await db.collection('invites').doc(input.inviteId).get()
    if (snap.exists && snap.get('status') === 'pending') {
      return { id: snap.id, data: snap.data() ?? {} }
    }
  }
  if (!input.phoneE164) return null
  const byPhone = await db
    .collection('invites')
    .where('phoneE164', '==', input.phoneE164)
    .where('status', '==', 'pending')
    .limit(5)
    .get()
  if (byPhone.empty) return null
  // Prefer client+visit invites
  const client = byPhone.docs.find((d) => d.get('role') === 'client' && d.get('visitId'))
  const doc = client ?? byPhone.docs[0]
  return { id: doc.id, data: doc.data() }
}

function extractButtonPayload(message: Record<string, unknown>): string | null {
  const interactive = message.interactive as Record<string, unknown> | undefined
  if (interactive?.type === 'button_reply') {
    const reply = interactive.button_reply as { id?: string; title?: string } | undefined
    return reply?.id || reply?.title || null
  }
  if (message.type === 'button') {
    const button = message.button as { payload?: string; text?: string } | undefined
    return button?.payload || button?.text || null
  }
  const textBody = (message.text as { body?: string } | undefined)?.body?.trim()
  if (textBody && /^(aceitar|sim|confirmar|confirmar presen[cç]a|accept|vou)$/i.test(textBody)) {
    return textBody
  }
  if (textBody && /^(recusar|não|nao|não vou|nao vou|não poderei ir|nao poderei ir|decline|recuso)$/i.test(textBody)) {
    return textBody
  }
  return null
}

async function findGuestLinkForWhatsApp(input: {
  visitVisitorId?: string
  phoneE164: string | null
}): Promise<{ id: string; data: DocumentData } | null> {
  if (input.visitVisitorId) {
    const snap = await db.collection('visitVisitors').doc(input.visitVisitorId).get()
    if (snap.exists) {
      return { id: snap.id, data: snap.data() ?? {} }
    }
  }
  if (!input.phoneE164) return null
  const snap = await db
    .collection('visitVisitors')
    .where('whatsappPhoneE164', '==', input.phoneE164)
    .limit(10)
    .get()
  if (snap.empty) return null

  const sorted = [...snap.docs].sort((a, b) => {
    const aPending = a.get('rsvpStatus') === 'pending' || !a.get('rsvpStatus') ? 1 : 0
    const bPending = b.get('rsvpStatus') === 'pending' || !b.get('rsvpStatus') ? 1 : 0
    if (aPending !== bPending) return bPending - aPending
    const aSent = String(a.get('whatsappSentAt') ?? '')
    const bSent = String(b.get('whatsappSentAt') ?? '')
    return bSent.localeCompare(aSent)
  })
  const top = sorted[0]
  return top ? { id: top.id, data: top.data() } : null
}

async function handleGuestRsvp(
  guestLink: { id: string; data: DocumentData },
  action: 'confirm' | 'decline',
  phoneE164: string | null,
): Promise<void> {
  const nextStatus = action === 'confirm' ? 'confirmed' : 'declined'
  const visitId = String(guestLink.data.visitId ?? '')
  const visitorId = String(guestLink.data.visitorId ?? '')

  await db.collection('visitVisitors').doc(guestLink.id).update({
    rsvpStatus: nextStatus,
    rsvpRespondedAt: new Date().toISOString(),
    rsvpVia: 'whatsapp',
    updatedAt: FieldValue.serverTimestamp(),
  })

  // Sincroniza também visitGuestLinks vinculados a este visitante/experiência, se existir.
  if (visitId && visitorId) {
    try {
      const portalLinks = await db
        .collection('visitGuestLinks')
        .where('visitId', '==', visitId)
        .where('visitorId', '==', visitorId)
        .limit(5)
        .get()
      await Promise.all(
        portalLinks.docs.map((docSnap) =>
          docSnap.ref.update({
            confirmationStatus: nextStatus,
            updatedAt: FieldValue.serverTimestamp(),
          }),
        ),
      )
    } catch (error) {
      logger.warn('whatsappWebhook: falha ao sincronizar visitGuestLinks', error)
    }
  }

  let experienceTitle = 'a experiência'
  let visitorName = 'Visitante'
  let ownerId = String(guestLink.data.ownerId ?? '')

  try {
    const [visitSnap, visitorSnap] = await Promise.all([
      visitId ? db.collection('visits').doc(visitId).get() : Promise.resolve(null),
      visitorId ? db.collection('visitors').doc(visitorId).get() : Promise.resolve(null),
    ])
    if (visitSnap?.exists) {
      experienceTitle = String(visitSnap.get('title') ?? experienceTitle)
      ownerId = String(visitSnap.get('ownerId') ?? ownerId)
    }
    if (visitorSnap?.exists) {
      visitorName = String(visitorSnap.get('name') ?? visitorName)
    }
  } catch (error) {
    logger.warn('whatsappWebhook: falha ao carregar nomes para resposta RSVP', error)
  }

  if (ownerId && visitId) {
    try {
      if (await isChannelEnabled(ownerId, 'bell', 'guest_confirmed')) {
        await db.collection('notifications').add({
          recipientId: ownerId,
          type: 'guest_confirmed',
          title:
            nextStatus === 'confirmed'
              ? 'Visitante confirmou presença via WhatsApp'
              : 'Visitante recusou convite via WhatsApp',
          body: `${visitorName} ${nextStatus === 'confirmed' ? 'confirmou presença' : 'informou que não poderá ir'} em "${experienceTitle}".`,
          visitId,
          entityId: guestLink.id,
          href: `/experiencias/${visitId}`,
          read: false,
          createdAt: FieldValue.serverTimestamp(),
        })
      }
    } catch (error) {
      logger.warn('whatsappWebhook: falha ao criar notificação de RSVP', error)
    }
  }

  if (phoneE164) {
    const reply =
      nextStatus === 'confirmed'
        ? `Presença confirmada para "${experienceTitle}"! Obrigado pela confirmação.`
        : `Registramos que você não poderá comparecer a "${experienceTitle}". Obrigado por nos avisar.`
    await sendTextMessage(phoneE164, reply)
  }
}

async function handleInviteAccept(invite: {
  id: string
  data: DocumentData
}, fromE164: string | null): Promise<void> {
  const token = String(invite.data.token ?? '')
  const email = String(invite.data.email ?? '').trim().toLowerCase()
  const phoneE164 =
    fromE164 ||
    normalizePhoneE164(String(invite.data.phoneE164 ?? invite.data.phone ?? ''))

  if (!token || !email) {
    if (phoneE164) {
      await sendTextMessage(
        phoneE164,
        'Não foi possível processar este convite. Peça um novo link à organização.',
      )
    }
    return
  }

  try {
    const authUser = await getAuth().getUserByEmail(email)
    await acceptInviteAsAdmin({
      token,
      uid: authUser.uid,
      email,
      name: authUser.displayName || undefined,
      acceptedVia: 'whatsapp',
      phoneE164,
    })
    if (phoneE164) {
      await sendTextMessage(
        phoneE164,
        'Convite aceito! Você já está vinculado ao evento no Promover Experience.',
      )
    }
  } catch (error) {
    const code =
      error && typeof error === 'object' && 'code' in error
        ? String((error as { code: unknown }).code)
        : ''
    // Conta ainda não existe → link de cadastro
    if (code === 'auth/user-not-found' || /user-not-found/i.test(String(error))) {
      const link = inviteCadastroLink(token)
      if (phoneE164) {
        await sendTextMessage(
          phoneE164,
          `Para aceitar, crie sua conta (ou entre) neste link:\n${link}`,
        )
      }
      return
    }
    if (error instanceof HttpsError) {
      if (phoneE164) {
        await sendTextMessage(phoneE164, error.message)
      }
      return
    }
    logger.error('whatsappWebhook accept failed', error)
    if (phoneE164) {
      const link = inviteCadastroLink(token)
      await sendTextMessage(
        phoneE164,
        `Não foi possível aceitar automaticamente. Abra o link para concluir:\n${link}`,
      )
    }
  }
}

async function handleInviteDecline(inviteId: string, phoneE164: string | null): Promise<void> {
  try {
    const result = await declineInviteById({ inviteId, declinedVia: 'whatsapp' })
    if (phoneE164) {
      await sendTextMessage(
        phoneE164,
        result.status === 'already_closed'
          ? 'Este convite já estava encerrado.'
          : 'Convite recusado. Obrigado pela resposta.',
      )
    }
  } catch (error) {
    logger.error('whatsappWebhook decline failed', error)
    if (phoneE164) {
      const message =
        error instanceof HttpsError
          ? error.message
          : 'Não foi possível recusar o convite. Tente pelo link do e-mail.'
      await sendTextMessage(phoneE164, message)
    }
  }
}

async function processInboundMessage(message: Record<string, unknown>, waId: string): Promise<void> {
  const phoneE164 = normalizePhoneE164(waId)
  const payload = extractButtonPayload(message)
  if (!payload) {
    logger.info('whatsappWebhook: mensagem ignorada (sem botão/comando)', {
      type: message.type,
      from: waId,
    })
    return
  }

  // 1) Resposta explícita de botão de convidado/visitante (GUEST_CONFIRM:<id> / GUEST_DECLINE:<id>)
  const guestParsed = parseGuestRsvpButtonId(payload)
  if (guestParsed?.visitVisitorId) {
    const guestLink = await findGuestLinkForWhatsApp({
      visitVisitorId: guestParsed.visitVisitorId,
      phoneE164,
    })
    if (guestLink) {
      await handleGuestRsvp(guestLink, guestParsed.action, phoneE164)
      return
    }
  }

  // 2) Resposta explícita de botão de convite de conta de cliente (ACCEPT_INVITE:<id> / DECLINE_INVITE:<id>)
  const inviteParsed = parseInviteButtonId(payload)
  if (inviteParsed?.inviteId) {
    const invite = await findPendingInviteForWhatsApp({
      inviteId: inviteParsed.inviteId,
      phoneE164,
    })
    if (invite) {
      if (inviteParsed.action === 'decline') {
        await handleInviteDecline(invite.id, phoneE164)
      } else {
        await handleInviteAccept(invite, phoneE164)
      }
      return
    }
  }

  // 3) Botão de template sem ID ou texto livre ("Sim", "Confirmar", "Não"):
  // prioriza convite de visitante pendente para este número; se não houver, tenta convite de cliente.
  if (guestParsed) {
    const guestLink = await findGuestLinkForWhatsApp({ phoneE164 })
    if (guestLink) {
      await handleGuestRsvp(guestLink, guestParsed.action, phoneE164)
      return
    }
  }

  const action =
    inviteParsed?.action ??
    (/accept|aceitar|sim|confirmar/i.test(payload)
      ? 'accept'
      : /decline|recusar|n[aã]o|nao/i.test(payload)
        ? 'decline'
        : null)
  if (!action) return

  const invite = await findPendingInviteForWhatsApp({ phoneE164 })
  if (!invite) {
    if (phoneE164) {
      await sendTextMessage(
        phoneE164,
        'Não encontrei um convite pendente para este número. Em caso de dúvida, fale com a organização.',
      )
    }
    return
  }

  if (action === 'decline') {
    await handleInviteDecline(invite.id, phoneE164)
    return
  }
  await handleInviteAccept(invite, phoneE164)
}

export const whatsappWebhook = onRequest({ invoker: 'public' }, async (req, res) => {
  if (req.method === 'GET') {
    const mode = String(req.query['hub.mode'] ?? '')
    const token = String(req.query['hub.verify_token'] ?? '')
    const challenge = String(req.query['hub.challenge'] ?? '')
    const expected = getMetaVerifyToken()
    if (mode === 'subscribe' && expected && token === expected) {
      res.status(200).send(challenge)
      return
    }
    res.status(403).send('Forbidden')
    return
  }

  if (req.method !== 'POST') {
    res.status(405).send('Method Not Allowed')
    return
  }

  const rawBody =
    typeof req.rawBody !== 'undefined'
      ? req.rawBody
      : typeof req.body === 'string'
        ? req.body
        : JSON.stringify(req.body ?? {})
  const signature = req.get('x-hub-signature-256') ?? undefined
  if (!verifyMetaWebhookSignature(rawBody, signature)) {
    res.status(401).send('Invalid signature')
    return
  }

  const body = typeof req.body === 'object' && req.body ? req.body : {}
  try {
    const entries = Array.isArray((body as { entry?: unknown }).entry)
      ? ((body as { entry: unknown[] }).entry as Array<Record<string, unknown>>)
      : []
    for (const entry of entries) {
      const changes = Array.isArray(entry.changes) ? entry.changes : []
      for (const change of changes as Array<Record<string, unknown>>) {
        const value = change.value as Record<string, unknown> | undefined
        const messages = Array.isArray(value?.messages) ? value!.messages : []
        for (const message of messages as Array<Record<string, unknown>>) {
          const from = String(message.from ?? '')
          if (!from) continue
          await processInboundMessage(message, from)
        }
      }
    }
  } catch (error) {
    logger.error('whatsappWebhook processing error', error)
  }

  // Sempre 200 para a Meta não reenviar em loop por erro de negócio
  res.status(200).json({ ok: true })
})
