/**
 * Contas a pagar: avisa quem paga quando NF + documentação ficam completas e
 * avisa os responsáveis pelo orçamento quando o item é marcado como pago.
 */
import { logger } from 'firebase-functions'
import { HttpsError, onCall } from 'firebase-functions/v2/https'
import { onDocumentUpdated } from 'firebase-functions/v2/firestore'
import { FieldValue, getFirestore } from 'firebase-admin/firestore'
import { callerIsPlatformAdmin } from './platformAdmin'
import { escapeEmailHtml, sendResendEmail } from './resendEmail'
import { wrapTransactionalEmail } from './emailLayout'
import { profileAllowsNotification } from './notificationPrefs'

const db = getFirestore()

type PayableNotificationType = 'finance_payable_ready' | 'finance_paid'

type FinanceData = FirebaseFirestore.DocumentData

function isPayableReady(data: FinanceData | undefined): boolean {
  if (!data || data.isDeleted === true) return false
  if (data.approvalStatus === 'rejected') return false
  const hasInvoice = Boolean(data.invoiceAttachment?.storagePath || data.attachmentPath)
  return data.nfReceived === true && hasInvoice && data.nfPaid !== true
}

function isPaid(data: FinanceData | undefined): boolean {
  return Boolean(data && data.isDeleted !== true && data.nfPaid === true)
}

function amountOf(data: FinanceData): number {
  const actual = Number(data.actualValue)
  if (Number.isFinite(actual) && actual > 0) return actual
  const service = Number(data.serviceValue)
  return Number.isFinite(service) ? service : 0
}

function formatMoney(value: number): string {
  return value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
}

function formatDueDate(value: unknown): string {
  const raw = String(value ?? '')
  const match = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/)
  return match ? `${match[3]}/${match[2]}/${match[1]}` : 'sem vencimento'
}

/** Quem paga: cargo FINAN na empresa; sem ninguém nesse cargo, os admins da empresa. */
async function payerUids(orgId: string): Promise<string[]> {
  const members = await db.collection('organizationMembers').where('orgId', '==', orgId).get()
  const active = members.docs.filter((m) => m.get('orgRole') !== 'client')
  const finance = active.filter((m) => m.get('cargo') === 'finan')
  const chosen = finance.length > 0 ? finance : active.filter((m) => m.get('orgRole') === 'org_admin')
  return [...new Set(chosen.map((m) => String(m.get('uid') ?? '')).filter(Boolean))]
}

/** Responsáveis pelo orçamento: quem lançou o item e quem criou o orçamento de origem. */
async function budgetOwnerUids(data: FinanceData): Promise<string[]> {
  const uids = new Set<string>()
  if (data.ownerId) uids.add(String(data.ownerId))
  const budgetItemId = String(data.budgetItemId ?? '')
  if (budgetItemId) {
    const itemSnap = await db.collection('budgetItems').doc(budgetItemId).get()
    const budgetId = String(itemSnap.get('budgetId') ?? '')
    if (budgetId) {
      const budgetSnap = await db.collection('budgets').doc(budgetId).get()
      const createdBy = String(budgetSnap.get('createdBy') ?? '')
      if (createdBy) uids.add(createdBy)
    }
  }
  return [...uids]
}

async function deliver(input: {
  uids: string[]
  type: PayableNotificationType
  financeItemId: string
  visitId: string
  title: string
  body: string
  href: string
  dedupeKey: string
}): Promise<void> {
  const origin = (process.env.APP_ORIGIN?.trim() || 'https://app.promoverexperience.com.br').replace(/\/+$/, '')
  const url = `${origin}${input.href}`
  await Promise.all(
    input.uids.map(async (uid) => {
      try {
        const profileSnap = await db.collection('users').doc(uid).get()
        const profile = profileSnap.data()
        if (profileAllowsNotification(profile, 'bell', input.type)) {
          await db.collection('notifications').add({
            recipientId: uid,
            type: input.type,
            title: input.title,
            body: input.body,
            visitId: input.visitId,
            entityId: input.financeItemId,
            href: input.href,
            read: false,
            dedupeKey: `${input.dedupeKey}:${uid}`,
            createdAt: FieldValue.serverTimestamp(),
          })
        }
        const email = String(profile?.email ?? '').trim()
        if (email && profileAllowsNotification(profile, 'email', input.type)) {
          await sendResendEmail({
            to: email,
            subject: input.title,
            text: `${input.title}\n\n${input.body}\n\nAbrir contas a pagar: ${url}`,
            html: wrapTransactionalEmail({
              title: input.title,
              bodyHtml: `<p style="margin:0 0 12px;line-height:1.5">${escapeEmailHtml(input.body)}</p>`,
              cta: { href: url, label: 'Abrir contas a pagar' },
            }),
            kind: 'notification',
            createdBy: 'system',
            visitId: input.visitId,
            dedupeKey: `${input.dedupeKey}:${uid}`,
          })
        }
      } catch (error) {
        logger.error('Falha ao avisar sobre conta a pagar', {
          uid,
          financeItemId: input.financeItemId,
          type: input.type,
          error: error instanceof Error ? error.message : String(error),
        })
      }
    }),
  )
}

