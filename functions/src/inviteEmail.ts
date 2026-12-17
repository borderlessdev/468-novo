/**
 * Envio de e-mail de convite via Resend.
 * Destinatário = e-mail gravado no convite (nunca vindo do cliente).
 *
 * functions/.env: RESEND_API_KEY, RESEND_FROM (opcional), APP_ORIGIN
 */
import { HttpsError, onCall } from 'firebase-functions/v2/https'
import { callerIsPlatformAdmin } from './platformAdmin'
import { getFirestore } from 'firebase-admin/firestore'
import { escapeEmailHtml, sendResendEmail } from './resendEmail'

const ROLE_LABELS: Record<string, string> = {
  org_admin: 'administrador da empresa',
  team: 'funcionário (equipe)',
  client: 'cliente',
  user: 'usuário',
}

export const sendInviteEmail = onCall<{ inviteId?: string; origin?: string }>(
  // cors + invoker public: preflight do browser (localhost e produção) precisa chegar na função.
  { cors: true, invoker: 'public' },
  async (request) => {
    if (!request.auth?.uid) throw new HttpsError('unauthenticated', 'Faça login.')
    const inviteId = String(request.data?.inviteId ?? '').trim()
    if (!inviteId) throw new HttpsError('invalid-argument', 'inviteId obrigatório.')

    const apiKey = process.env.RESEND_API_KEY
    if (!apiKey) {
      throw new HttpsError('failed-precondition', 'RESEND_API_KEY não configurada.')
    }

    const db = getFirestore()
    const snap = await db.collection('invites').doc(inviteId).get()
    if (!snap.exists) throw new HttpsError('not-found', 'Convite não encontrado.')
    const invite = snap.data() ?? {}

    const allowed =
      invite.createdBy === request.auth.uid ||
      (await callerIsPlatformAdmin(request.auth.uid, request.auth.token))
    if (!allowed) {
      throw new HttpsError('permission-denied', 'Sem permissão para enviar este convite.')
    }
    if (invite.status !== 'pending') {
      throw new HttpsError('failed-precondition', 'Convite não está pendente.')
    }

    const to = String(invite.email ?? '').trim()
    if (!to) throw new HttpsError('failed-precondition', 'Convite sem e-mail.')

    const origin = (
      process.env.APP_ORIGIN || String(request.data?.origin ?? '')
    ).replace(/\/+$/, '')
    const link = `${origin}/cadastro?invite=${encodeURIComponent(String(invite.token))}`

    let orgName = ''
    if (invite.orgId) {
      const org = await db.collection('organizations').doc(String(invite.orgId)).get()
      orgName = String(org.data()?.name ?? '')
    }

    const roleKey = String(invite.role ?? '')
    const role = ROLE_LABELS[roleKey] ?? 'usuário'
    const department = invite.department ? String(invite.department) : ''
    const visitId = invite.visitId ? String(invite.visitId) : ''
    let visitTitle = ''
    if (visitId) {
      const visit = await db.collection('visits').doc(visitId).get()
      visitTitle = String(visit.data()?.title ?? '').trim()
    }

    const isClientEvent = roleKey === 'client' && Boolean(visitTitle || visitId)
    const subject = isClientEvent
      ? `Convite para o evento${visitTitle ? `: ${visitTitle}` : ''} — Promover Experience`
      : 'Convite — Promover Experience'
    const intro = isClientEvent
      ? `<p>Você foi convidado como <strong>cliente</strong>${
          orgName ? ` da empresa <strong>${escapeEmailHtml(orgName)}</strong>` : ''
        } para o evento <strong>${escapeEmailHtml(visitTitle || 'da visita')}</strong>.</p>
        <p>Após aceitar, você entra direto no <strong>orçamento e planejamento</strong> desta visita.</p>`
      : `<p>Você foi convidado como <strong>${escapeEmailHtml(role)}</strong>${
          orgName ? ` da empresa <strong>${escapeEmailHtml(orgName)}</strong>` : ''
        }.</p>`

    const cta = isClientEvent ? 'Abrir orçamento da visita' : 'Aceitar convite'
    const html = `
      <div style="font-family:Arial,sans-serif;max-width:520px;margin:auto">
        <h2>Convite — Promover Experience</h2>
        ${intro}
        ${department ? `<p>Setor: ${escapeEmailHtml(department)}</p>` : ''}
        <p><a href="${escapeEmailHtml(link)}" style="display:inline-block;padding:12px 20px;background:#111;color:#fff;border-radius:6px;text-decoration:none">${cta}</a></p>
        <p style="font-size:13px;color:#555">${
          isClientEvent
            ? 'Se ainda não tem conta, crie uma senha rápida. Depois você vai direto ao orçamento desta visita.'
            : 'Se ainda não tem conta, crie uma senha.'
        } Este convite expira em 14 dias.<br>Link: ${escapeEmailHtml(link)}</p>
      </div>`

    const text = isClientEvent
      ? `Você foi convidado para o evento${visitTitle ? ` "${visitTitle}"` : ''} no Promover Experience. Após aceitar, abre o orçamento da visita. Link: ${link}`
      : `Você foi convidado para o Promover Experience. Aceite o convite: ${link}`

    try {
      const result = await sendResendEmail({
        to,
        subject,
        html,
        text,
        kind: 'invite',
        createdBy: request.auth.uid,
        visitId: visitId || undefined,
        dedupeKey: `invite:${inviteId}`,
      })
      return { ok: true, id: result.id, to }
    } catch (error) {
      throw new HttpsError('internal', error instanceof Error ? error.message : 'Falha ao enviar e-mail.')
    }
  },
)
