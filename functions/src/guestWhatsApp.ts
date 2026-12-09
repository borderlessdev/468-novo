/**
 * Convite e confirmação de presença (Sim / Não) via WhatsApp Cloud API (Meta)
 * para visitantes vinculados a visitas ou eventos (`visitVisitors`).
 */
import { HttpsError, onCall } from 'firebase-functions/v2/https'
import { onDocumentCreated } from 'firebase-functions/v2/firestore'
import { logger } from 'firebase-functions'
import { FieldValue, getFirestore } from 'firebase-admin/firestore'
import {
  getMetaWhatsAppConfigStatus,
  normalizePhoneE164,
  sendInteractiveButtons,
  sendTemplateMessage,
  type MetaWaSendStatus,
} from './metaWhatsApp'
import { callerIsPlatformAdmin } from './platformAdmin'

const db = getFirestore()

export function guestConfirmButtonId(visitVisitorId: string): string {
  return `GUEST_CONFIRM:${visitVisitorId}`
}

export function guestDeclineButtonId(visitVisitorId: string): string {
  return `GUEST_DECLINE:${visitVisitorId}`
}

export function parseGuestRsvpButtonId(
  raw: string | undefined,
): { action: 'confirm' | 'decline'; visitVisitorId?: string } | null {
  if (!raw) return null
  const trimmed = raw.trim()
  if (trimmed.startsWith('GUEST_CONFIRM:')) {
    return { action: 'confirm', visitVisitorId: trimmed.slice('GUEST_CONFIRM:'.length) }
  }
  if (trimmed.startsWith('GUEST_DECLINE:')) {
    return { action: 'decline', visitVisitorId: trimmed.slice('GUEST_DECLINE:'.length) }
  }
  if (/^(confirmar presen[cç]a|confirmar|sim|vou|estarei l[aá]|presen[cç]a confirmada)$/i.test(trimmed)) {
    return { action: 'confirm' }
  }
  if (/^(n[aã]o poderei ir|n[aã]o vou|n[aã]o|nao|recusar|recuso)$/i.test(trimmed)) {
    return { action: 'decline' }
  }
  return null
}

function formatDateBr(iso?: string): string {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return ''
  const [y, m, d] = iso.split('-')
  return `${d}/${m}/${y}`
}

function formatExperiencePeriod(startDate?: string, endDate?: string): string {
  const start = formatDateBr(startDate)
  const end = formatDateBr(endDate)
  if (start && end && start !== end) return `${start} a ${end}`
  return start || end || 'a confirmar'
}

export async function sendGuestWhatsAppByLinkId(visitVisitorId: string): Promise<{
  status: MetaWaSendStatus
  detail?: string
  messageId?: string
}> {
  const linkRef = db.collection('visitVisitors').doc(visitVisitorId)
  const linkSnap = await linkRef.get()
  if (!linkSnap.exists) {
    return { status: 'error', detail: 'Vínculo de visitante não encontrado.' }
  }

  const linkData = linkSnap.data() ?? {}
  const visitId = String(linkData.visitId ?? '')
  const visitorId = String(linkData.visitorId ?? '')
  if (!visitId || !visitorId) {
    return { status: 'error', detail: 'Vínculo incompleto (visitId/visitorId ausente).' }
  }

  const [visitSnap, visitorSnap] = await Promise.all([
    db.collection('visits').doc(visitId).get(),
    db.collection('visitors').doc(visitorId).get(),
  ])
  if (!visitSnap.exists || !visitorSnap.exists) {
    return { status: 'error', detail: 'Experiência ou visitante não encontrado.' }
  }

  const visitData = visitSnap.data() ?? {}
  const visitorData = visitorSnap.data() ?? {}
  const rawPhone = String(visitorData.whatsapp ?? visitorData.phone ?? '').trim()
  const phoneE164 = normalizePhoneE164(rawPhone)

  if (!phoneE164) {
    await linkRef.update({
      whatsappSendStatus: 'skipped_no_phone',
      whatsappError: 'Visitante sem WhatsApp/telefone válido.',
      updatedAt: FieldValue.serverTimestamp(),
    })
    return { status: 'skipped_no_phone', detail: 'Visitante sem WhatsApp/telefone válido.' }
  }

  const config = getMetaWhatsAppConfigStatus()
  if (!config.configured) {
    await linkRef.update({
      whatsappPhoneE164: phoneE164,
      whatsappSendStatus: 'skipped_no_provider',
      whatsappError: config.hint ?? 'Meta WhatsApp não configurado.',
      rsvpStatus: linkData.rsvpStatus ?? 'pending',
      updatedAt: FieldValue.serverTimestamp(),
    })
    return {
      status: 'skipped_no_provider',
      detail: config.hint ?? 'Meta WhatsApp não configurado.',
    }
  }

  const visitorName = String(visitorData.name ?? 'Convidado').trim()
  const experienceTitle = String(visitData.title ?? 'Experiência').trim()
  const isEvent = visitData.eventKind === 'evento'
  const experienceNoun = isEvent ? 'evento' : 'visita'
  const periodLabel = formatExperiencePeriod(
    visitData.startDate ? String(visitData.startDate) : undefined,
    visitData.endDate ? String(visitData.endDate) : undefined,
  )
  const locationParts = [
    visitData.city ? String(visitData.city).trim() : '',
    visitData.state ? String(visitData.state).trim() : '',
  ].filter(Boolean)
  const locationLabel = locationParts.length > 0 ? locationParts.join('/') : 'a confirmar'

  const templateResult = await sendTemplateMessage({
    to: phoneE164,
    templateName: config.guestTemplateName,
    languageCode: config.guestTemplateLang,
    bodyParameters: [visitorName, experienceTitle, periodLabel, locationLabel],
  })

  if (templateResult.status === 'sent') {
    // Best-effort: botões interativos caso haja janela de 24h aberta (fora da janela,
    // os quick-reply buttons do template Meta cobrem o fluxo).
    await sendInteractiveButtons({
      to: phoneE164,
      bodyText: `Olá, ${visitorName}! Você foi convidado(a) para ${isEvent ? 'o' : 'a'} ${experienceNoun} "${experienceTitle}" (${periodLabel} · ${locationLabel}). Você confirma sua presença?`,
      buttons: [
        { id: guestConfirmButtonId(visitVisitorId), title: 'Confirmar presença' },
        { id: guestDeclineButtonId(visitVisitorId), title: 'Não poderei ir' },
      ],
    })

    await linkRef.update({
      whatsappPhoneE164: phoneE164,
      whatsappSendStatus: 'sent',
      whatsappMessageId: templateResult.messageId ?? null,
      whatsappSentAt: new Date().toISOString(),
      whatsappError: FieldValue.delete(),
      rsvpStatus:
        linkData.rsvpStatus === 'confirmed' || linkData.rsvpStatus === 'declined'
          ? linkData.rsvpStatus
          : 'pending',
      updatedAt: FieldValue.serverTimestamp(),
    })

    return { status: 'sent', messageId: templateResult.messageId }
  }

  await linkRef.update({
    whatsappPhoneE164: phoneE164,
    whatsappSendStatus: templateResult.status,
    whatsappError: templateResult.detail ?? templateResult.status,
    rsvpStatus: linkData.rsvpStatus ?? 'pending',
    updatedAt: FieldValue.serverTimestamp(),
  })

  return {
    status: templateResult.status,
    detail: templateResult.detail,
    messageId: templateResult.messageId,
  }
}