export const onFinanceItemPayableUpdated = onDocumentUpdated(
  'financeItems/{financeItemId}',
  async (event) => {
    const before = event.data?.before.data()
    const after = event.data?.after.data()
    if (!after) return

    const becameReady = !isPayableReady(before) && isPayableReady(after)
    const becamePaid = !isPaid(before) && isPaid(after)
    if (!becameReady && !becamePaid) return

    const financeItemId = event.params.financeItemId
    const visitId = String(after.visitId ?? '')
    const visitSnap = visitId ? await db.collection('visits').doc(visitId).get() : null
    const orgId = String(visitSnap?.get('orgId') ?? '')
    if (!orgId) return
    const visitTitle = String(visitSnap?.get('title') ?? 'Visita')
    const service = String(after.serviceName ?? 'Item financeiro')
    const company = after.winningCompany ? ` · ${String(after.winningCompany)}` : ''
    const amount = formatMoney(amountOf(after))
    const href = `/contas-a-pagar?visita=${encodeURIComponent(visitId)}`

    if (becameReady) {
      await deliver({
        uids: await payerUids(orgId),
        type: 'finance_payable_ready',
        financeItemId,
        visitId,
        title: 'Conta pronta para pagamento',
        body: `${visitTitle} — ${service}${company} (${amount}), vencimento ${formatDueDate(after.nfDueDate)}. NF e documentação completas.`,
        href,
        dedupeKey: `payable-ready:${financeItemId}:${String(after.invoiceAttachment?.id ?? '')}`,
      })
    }

    if (becamePaid) {
      await deliver({
        uids: await budgetOwnerUids(after),
        type: 'finance_paid',
        financeItemId,
        visitId,
        title: 'Pagamento realizado',
        body: `${visitTitle} — ${service}${company} (${amount}) foi marcado como pago.`,
        href,
        dedupeKey: `payable-paid:${financeItemId}`,
      })
    }
  },
)

/** Quem paga pode não estar na equipe da visita: a permissão é da empresa (admin ou FINAN). */
export const markFinanceItemPaid = onCall({ cors: true, invoker: 'public' }, async (request) => {
  const uid = request.auth?.uid
  if (!uid) throw new HttpsError('unauthenticated', 'Faça login.')
  const financeItemId = String(request.data?.financeItemId ?? '').trim()
  const paid = request.data?.paid !== false
  if (!financeItemId) throw new HttpsError('invalid-argument', 'Informe o item.')

  const itemRef = db.collection('financeItems').doc(financeItemId)
  const itemSnap = await itemRef.get()
  if (!itemSnap.exists || itemSnap.get('isDeleted') === true) {
    throw new HttpsError('not-found', 'Item financeiro não encontrado.')
  }
  const visitId = String(itemSnap.get('visitId') ?? '')
  const visitSnap = await db.collection('visits').doc(visitId).get()
  const orgId = String(visitSnap.get('orgId') ?? '')
  if (!orgId) throw new HttpsError('failed-precondition', 'Visita sem empresa.')

  const isPlatformAdmin = await callerIsPlatformAdmin(uid, request.auth?.token)
  if (!isPlatformAdmin) {
    const member = await db.collection('organizationMembers').doc(`${orgId}_${uid}`).get()
    const allowed =
      member.exists && (member.get('orgRole') === 'org_admin' || member.get('cargo') === 'finan')
    if (!allowed) {
      throw new HttpsError('permission-denied', 'Apenas o financeiro ou o admin da empresa podem registrar pagamentos.')
    }
  }

  if (paid && itemSnap.get('nfReceived') !== true) {
    throw new HttpsError('failed-precondition', 'A NF ainda não foi recebida.')
  }

  await itemRef.update(
    paid
      ? { nfPaid: true, paidAt: new Date().toISOString(), paidBy: uid, updatedAt: FieldValue.serverTimestamp() }
      : { nfPaid: false, paidAt: null, paidBy: null, updatedAt: FieldValue.serverTimestamp() },
  )
  return { ok: true }
})
