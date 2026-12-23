import { HttpsError, onCall } from 'firebase-functions/v2/https'
import { getFirestore } from 'firebase-admin/firestore'
import { callerIsPlatformAdmin } from './platformAdmin'
import { escapeEmailHtml, sendResendEmail } from './resendEmail'
import { ctaLabelForHref, textToHtml, wrapTransactionalEmail } from './emailLayout'
import { NOTIFICATION_TYPES as TYPES, profileAllowsNotification } from './notificationPrefs'

const db = getFirestore()

export const dispatchNotificationEmail = onCall(
  { cors: true, invoker: 'public' },
  async (request) => {
  if (!request.auth?.uid) throw new HttpsError('unauthenticated', 'Faça login.')
  const input = request.data ?? {}
  const type = String(input.type ?? '')
  const recipientId = String(input.recipientId ?? '')
  const title = String(input.title ?? '').trim().slice(0, 180)
  const body = String(input.body ?? '').trim().slice(0, 1_000)
  const visitId = String(input.visitId ?? '').trim()
  if (!TYPES.has(type) || !recipientId || !title || !body) {
    throw new HttpsError('invalid-argument', 'Evento de notificação inválido.')
  }

  const [recipientSnap, visitSnap] = await Promise.all([
    db.collection('users').doc(recipientId).get(),
    visitId ? db.collection('visits').doc(visitId).get() : Promise.resolve(null),
  ])
  if (!recipientSnap.exists) throw new HttpsError('not-found', 'Destinatário não encontrado.')
  const recipient = recipientSnap.data()!
  const email = String(recipient.email ?? '').trim()
  if (!email || !profileAllowsNotification(recipient, 'email', type)) {
    return { ok: true, skipped: 'preference' }
  }

  let href = String(input.href ?? '').trim()
  if (visitId) {
    if (!visitSnap?.exists) throw new HttpsError('not-found', 'Visita não encontrada.')
    const visit = visitSnap.data()!
    const orgId = String(visit.orgId ?? '')
    const callerMember = await db.collection('organizationMembers').doc(`${orgId}_${request.auth.uid}`).get()
    const callerIsMaster = await callerIsPlatformAdmin(request.auth.uid, request.auth.token)
    const callerAllowed = request.auth.uid === visit.ownerId || (Array.isArray(visit.teamMemberIds) && visit.teamMemberIds.includes(request.auth.uid)) || callerMember.get('orgRole') === 'org_admin' || callerIsMaster
    if (!callerAllowed) throw new HttpsError('permission-denied', 'Sem acesso à visita.')
    const recipientMember = await db.collection('organizationMembers').doc(`${orgId}_${recipientId}`).get()
    const role = String(recipientMember.get('orgRole') ?? '')
    if (!recipientMember.exists || !['org_admin', 'team', 'user'].includes(role)) {
      return { ok: true, skipped: 'recipient_not_internal' }
    }
    // Financeiro também alcança administradores internos; demais eventos só partes da visita.
    const involved = recipientId === visit.ownerId || (visit.teamMemberIds ?? []).includes(recipientId)
    if (!involved && !(type.startsWith('finance_') || type === 'finance_approval') && role !== 'org_admin') {
      return { ok: true, skipped: 'recipient_not_involved' }
    }
  }

  const origin = (process.env.APP_ORIGIN || '').replace(/\/+$/, '')
  if (href && !/^https?:\/\//i.test(href) && origin) href = `${origin}${href.startsWith('/') ? '' : '/'}${href}`
  const text = `${title}\n\n${body}${href ? `\n\n${ctaLabelForHref(href)}: ${href}` : ''}`
  const html = wrapTransactionalEmail({
    title,
    bodyHtml: `<p style="margin:0 0 12px;line-height:1.5">${escapeEmailHtml(body)}</p>`,
    cta: href ? { href, label: ctaLabelForHref(href) } : undefined,
  })
  await sendResendEmail({
    to: email, subject: title, text, html, kind: 'notification', createdBy: request.auth.uid,
    visitId: visitId || undefined,
    dedupeKey: `notification:${recipientId}:${type}:${String(input.dedupeKey || input.entityId || Date.now())}`,
  })
  return { ok: true }
  },
)

export const sendVisitSummaryEmail = onCall(async (request) => {
  if (!request.auth?.uid) throw new HttpsError('unauthenticated', 'Faça login.')
  const input = request.data ?? {}
  const to = String(input.to ?? '').trim()
  const subject = String(input.subject ?? '').trim().slice(0, 180)
  const text = String(input.body ?? '').trim().slice(0, 10_000)
  const visitId = String(input.visitId ?? '').trim()
  if (!to || !subject || !text) throw new HttpsError('invalid-argument', 'Resumo de visita inválido.')
  if (visitId) {
    const visitSnap = await db.collection('visits').doc(visitId).get()
    if (!visitSnap.exists) throw new HttpsError('not-found', 'Visita não encontrada.')
    const visit = visitSnap.data()!
    const member = await db.collection('organizationMembers').doc(`${String(visit.orgId)}_${request.auth.uid}`).get()
    const callerIsMaster = await callerIsPlatformAdmin(request.auth.uid, request.auth.token)
    const allowed = request.auth.uid === visit.ownerId || (visit.teamMemberIds ?? []).includes(request.auth.uid) || member.get('orgRole') === 'org_admin' || callerIsMaster
    if (!allowed) throw new HttpsError('permission-denied', 'Sem acesso à visita.')
  }
  const result = await sendResendEmail({
    to, subject, text,
    html: wrapTransactionalEmail({ title: subject, bodyHtml: textToHtml(text) }),
    kind: 'visit_summary', createdBy: request.auth.uid,
    visitId: visitId || undefined,
    dedupeKey: `visit-summary:${request.auth.uid}:${visitId}:${subject}:${text.length}`,
  })
  return { ok: true, id: result.id, skipped: result.skipped }
})