async function assertCanManageVisit(
  uid: string,
  token: Record<string, unknown> | undefined,
  visitId: string,
): Promise<void> {
  if (await callerIsPlatformAdmin(uid, token)) return
  const visitSnap = await db.collection('visits').doc(visitId).get()
  if (!visitSnap.exists) {
    throw new HttpsError('not-found', 'Experiência não encontrada.')
  }
  const visit = visitSnap.data() ?? {}
  const orgId = String(visit.orgId ?? '')
  if (visit.ownerId === uid) return
  if (orgId) {
    const memberSnap = await db.doc(`organizations/${orgId}/members/${uid}`).get()
    if (memberSnap.exists && memberSnap.get('orgRole') !== 'client') return
  }
  throw new HttpsError('permission-denied', 'Sem permissão para enviar convites desta experiência.')
}

/**
 * Envia convite WhatsApp para 1 visitante (`visitVisitorId`) ou em lote para
 * os pendentes de uma visita/evento (`visitId`).
 */
export const sendGuestInviteWhatsApp = onCall(async (request) => {
  if (!request.auth) {
    throw new HttpsError('unauthenticated', 'Faça login para enviar convites.')
  }
  const token = request.auth.token as Record<string, unknown> | undefined

  const data = (request.data ?? {}) as {
    visitVisitorId?: string
    visitId?: string
    onlyPending?: boolean
  }

  const visitVisitorId = String(data.visitVisitorId ?? '').trim()
  const visitId = String(data.visitId ?? '').trim()

  if (visitVisitorId) {
    const linkSnap = await db.collection('visitVisitors').doc(visitVisitorId).get()
    if (!linkSnap.exists) {
      throw new HttpsError('not-found', 'Vínculo de visitante não encontrado.')
    }
    await assertCanManageVisit(request.auth.uid, token, String(linkSnap.get('visitId') ?? ''))
    const result = await sendGuestWhatsAppByLinkId(visitVisitorId)
    if (result.status === 'error') {
      throw new HttpsError('internal', result.detail ?? 'Falha ao enviar WhatsApp.')
    }
    return result
  }

  if (!visitId) {
    throw new HttpsError('invalid-argument', 'Informe visitVisitorId ou visitId.')
  }

  await assertCanManageVisit(request.auth.uid, token, visitId)
  const linksSnap = await db
    .collection('visitVisitors')
    .where('visitId', '==', visitId)
    .get()

  const onlyPending = data.onlyPending !== false
  let sent = 0
  let skippedNoPhone = 0
  let skippedNoProvider = 0
  let failed = 0

  for (const docSnap of linksSnap.docs) {
    const rsvp = String(docSnap.get('rsvpStatus') ?? 'pending')
    if (onlyPending && (rsvp === 'confirmed' || rsvp === 'declined')) continue
    const res = await sendGuestWhatsAppByLinkId(docSnap.id)
    if (res.status === 'sent') sent += 1
    else if (res.status === 'skipped_no_phone') skippedNoPhone += 1
    else if (res.status === 'skipped_no_provider') skippedNoProvider += 1
    else failed += 1
  }

  return { sent, skippedNoPhone, skippedNoProvider, failed }
})

/**
 * Disparo automático ao vincular um visitante a uma visita/evento.
 * Idempotente: não reenvia se já tiver status de envio registrado.
 */
export const onVisitVisitorCreated = onDocumentCreated(
  'visitVisitors/{visitVisitorId}',
  async (event) => {
    const visitVisitorId = event.params.visitVisitorId
    const data = event.data?.data()
    if (!visitVisitorId || !data) return
    if (data.whatsappSendStatus) return

    try {
      const result = await sendGuestWhatsAppByLinkId(visitVisitorId)
      logger.info('onVisitVisitorCreated: envio WhatsApp processado', {
        visitVisitorId,
        status: result.status,
      })
    } catch (error) {
      logger.error('onVisitVisitorCreated: erro ao enviar WhatsApp', {
        visitVisitorId,
        error,
      })
    }
  },
)
