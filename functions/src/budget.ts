/**
 * Publicação do orçamento e decisão do cliente.
 * A decisão comercial (`decision`) não é a aprovação interna do Financeiro (`approvalStatus`).
 * A criação do lançamento acontece depois da decisão, com id fixo, para falha não apagar
 * a decisão nem duplicar o documento.
 */
import { createHash, randomBytes } from 'crypto'
import { logger } from 'firebase-functions'
import { HttpsError, onCall } from 'firebase-functions/v2/https'
import { FieldValue, getFirestore } from 'firebase-admin/firestore'
import { callerIsPlatformAdmin } from './platformAdmin'
import { escapeEmailHtml, sendResendEmail } from './resendEmail'
import { profileAllowsNotification } from './notificationPrefs'

const db = getFirestore()

type BudgetDecision = 'approved' | 'rejected' | 'changes_requested'

function financeDocId(budgetItemId: string): string {
  return `budget_${budgetItemId}`
}

function lineAmount(quantity: number, unitAmount: number): number {
  return Math.round(quantity * unitAmount * 100) / 100
}

function decisionLabel(decision: BudgetDecision): string {
  if (decision === 'approved') return 'aprovado'
  if (decision === 'rejected') return 'rejeitado'
  return 'com mudanças solicitadas'
}

function formatMoney(value: number): string {
  return value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
}

interface StaffRecipient {
  uid: string
  name: string
  email: string
  bellEnabled: boolean
  emailEnabled: boolean
}

async function collectBudgetStaffRecipients(
  orgId: string,
  budgetCreatedBy: string,
  excludeUid: string,
): Promise<StaffRecipient[]> {
  const uidSet = new Set<string>()
  if (budgetCreatedBy && budgetCreatedBy !== excludeUid) {
    uidSet.add(budgetCreatedBy)
  }
  if (orgId) {
    const adminsSnap = await db
      .collection('organizationMembers')
      .where('orgId', '==', orgId)
      .where('orgRole', '==', 'org_admin')
      .get()
    for (const docSnap of adminsSnap.docs) {
      const memberUid = String(docSnap.get('uid') ?? '').trim()
      if (memberUid && memberUid !== excludeUid) {
        uidSet.add(memberUid)
      }
    }
  }
  const uids = [...uidSet]
  if (uids.length === 0) return []
  const userSnaps = await Promise.all(uids.map((id) => db.collection('users').doc(id).get()))
  return uids.map((id, idx) => {
    const snap = userSnaps[idx]
    const profile = snap?.data()
    return {
      uid: id,
      name: String(snap?.get('name') ?? '').trim() || 'Equipe',
      email: String(snap?.get('email') ?? '').trim(),
      bellEnabled: profileAllowsNotification(profile, 'bell', 'finance_approval'),
      emailEnabled: profileAllowsNotification(profile, 'email', 'finance_approval'),
    }
  })
}

/**
 * Comprovante para o cliente + aviso (e-mail + notificação in-app) para o criador do orçamento e admins da empresa.
 */
async function notifyBudgetDecision(input: {
  orgId: string
  budgetItemId: string
  decision: BudgetDecision
  decidedAt: string
  note?: string
  emailConfirmToken?: string
  clientUid: string
  budgetCreatedBy: string
  visitId: string
  visitTitle: string
  description: string
  quantity: number
  unitAmount: number
  lineAmount: number
}): Promise<void> {
  const [clientSnap, staffRecipients] = await Promise.all([
    db.collection('users').doc(input.clientUid).get(),
    collectBudgetStaffRecipients(input.orgId, input.budgetCreatedBy, input.clientUid),
  ])

  const clientEmail = String(clientSnap.get('email') ?? '').trim()
  const clientName = String(clientSnap.get('name') ?? '').trim() || 'Cliente'
  const status = decisionLabel(input.decision)
  const amount = formatMoney(input.lineAmount)
  const origin = (process.env.APP_ORIGIN?.trim() || 'https://app.promoverexperience.com.br').replace(
    /\/+$/,
    '',
  )
  const orcamentoUrl = `${origin}/orcamento`
  const confirmUrl = input.emailConfirmToken
    ? `${origin}/confirmar-orcamento/${encodeURIComponent(input.emailConfirmToken)}`
    : orcamentoUrl
  const noteLine =
    input.decision === 'changes_requested' && input.note
      ? `\nPedido de mudança: ${input.note}`
      : ''

  // 1) Notificação in-app (sino / /notificacoes) para criador + admins da empresa
  const notifTitle =
    input.decision === 'changes_requested'
      ? 'Cliente solicitou mudanças no orçamento'
      : input.decision === 'approved'
        ? 'Cliente aprovou item pelo site (aguardando e-mail)'
        : 'Cliente rejeitou item do orçamento'
  const notifBody =
    input.decision === 'changes_requested' && input.note
      ? `${clientName} · ${input.visitTitle} — ${input.description}. Pedido: ${input.note}`
      : input.decision === 'approved'
        ? `${clientName} · ${input.visitTitle} — ${input.description} (${amount}). 1ª confirmação pelo site concluída; aguardando confirmação por e-mail.`
        : `${clientName} · ${input.visitTitle} — ${input.description} (${amount}).`

  await Promise.all(
    staffRecipients.filter((staff) => staff.bellEnabled).map((staff) =>
      db
        .collection('notifications')
        .add({
          recipientId: staff.uid,
          type: 'finance_approval',
          title: notifTitle,
          body: notifBody,
          visitId: input.visitId,
          entityId: input.budgetItemId,
          href: '/orcamento',
          read: false,
          actorId: input.clientUid,
          actorName: clientName,
          dedupeKey: `budget-decision:${input.budgetItemId}:${input.decision}:${input.decidedAt}:${staff.uid}`,
          createdAt: FieldValue.serverTimestamp(),
        })
        .catch((error) => {
          logger.error('Falha ao gravar notificação de decisão de orçamento', {
            recipientId: staff.uid,
            budgetItemId: input.budgetItemId,
            error: error instanceof Error ? error.message : String(error),
          })
        }),
    ),
  )

  const detailText = [
    `Visita: ${input.visitTitle}`,
    `Item: ${input.description}`,
    `Quantidade: ${input.quantity}`,
    `Valor unitário: ${formatMoney(input.unitAmount)}`,
    `Total: ${amount}`,
    `Decisão: ${status}`,
  ].join('\n')

  if (clientEmail) {
    const subject =
      input.decision === 'approved'
        ? `Confirme o orçamento — ${input.visitTitle}`
        : `Atualização do orçamento — ${input.visitTitle}`
    const greeting = `Olá ${clientName},`
    const body =
      input.decision === 'approved'
        ? `${greeting}\n\nVocê aprovou o item abaixo no site. Para concluir, confirme pelo link:\n${confirmUrl}\n\n${detailText}`
        : `${greeting}\n\nSua decisão sobre o item abaixo foi registrada (${status}).\n\n${detailText}${noteLine}\n\nAcompanhe em: ${orcamentoUrl}`
    const html = `<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto">
      <h2>${escapeEmailHtml(subject)}</h2>
      <p>${escapeEmailHtml(greeting)}</p>
      <p>${
        input.decision === 'approved'
          ? 'Você aprovou o item abaixo no site. Clique no botão para <strong>confirmar o orçamento por e-mail</strong> e concluir.'
          : `Sua decisão sobre o item abaixo foi registrada (${escapeEmailHtml(status)}).`
      }</p>
      <ul>
        <li><strong>Visita:</strong> ${escapeEmailHtml(input.visitTitle)}</li>
        <li><strong>Item:</strong> ${escapeEmailHtml(input.description)}</li>
        <li><strong>Quantidade:</strong> ${input.quantity}</li>
        <li><strong>Valor unitário:</strong> ${escapeEmailHtml(formatMoney(input.unitAmount))}</li>
        <li><strong>Total:</strong> ${escapeEmailHtml(amount)}</li>
        <li><strong>Decisão:</strong> ${escapeEmailHtml(status)}</li>
      </ul>
      ${
        input.decision === 'changes_requested' && input.note
          ? `<p><strong>Pedido de mudança:</strong> ${escapeEmailHtml(input.note)}</p>`
          : ''
      }
      ${
        input.decision === 'approved'
          ? `<p><a href="${escapeEmailHtml(confirmUrl)}" style="display:inline-block;padding:12px 18px;background:#003d3a;color:#fff;border-radius:6px;text-decoration:none;font-weight:600">Confirmar orçamento</a></p>`
          : `<p><a href="${escapeEmailHtml(orcamentoUrl)}" style="display:inline-block;padding:12px 18px;background:#003d3a;color:#fff;border-radius:6px;text-decoration:none">Abrir orçamento</a></p>`
      }
    </div>`
    await sendResendEmail({
      to: clientEmail,
      subject,
      text: body,
      html,
      kind: 'budget_decision',
      createdBy: input.clientUid,
      visitId: input.visitId,
      dedupeKey: `budget-decision:${input.budgetItemId}:${input.decision}:${input.decidedAt}:${clientEmail}`,
    }).catch((error) => {
      logger.error('Falha ao enviar e-mail de decisão ao cliente', {
        to: clientEmail,
        budgetItemId: input.budgetItemId,
        error: error instanceof Error ? error.message : String(error),
      })
    })
  }

  const emailed = new Set<string>(clientEmail ? [clientEmail.toLowerCase()] : [])
  for (const staff of staffRecipients) {
    if (!staff.email || !staff.emailEnabled) continue
    const normalized = staff.email.toLowerCase()
    if (emailed.has(normalized)) continue
    emailed.add(normalized)

    const subject =
      input.decision === 'approved'
        ? `Cliente aprovou item pelo site — ${input.visitTitle}`
        : `Cliente ${status} item do orçamento — ${input.visitTitle}`
    const extraApprovedText =
      input.decision === 'approved'
        ? '\n\nEnviamos também um e-mail para o cliente realizar a 2ª confirmação.'
        : ''
    const text = `Olá ${staff.name},\n\n${clientName} registrou a decisão "${status}" no orçamento.${extraApprovedText}\n\n${detailText}${noteLine}\n\nAbrir: ${orcamentoUrl}`
    const html = `<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto">
      <h2>${escapeEmailHtml(subject)}</h2>
      <p>Olá ${escapeEmailHtml(staff.name)},</p>
      <p><strong>${escapeEmailHtml(clientName)}</strong> registrou a decisão “${escapeEmailHtml(status)}” no orçamento.${
        input.decision === 'approved'
          ? ' Enviamos um e-mail para o cliente fazer a <strong>2ª confirmação</strong>.'
          : ''
      }</p>
      <ul>
        <li><strong>Visita:</strong> ${escapeEmailHtml(input.visitTitle)}</li>
        <li><strong>Item:</strong> ${escapeEmailHtml(input.description)}</li>
        <li><strong>Total:</strong> ${escapeEmailHtml(amount)}</li>
      </ul>
      ${
        input.decision === 'changes_requested' && input.note
          ? `<p><strong>Pedido de mudança:</strong> ${escapeEmailHtml(input.note)}</p>`
          : ''
      }
      <p><a href="${escapeEmailHtml(orcamentoUrl)}" style="display:inline-block;padding:12px 18px;background:#003d3a;color:#fff;border-radius:6px;text-decoration:none">Abrir orçamento</a></p>
    </div>`
    await sendResendEmail({
      to: staff.email,
      subject,
      text,
      html,
      kind: 'budget_decision',
      createdBy: input.clientUid,
      visitId: input.visitId,
      dedupeKey: `budget-decision:${input.budgetItemId}:${input.decision}:${input.decidedAt}:${staff.email}`,
    }).catch((error) => {
      logger.error('Falha ao enviar e-mail de decisão à equipe', {
        to: staff.email,
        budgetItemId: input.budgetItemId,
        error: error instanceof Error ? error.message : String(error),
      })
    })
  }
}

async function assertOrgStaff(uid: string, orgId: string, token: Record<string, unknown>) {
  if (await callerIsPlatformAdmin(uid, token)) return
  const member = await db.collection('organizationMembers').doc(`${orgId}_${uid}`).get()
  const role = String(member.get('orgRole') ?? '')
  if (!member.exists || !['org_admin', 'team', 'user'].includes(role)) {
    throw new HttpsError('permission-denied', 'Sem permissão para gerenciar este orçamento.')
  }
  if (role === 'org_admin') return
  const profile = await db.collection('users').doc(uid).get()
  const permissions = profile.get('modulePermissions') as { finance?: boolean } | undefined
  if (permissions?.finance === false) {
    throw new HttpsError('permission-denied', 'O módulo financeiro não está liberado para este usuário.')
  }
}

export const publishBudget = onCall({ cors: true, invoker: 'public' }, async (request) => {
  if (!request.auth?.uid) throw new HttpsError('unauthenticated', 'Faça login.')
  const budgetId = String(request.data?.budgetId ?? '').trim()
  if (!budgetId) throw new HttpsError('invalid-argument', 'Orçamento obrigatório.')
  const uid = request.auth.uid

  const budgetRef = db.collection('budgets').doc(budgetId)
  const budgetSnap = await budgetRef.get()
  if (!budgetSnap.exists) throw new HttpsError('not-found', 'Orçamento não encontrado.')
  const budget = budgetSnap.data() ?? {}
  if (budget.status === 'published') return { ok: true }
  if (budget.status !== 'draft') {
    throw new HttpsError('failed-precondition', 'Este orçamento não pode ser publicado.')
  }

  const orgId = String(budget.orgId ?? '')
  const visitId = String(budget.visitId ?? '')
  const clientUserId = String(budget.clientUserId ?? '')
  if (!orgId || !visitId || !clientUserId) {
    throw new HttpsError('failed-precondition', 'Orçamento sem visita ou cliente.')
  }

  await assertOrgStaff(uid, orgId, request.auth.token as unknown as Record<string, unknown>)

  const [visitSnap, clientMember, itemSnap] = await Promise.all([
    db.collection('visits').doc(visitId).get(),
    db.collection('organizationMembers').doc(`${orgId}_${clientUserId}`).get(),
    db.collection('budgetItems').where('budgetId', '==', budgetId).get(),
  ])

  if (!visitSnap.exists || String(visitSnap.get('orgId') ?? '') !== orgId || visitSnap.get('isDeleted') === true) {
    throw new HttpsError('failed-precondition', 'A visita não pertence a esta empresa.')
  }
  if (!clientMember.exists || clientMember.get('orgRole') !== 'client' || clientMember.get('orgId') !== orgId) {
    throw new HttpsError('failed-precondition', 'O cliente informado não pertence a esta empresa.')
  }
  if (itemSnap.empty) throw new HttpsError('failed-precondition', 'Inclua ao menos um item antes de publicar.')

  const items = itemSnap.docs.map((item) => {
    const data = item.data()
    const description = String(data.description ?? '').trim()
    const quantity = Number(data.quantity)
    const unitAmount = Number(data.unitAmount)
    if (description.length < 2 || !Number.isFinite(quantity) || quantity <= 0 || !Number.isFinite(unitAmount) || unitAmount < 0) {
      throw new HttpsError('failed-precondition', 'Há itens com descrição, quantidade ou valor inválidos.')
    }
    if (data.orgId !== orgId || data.visitId !== visitId || data.clientUserId !== clientUserId) {
      throw new HttpsError('failed-precondition', 'Há itens que não pertencem a esta visita e cliente.')
    }
    if (data.decision !== 'pending') {
      throw new HttpsError('failed-precondition', 'Não é possível publicar um item que já teve decisão.')
    }
    return { ref: item.ref, lineAmount: lineAmount(quantity, unitAmount) }
  })

  const publishedAt = new Date().toISOString()
  await db.runTransaction(async (transaction) => {
    const current = await transaction.get(budgetRef)
    if (!current.exists) throw new HttpsError('not-found', 'Orçamento não encontrado.')
    if (current.get('status') === 'published') return
    transaction.update(budgetRef, {
      status: 'published',
      publishedAt,
      publishedBy: uid,
      updatedAt: FieldValue.serverTimestamp(),
    })
    for (const item of items) {
      transaction.update(item.ref, {
        lineAmount: item.lineAmount,
        budgetStatus: 'published',
        updatedAt: FieldValue.serverTimestamp(),
      })
    }
    transaction.update(db.collection('visits').doc(visitId), {
      clientUserIds: FieldValue.arrayUnion(clientUserId),
      updatedAt: FieldValue.serverTimestamp(),
    })
  })

  return { ok: true }
})

/** Repara visitas publicadas sem o cliente em clientUserIds (orçamento visível, planejamento vazio). */
export const ensureClientVisitLinks = onCall(
  { cors: true, invoker: 'public' },
  async (request) => {
    if (!request.auth?.uid) throw new HttpsError('unauthenticated', 'Faça login.')
    const uid = request.auth.uid
    const profile = await db.collection('users').doc(uid).get()
    if (profile.get('role') !== 'client') {
      return { ok: true, updated: 0 }
    }

    const snap = await db
      .collection('budgets')
      .where('clientUserId', '==', uid)
      .where('status', '==', 'published')
      .get()

    let updated = 0
    for (const budgetDoc of snap.docs) {
      const visitId = String(budgetDoc.get('visitId') ?? '').trim()
      const orgId = String(budgetDoc.get('orgId') ?? '').trim()
      if (!visitId) continue
      const visitRef = db.collection('visits').doc(visitId)
      const visitSnap = await visitRef.get()
      if (!visitSnap.exists) continue
      if (orgId && String(visitSnap.get('orgId') ?? '') !== orgId) continue
      const current = visitSnap.get('clientUserIds')
      const ids = Array.isArray(current) ? current.map(String) : []
      if (ids.includes(uid)) continue
      await visitRef.update({
        clientUserIds: FieldValue.arrayUnion(uid),
        updatedAt: FieldValue.serverTimestamp(),
      })
      updated += 1
    }

    return { ok: true, updated }
  },
)

async function linkFinanceItem(budgetItemId: string, uid: string) {
  const itemRef = db.collection('budgetItems').doc(budgetItemId)
  const financeRef = db.collection('financeItems').doc(financeDocId(budgetItemId))

  await db.runTransaction(async (transaction) => {
    const itemSnap = await transaction.get(itemRef)
    const financeSnap = await transaction.get(financeRef)
    if (!itemSnap.exists) throw new HttpsError('not-found', 'Item não encontrado.')
    const item = itemSnap.data() ?? {}
    if (item.decision !== 'approved') {
      throw new HttpsError('failed-precondition', 'Só um item aprovado gera lançamento financeiro.')
    }
    if (item.clientUserId !== uid) {
      throw new HttpsError('permission-denied', 'Este item pertence a outro cliente.')
    }

    if (!financeSnap.exists) {
      const budgetSnap = await transaction.get(db.collection('budgets').doc(String(item.budgetId)))
      transaction.set(financeRef, {
        visitId: item.visitId,
        serviceType: 'terceiro',
        serviceName: String(item.description ?? ''),
        budget1: null,
        budget2: null,
        budget3: null,
        serviceValue: null,
        actualValue: null,
        winningCompany: null,
        nfReceived: false,
        nfPaid: false,
        nfDueDate: null,
        approvalStatus: 'pending',
        clientBudgetAmount: Number(item.lineAmount ?? 0),
        budgetItemId,
        ownerId: String(budgetSnap.get('createdBy') ?? uid),
        isDeleted: false,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      })
    }

    transaction.update(itemRef, {
      financeItemId: financeRef.id,
      integrationStatus: 'created',
      updatedAt: FieldValue.serverTimestamp(),
    })
  })

  return financeRef.id
}

export const decideBudgetItem = onCall({ cors: true, invoker: 'public' }, async (request) => {
  if (!request.auth?.uid) throw new HttpsError('unauthenticated', 'Faça login.')
  const budgetItemId = String(request.data?.budgetItemId ?? '').trim()
  const decision = request.data?.decision as BudgetDecision
  const note = String(request.data?.note ?? '').trim()
  const validDecision =
    decision === 'approved' || decision === 'rejected' || decision === 'changes_requested'
  if (!budgetItemId || !validDecision) {
    throw new HttpsError('invalid-argument', 'Decisão inválida.')
  }
  if (decision === 'changes_requested' && note.length < 3) {
    throw new HttpsError('invalid-argument', 'Descreva a mudança desejada (mínimo 3 caracteres).')
  }
  const uid = request.auth.uid
  const itemRef = db.collection('budgetItems').doc(budgetItemId)

  const preview = await itemRef.get()
  if (!preview.exists) throw new HttpsError('not-found', 'Item não encontrado.')
  const current = preview.data() ?? {}
  if (current.clientUserId !== uid) {
    throw new HttpsError('permission-denied', 'Este item pertence a outro cliente.')
  }
  if (current.budgetStatus !== 'published') {
    throw new HttpsError('failed-precondition', 'Este orçamento ainda não foi disponibilizado.')
  }
  if (current.decision !== 'pending' && current.decision !== decision) {
    throw new HttpsError('failed-precondition', 'Esta linha já teve uma decisão e não pode ser alterada.')
  }

  const wasPending = current.decision === 'pending'
  let budgetCreatedBy = ''
  let visitTitle = 'sua visita'
  const visitId = String(current.visitId ?? '')
  const decidedAt = new Date().toISOString()
  let emailConfirmToken: string | undefined

  if (wasPending) {
    const budgetSnap = await db.collection('budgets').doc(String(current.budgetId)).get()
    const visitSnap = await db.collection('visits').doc(visitId).get()
    if (!budgetSnap.exists || budgetSnap.get('status') !== 'published' || budgetSnap.get('clientUserId') !== uid) {
      throw new HttpsError('failed-precondition', 'Orçamento não disponível para este cliente.')
    }
    if (!visitSnap.exists || visitSnap.get('orgId') !== current.orgId || visitSnap.get('orgId') !== budgetSnap.get('orgId')) {
      throw new HttpsError('failed-precondition', 'A visita não pertence à empresa deste orçamento.')
    }
    const profile = await db.collection('users').doc(uid).get()
    if (profile.get('orgId') !== current.orgId || profile.get('role') !== 'client') {
      throw new HttpsError('permission-denied', 'Somente o cliente desta empresa pode decidir.')
    }
    budgetCreatedBy = String(budgetSnap.get('createdBy') ?? '')
    visitTitle = String(visitSnap.get('title') ?? '').trim() || visitTitle
    if (decision === 'approved') {
      emailConfirmToken = randomBytes(24).toString('hex')
    }

    await db.runTransaction(async (transaction) => {
      const fresh = await transaction.get(itemRef)
      const data = fresh.data() ?? {}
      if (data.decision === decision) return
      if (data.decision !== 'pending') {
        throw new HttpsError('failed-precondition', 'Esta linha já teve uma decisão e não pode ser alterada.')
      }
      const patch: Record<string, unknown> = {
        decision,
        decidedBy: uid,
        decidedAt,
        integrationStatus: decision === 'approved' ? 'pending' : 'none',
        updatedAt: FieldValue.serverTimestamp(),
      }
      if (decision === 'approved' && emailConfirmToken) {
        patch.emailConfirmationStatus = 'pending'
        patch.emailConfirmToken = emailConfirmToken
        patch.emailConfirmedAt = FieldValue.delete()
      } else {
        patch.emailConfirmationStatus = FieldValue.delete()
        patch.emailConfirmToken = FieldValue.delete()
        patch.emailConfirmedAt = FieldValue.delete()
      }
      if (decision === 'changes_requested') {
        patch.changeRequestNote = note
      } else {
        patch.changeRequestNote = FieldValue.delete()
      }
      transaction.update(itemRef, patch)
    })
  }

  const notifyIfFirstDecision = async () => {
    if (!wasPending) return
    await notifyBudgetDecision({
      orgId: String(current.orgId ?? ''),
      budgetItemId,
      decision,
      decidedAt,
      note: decision === 'changes_requested' ? note : undefined,
      emailConfirmToken,
      clientUid: uid,
      budgetCreatedBy,
      visitId,
      visitTitle,
      description: String(current.description ?? ''),
      quantity: Number(current.quantity) || 0,
      unitAmount: Number(current.unitAmount) || 0,
      lineAmount: Number(current.lineAmount) || 0,
    }).catch((error) => {
      logger.error('Falha em notifyBudgetDecision', {
        budgetItemId,
        error: error instanceof Error ? error.message : String(error),
      })
    })
  }

  if (decision === 'rejected' || decision === 'changes_requested') {
    await notifyIfFirstDecision()
    if (decision === 'rejected' && wasPending) {
      await notifyBudgetFullyApprovedIfComplete(String(current.budgetId ?? '')).catch((error) => {
        logger.error('Falha em notifyBudgetFullyApprovedIfComplete', {
          budgetId: current.budgetId,
          error: error instanceof Error ? error.message : String(error),
        })
      })
    }
    return { ok: true, integrationStatus: 'none' as const }
  }

  if (current.integrationStatus === 'created' && current.financeItemId) {
    await notifyIfFirstDecision()
    return {
      ok: true,
      financeItemId: String(current.financeItemId),
      integrationStatus: 'created' as const,
    }
  }

  try {
    const financeItemId = await linkFinanceItem(budgetItemId, uid)
    await notifyIfFirstDecision()
    return { ok: true, financeItemId, integrationStatus: 'created' as const }
  } catch (error) {
    await itemRef.set({
      integrationStatus: 'failed',
      updatedAt: FieldValue.serverTimestamp(),
    }, { merge: true })
    // Decisão já gravada: ainda envia o comprovante.
    await notifyIfFirstDecision()
    if (error instanceof HttpsError) throw error
    throw new HttpsError(
      'internal',
      'A aprovação foi registrada, mas o lançamento financeiro não foi criado. Tente novamente.',
    )
  }
})

/**
 * Equipe responde a um pedido de mudança: atualiza a linha e volta a decisão para pending.
 */
export const reviseBudgetItem = onCall({ cors: true, invoker: 'public' }, async (request) => {
  if (!request.auth?.uid) throw new HttpsError('unauthenticated', 'Faça login.')
  const budgetItemId = String(request.data?.budgetItemId ?? '').trim()
  const description = String(request.data?.description ?? '').trim()
  const quantity = Number(request.data?.quantity)
  const unitAmount = Number(request.data?.unitAmount)
  if (!budgetItemId || description.length < 2) {
    throw new HttpsError('invalid-argument', 'Item e descrição são obrigatórios.')
  }
  if (!Number.isFinite(quantity) || quantity <= 0 || !Number.isFinite(unitAmount) || unitAmount < 0) {
    throw new HttpsError('invalid-argument', 'Quantidade ou valor inválidos.')
  }

  const uid = request.auth.uid
  const itemRef = db.collection('budgetItems').doc(budgetItemId)
  const itemSnap = await itemRef.get()
  if (!itemSnap.exists) throw new HttpsError('not-found', 'Item não encontrado.')
  const item = itemSnap.data() ?? {}
  if (item.budgetStatus !== 'published' || item.decision !== 'changes_requested') {
    throw new HttpsError(
      'failed-precondition',
      'Só é possível revisar um item publicado com mudanças solicitadas pelo cliente.',
    )
  }

  const orgId = String(item.orgId ?? '')
  await assertOrgStaff(uid, orgId, request.auth.token as unknown as Record<string, unknown>)

  const amount = lineAmount(quantity, unitAmount)
  const revisedAt = new Date().toISOString()
  await itemRef.update({
    description,
    quantity,
    unitAmount,
    lineAmount: amount,
    decision: 'pending',
    decidedBy: FieldValue.delete(),
    decidedAt: FieldValue.delete(),
    changeRequestNote: FieldValue.delete(),
    emailConfirmationStatus: FieldValue.delete(),
    emailConfirmedAt: FieldValue.delete(),
    emailConfirmToken: FieldValue.delete(),
    integrationStatus: 'none',
    updatedAt: FieldValue.serverTimestamp(),
  })

  const clientUserId = String(item.clientUserId ?? '').trim()
  const visitId = String(item.visitId ?? '').trim()
  if (clientUserId) {
    await notifyBudgetRevision({
      budgetItemId,
      revisedAt,
      clientUid: clientUserId,
      actorUid: uid,
      visitId,
      description,
      quantity,
      unitAmount,
      lineAmount: amount,
    }).catch((error) => {
      logger.error('Falha em notifyBudgetRevision', {
        budgetItemId,
        error: error instanceof Error ? error.message : String(error),
      })
    })
  }

  return { ok: true, lineAmount: amount }
})

/**
 * Notifica o cliente (in-app + e-mail) quando a equipe envia uma revisão após pedido de mudança.
 */
async function notifyBudgetRevision(input: {
  budgetItemId: string
  revisedAt: string
  clientUid: string
  actorUid: string
  visitId: string
  description: string
  quantity: number
  unitAmount: number
  lineAmount: number
}): Promise<void> {
  const [clientSnap, actorSnap, visitSnap] = await Promise.all([
    db.collection('users').doc(input.clientUid).get(),
    db.collection('users').doc(input.actorUid).get(),
    input.visitId ? db.collection('visits').doc(input.visitId).get() : Promise.resolve(null),
  ])

  const clientEmail = String(clientSnap.get('email') ?? '').trim()
  const clientName = String(clientSnap.get('name') ?? '').trim() || 'Cliente'
  const actorName = String(actorSnap.get('name') ?? '').trim() || 'Equipe'
  const visitTitle = String(visitSnap?.get('title') ?? '').trim() || 'Visita'
  const amount = formatMoney(input.lineAmount)
  const origin = (process.env.APP_ORIGIN?.trim() || 'https://app.promoverexperience.com.br').replace(
    /\/+$/,
    '',
  )
  const orcamentoUrl = `${origin}/orcamento`

  // 1) Notificação in-app (sino / /notificacoes) para o cliente
  if (profileAllowsNotification(clientSnap.data(), 'bell', 'finance_approval')) {
    await db
      .collection('notifications')
      .add({
        recipientId: input.clientUid,
        type: 'finance_approval',
        title: 'Orçamento atualizado após seu pedido de mudança',
        body: `${visitTitle} — ${input.description} (${amount}). Revise e responda o item.`,
        visitId: input.visitId || undefined,
        entityId: input.budgetItemId,
        href: '/orcamento',
        read: false,
        actorId: input.actorUid,
        actorName,
        dedupeKey: `budget-revision:${input.budgetItemId}:${input.revisedAt}:${input.clientUid}`,
        createdAt: FieldValue.serverTimestamp(),
      })
      .catch((error) => {
        logger.error('Falha ao gravar notificação de revisão de orçamento', {
          recipientId: input.clientUid,
          budgetItemId: input.budgetItemId,
          error: error instanceof Error ? error.message : String(error),
        })
      })
  }

  // 2) E-mail via Resend para o cliente
  if (!clientEmail) return

  const subject = `Orçamento atualizado — ${visitTitle}`
  const detailText = [
    `Visita: ${visitTitle}`,
    `Item: ${input.description}`,
    `Quantidade: ${input.quantity}`,
    `Valor unitário: ${formatMoney(input.unitAmount)}`,
    `Total: ${amount}`,
  ].join('\n')
  const text = `Olá ${clientName},\n\n${actorName} atualizou o item do orçamento em resposta ao seu pedido de mudança.\n\n${detailText}\n\nAcesse para revisar e aprovar: ${orcamentoUrl}`
  const html = `<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto">
    <h2>${escapeEmailHtml(subject)}</h2>
    <p>Olá ${escapeEmailHtml(clientName)},</p>
    <p><strong>${escapeEmailHtml(actorName)}</strong> atualizou o item do orçamento em resposta ao seu pedido de mudança.</p>
    <ul>
      <li><strong>Visita:</strong> ${escapeEmailHtml(visitTitle)}</li>
      <li><strong>Item:</strong> ${escapeEmailHtml(input.description)}</li>
      <li><strong>Quantidade:</strong> ${input.quantity}</li>
      <li><strong>Valor unitário:</strong> ${escapeEmailHtml(formatMoney(input.unitAmount))}</li>
      <li><strong>Total:</strong> ${escapeEmailHtml(amount)}</li>
    </ul>
    <p><a href="${escapeEmailHtml(orcamentoUrl)}" style="display:inline-block;padding:12px 18px;background:#003d3a;color:#fff;border-radius:6px;text-decoration:none">Abrir orçamento</a></p>
  </div>`

  await sendResendEmail({
    to: clientEmail,
    subject,
    text,
    html,
    kind: 'budget_decision',
    createdBy: input.actorUid,
    visitId: input.visitId || undefined,
    dedupeKey: `budget-revision:${input.budgetItemId}:${input.revisedAt}:${clientEmail}`,
  }).catch((error) => {
    logger.error('Falha ao enviar e-mail de revisão ao cliente', {
      to: clientEmail,
      budgetItemId: input.budgetItemId,
      error: error instanceof Error ? error.message : String(error),
    })
  })
}

/**
 * Consulta pública pelo token enviado por e-mail para exibir os detalhes na tela de 2ª confirmação.
 */
export const getBudgetEmailConfirmation = onCall({ cors: true, invoker: 'public' }, async (request) => {
  const token = String(request.data?.token ?? '').trim()
  if (!token || token.length < 16) {
    throw new HttpsError('invalid-argument', 'Link de confirmação inválido.')
  }

  const snap = await db
    .collection('budgetItems')
    .where('emailConfirmToken', '==', token)
    .limit(1)
    .get()
  if (snap.empty) {
    throw new HttpsError('not-found', 'Link de confirmação não encontrado ou expirado.')
  }

  const docSnap = snap.docs[0]
  const item = docSnap.data() ?? {}
  if (item.decision !== 'approved') {
    throw new HttpsError('failed-precondition', 'Este item não está aguardando confirmação por e-mail.')
  }

  const orgId = String(item.orgId ?? '')
  const visitId = String(item.visitId ?? '')
  const clientUserId = String(item.clientUserId ?? '')

  const [orgSnap, visitSnap, clientSnap] = await Promise.all([
    orgId ? db.collection('organizations').doc(orgId).get() : Promise.resolve(null),
    visitId ? db.collection('visits').doc(visitId).get() : Promise.resolve(null),
    clientUserId ? db.collection('users').doc(clientUserId).get() : Promise.resolve(null),
  ])

  return {
    budgetItemId: docSnap.id,
    orgName: String(orgSnap?.get('name') ?? '').trim() || 'Empresa',
    orgLogoUrl: orgSnap?.get('logoUrl') ? String(orgSnap.get('logoUrl')) : undefined,
    visitTitle: String(visitSnap?.get('title') ?? '').trim() || 'Visita',
    clientName: String(clientSnap?.get('name') ?? '').trim() || 'Cliente',
    description: String(item.description ?? ''),
    quantity: Number(item.quantity ?? 0),
    unitAmount: Number(item.unitAmount ?? 0),
    lineAmount: Number(item.lineAmount ?? 0),
    siteApprovedAt: item.decidedAt ? String(item.decidedAt) : undefined,
    emailConfirmationStatus:
      item.emailConfirmationStatus === 'confirmed' ? ('confirmed' as const) : ('pending' as const),
    emailConfirmedAt: item.emailConfirmedAt ? String(item.emailConfirmedAt) : undefined,
  }
})

/**
 * 2ª confirmação do orçamento (via link no e-mail do cliente).
 * Marca emailConfirmationStatus = 'confirmed' e notifica a empresa (in-app + e-mail).
 */
export const confirmBudgetItemEmail = onCall({ cors: true, invoker: 'public' }, async (request) => {
  const token = String(request.data?.token ?? '').trim()
  if (!token || token.length < 16) {
    throw new HttpsError('invalid-argument', 'Link de confirmação inválido.')
  }

  const snap = await db
    .collection('budgetItems')
    .where('emailConfirmToken', '==', token)
    .limit(1)
    .get()
  if (snap.empty) {
    throw new HttpsError('not-found', 'Link de confirmação não encontrado ou expirado.')
  }

  const docSnap = snap.docs[0]
  const itemRef = docSnap.ref
  const now = new Date().toISOString()

  let wasPendingEmail = false
  let confirmedAt = now
  let itemData: Record<string, unknown> = {}

  await db.runTransaction(async (transaction) => {
    const fresh = await transaction.get(itemRef)
    if (!fresh.exists) {
      throw new HttpsError('not-found', 'Item de orçamento não encontrado.')
    }
    const data = fresh.data() ?? {}
    itemData = data
    if (data.decision !== 'approved') {
      throw new HttpsError('failed-precondition', 'Este item não está aprovado pelo site.')
    }
    if (data.emailConfirmationStatus === 'confirmed') {
      confirmedAt = String(data.emailConfirmedAt ?? now)
      return
    }
    wasPendingEmail = true
    transaction.update(itemRef, {
      emailConfirmationStatus: 'confirmed',
      emailConfirmedAt: now,
      updatedAt: FieldValue.serverTimestamp(),
    })
  })

  if (wasPendingEmail) {
    const orgId = String(itemData.orgId ?? '')
    const budgetId = String(itemData.budgetId ?? '')
    const visitId = String(itemData.visitId ?? '')
    const clientUid = String(itemData.clientUserId ?? '')

    const [budgetSnap, visitSnap] = await Promise.all([
      budgetId ? db.collection('budgets').doc(budgetId).get() : Promise.resolve(null),
      visitId ? db.collection('visits').doc(visitId).get() : Promise.resolve(null),
    ])

    await notifyBudgetEmailConfirmed({
      orgId,
      budgetItemId: docSnap.id,
      confirmedAt,
      clientUid,
      budgetCreatedBy: String(budgetSnap?.get('createdBy') ?? ''),
      visitId,
      visitTitle: String(visitSnap?.get('title') ?? '').trim() || 'Visita',
      description: String(itemData.description ?? ''),
      quantity: Number(itemData.quantity ?? 0),
      unitAmount: Number(itemData.unitAmount ?? 0),
      lineAmount: Number(itemData.lineAmount ?? 0),
    }).catch((error) => {
      logger.error('Falha em notifyBudgetEmailConfirmed', {
        budgetItemId: docSnap.id,
        error: error instanceof Error ? error.message : String(error),
      })
    })

    await notifyBudgetFullyApprovedIfComplete(budgetId).catch((error) => {
      logger.error('Falha em notifyBudgetFullyApprovedIfComplete', {
        budgetId,
        error: error instanceof Error ? error.message : String(error),
      })
    })
  }

  return {
    ok: true,
    emailConfirmedAt: confirmedAt,
    budgetId: String(itemData.budgetId ?? ''),
    visitId: String(itemData.visitId ?? ''),
  }
})

function isItemSettled(item: FirebaseFirestore.DocumentData): boolean {
  if (item.decision === 'rejected') return true
  return item.decision === 'approved' && item.emailConfirmationStatus === 'confirmed'
}

/**
 * Orçamento total aprovado: todas as linhas decididas, com as aprovadas confirmadas
 * por site + e-mail. Avisa o responsável pela visita e quem criou o orçamento.
 */
async function notifyBudgetFullyApprovedIfComplete(budgetId: string): Promise<void> {
  if (!budgetId) return
  const budgetRef = db.collection('budgets').doc(budgetId)
  const [budgetSnap, itemsSnap] = await Promise.all([
    budgetRef.get(),
    db.collection('budgetItems').where('budgetId', '==', budgetId).get(),
  ])
  if (!budgetSnap.exists) return
  const items = itemsSnap.docs
    .map((d) => ({ id: d.id, ...d.data() }) as FirebaseFirestore.DocumentData & { id: string })
    .filter((item) => item.isDeleted !== true)
  if (items.length === 0 || !items.every(isItemSettled)) return
  const approved = items.filter((item) => item.decision === 'approved')
  if (approved.length === 0) return

  const fingerprint = approved
    .map((item) => `${item.id}:${String(item.emailConfirmedAt ?? '')}`)
    .sort()
    .join('|')
  const fullyApprovedAt = new Date().toISOString()
  const alreadyNotified = budgetSnap.get('fullyApprovedFingerprint') === fingerprint
  if (alreadyNotified) return
  await budgetRef.update({
    fullyApprovedAt,
    fullyApprovedFingerprint: fingerprint,
    updatedAt: FieldValue.serverTimestamp(),
  })

  const visitId = String(budgetSnap.get('visitId') ?? '')
  const clientUid = String(budgetSnap.get('clientUserId') ?? '')
  const [visitSnap, clientSnap] = await Promise.all([
    visitId ? db.collection('visits').doc(visitId).get() : Promise.resolve(null),
    clientUid ? db.collection('users').doc(clientUid).get() : Promise.resolve(null),
  ])
  const visitTitle = String(visitSnap?.get('title') ?? '').trim() || 'Visita'
  const clientName = String(clientSnap?.get('name') ?? '').trim() || 'Cliente'
  const total = approved.reduce((sum, item) => sum + Number(item.lineAmount ?? 0), 0)

  const recipientUids = [
    ...new Set(
      [String(visitSnap?.get('ownerId') ?? ''), String(budgetSnap.get('createdBy') ?? '')].filter(
        (uid) => uid && uid !== clientUid,
      ),
    ),
  ]
  if (recipientUids.length === 0) return

  const origin = (process.env.APP_ORIGIN?.trim() || 'https://app.promoverexperience.com.br').replace(/\/+$/, '')
  const orcamentoUrl = `${origin}/orcamento?visita=${encodeURIComponent(visitId)}`
  const dedupeBase = `budget-fully-approved:${budgetId}:${createHash('sha256').update(fingerprint).digest('hex').slice(0, 16)}`
  const formatWhen = (iso: unknown) => {
    const date = new Date(String(iso ?? ''))
    return Number.isNaN(date.getTime())
      ? '—'
      : date.toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })
  }

  const lines = approved.map(
    (item) =>
      `- ${String(item.description ?? '')}: ${Number(item.quantity ?? 0)} × ${formatMoney(Number(item.unitAmount ?? 0))} = ${formatMoney(Number(item.lineAmount ?? 0))} (site: ${formatWhen(item.decidedAt)}; e-mail: ${formatWhen(item.emailConfirmedAt)})`,
  )
  const rowsHtml = approved
    .map(
      (item) => `<tr>
        <td style="padding:6px;border-bottom:1px solid #eee">${escapeEmailHtml(String(item.description ?? ''))}</td>
        <td style="padding:6px;border-bottom:1px solid #eee;text-align:right">${Number(item.quantity ?? 0)}</td>
        <td style="padding:6px;border-bottom:1px solid #eee;text-align:right">${escapeEmailHtml(formatMoney(Number(item.lineAmount ?? 0)))}</td>
        <td style="padding:6px;border-bottom:1px solid #eee;font-size:12px;color:#555">Site: ${escapeEmailHtml(formatWhen(item.decidedAt))}<br/>E-mail: ${escapeEmailHtml(formatWhen(item.emailConfirmedAt))}</td>
      </tr>`,
    )
    .join('')

  for (const uid of recipientUids) {
    const userSnap = await db.collection('users').doc(uid).get()
    const profile = userSnap.data()
    const name = String(profile?.name ?? '').trim() || 'Equipe'
    const email = String(profile?.email ?? '').trim()
    const subject = `Orçamento aprovado — ${visitTitle}`

    if (profileAllowsNotification(profile, 'bell', 'finance_approval')) {
      await db
        .collection('notifications')
        .add({
          recipientId: uid,
          type: 'finance_approval',
          title: 'Orçamento total aprovado',
          body: `${clientName} aprovou e confirmou todos os itens de ${visitTitle} (${formatMoney(total)}).`,
          visitId,
          entityId: budgetId,
          href: `/orcamento?visita=${visitId}`,
          read: false,
          dedupeKey: `${dedupeBase}:${uid}`,
          createdAt: FieldValue.serverTimestamp(),
        })
        .catch((error) => logger.error('Falha ao notificar orçamento aprovado', { uid, budgetId, error: String(error) }))
    }

    if (!email || !profileAllowsNotification(profile, 'email', 'finance_approval')) continue
    const text = `Olá ${name},\n\n${clientName} aprovou e confirmou (site + e-mail) todos os itens do orçamento de ${visitTitle}.\n\nItens aprovados:\n${lines.join('\n')}\n\nTotal aprovado: ${formatMoney(total)}\n\nO PDF com a comprovação está disponível na tela de Orçamento: ${orcamentoUrl}`
    const html = `<div style="font-family:Arial,sans-serif;max-width:640px;margin:auto">
      <h2>${escapeEmailHtml(subject)}</h2>
      <p>Olá ${escapeEmailHtml(name)},</p>
      <p><strong>${escapeEmailHtml(clientName)}</strong> aprovou e confirmou (site + e-mail) <strong>todos os itens</strong> do orçamento.</p>
      <table style="width:100%;border-collapse:collapse;font-size:14px">
        <thead><tr>
          <th style="text-align:left;padding:6px;border-bottom:2px solid #003d3a">Item</th>
          <th style="text-align:right;padding:6px;border-bottom:2px solid #003d3a">Qtd</th>
          <th style="text-align:right;padding:6px;border-bottom:2px solid #003d3a">Total</th>
          <th style="text-align:left;padding:6px;border-bottom:2px solid #003d3a">Confirmações</th>
        </tr></thead>
        <tbody>${rowsHtml}</tbody>
      </table>
      <p style="font-size:16px"><strong>Total aprovado: ${escapeEmailHtml(formatMoney(total))}</strong></p>
      <p><a href="${escapeEmailHtml(orcamentoUrl)}" style="display:inline-block;padding:12px 18px;background:#003d3a;color:#fff;border-radius:6px;text-decoration:none">Abrir orçamento e baixar PDF</a></p>
    </div>`
    await sendResendEmail({
      to: email,
      subject,
      text,
      html,
      kind: 'budget_decision',
      createdBy: clientUid || uid,
      visitId: visitId || undefined,
      dedupeKey: `${dedupeBase}:${email}`,
    }).catch((error) =>
      logger.error('Falha ao enviar e-mail de orçamento aprovado', { to: email, budgetId, error: String(error) }),
    )
  }
}

async function notifyBudgetEmailConfirmed(input: {
  orgId: string
  budgetItemId: string
  confirmedAt: string
  clientUid: string
  budgetCreatedBy: string
  visitId: string
  visitTitle: string
  description: string
  quantity: number
  unitAmount: number
  lineAmount: number
}): Promise<void> {
  const [clientSnap, staffRecipients] = await Promise.all([
    input.clientUid ? db.collection('users').doc(input.clientUid).get() : Promise.resolve(null),
    collectBudgetStaffRecipients(input.orgId, input.budgetCreatedBy, input.clientUid),
  ])

  const clientName = String(clientSnap?.get('name') ?? '').trim() || 'Cliente'
  const amount = formatMoney(input.lineAmount)
  const origin = (process.env.APP_ORIGIN?.trim() || 'https://app.promoverexperience.com.br').replace(
    /\/+$/,
    '',
  )
  const orcamentoUrl = `${origin}/orcamento`

  // 1) Notificação in-app para criador + admins da empresa
  await Promise.all(
    staffRecipients.filter((staff) => staff.bellEnabled).map((staff) =>
      db
        .collection('notifications')
        .add({
          recipientId: staff.uid,
          type: 'finance_approval',
          title: 'Cliente confirmou orçamento por e-mail',
          body: `${clientName} · ${input.visitTitle} — ${input.description} (${amount}). 1ª (site) e 2ª (e-mail) confirmações concluídas.`,
          visitId: input.visitId || undefined,
          entityId: input.budgetItemId,
          href: '/orcamento',
          read: false,
          actorId: input.clientUid || undefined,
          actorName: clientName,
          dedupeKey: `budget-email-confirmed:${input.budgetItemId}:${input.confirmedAt}:${staff.uid}`,
          createdAt: FieldValue.serverTimestamp(),
        })
        .catch((error) => {
          logger.error('Falha ao gravar notificação de confirmação por e-mail', {
            recipientId: staff.uid,
            budgetItemId: input.budgetItemId,
            error: error instanceof Error ? error.message : String(error),
          })
        }),
    ),
  )

  // 2) E-mail para criador + admins da empresa
  const emailed = new Set<string>()
  for (const staff of staffRecipients) {
    if (!staff.email || !staff.emailEnabled) continue
    const normalized = staff.email.toLowerCase()
    if (emailed.has(normalized)) continue
    emailed.add(normalized)

    const subject = `Orçamento confirmado por e-mail — ${input.visitTitle}`
    const text = `Olá ${staff.name},\n\n${clientName} concluiu a 2ª confirmação por e-mail do item do orçamento (1ª pelo site + 2ª pelo e-mail).\n\nVisita: ${input.visitTitle}\nItem: ${input.description}\nQuantidade: ${input.quantity}\nValor unitário: ${formatMoney(input.unitAmount)}\nTotal: ${amount}\n\nAbrir orçamento: ${orcamentoUrl}`
    const html = `<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto">
      <h2>${escapeEmailHtml(subject)}</h2>
      <p>Olá ${escapeEmailHtml(staff.name)},</p>
      <p><strong>${escapeEmailHtml(clientName)}</strong> concluiu a <strong>2ª confirmação por e-mail</strong> do item do orçamento (site + e-mail confirmados).</p>
      <ul>
        <li><strong>Visita:</strong> ${escapeEmailHtml(input.visitTitle)}</li>
        <li><strong>Item:</strong> ${escapeEmailHtml(input.description)}</li>
        <li><strong>Quantidade:</strong> ${input.quantity}</li>
        <li><strong>Valor unitário:</strong> ${escapeEmailHtml(formatMoney(input.unitAmount))}</li>
        <li><strong>Total:</strong> ${escapeEmailHtml(amount)}</li>
      </ul>
      <p><a href="${escapeEmailHtml(orcamentoUrl)}" style="display:inline-block;padding:12px 18px;background:#003d3a;color:#fff;border-radius:6px;text-decoration:none">Abrir orçamento</a></p>
    </div>`

    await sendResendEmail({
      to: staff.email,
      subject,
      text,
      html,
      kind: 'budget_decision',
      createdBy: input.clientUid || staff.uid,
      visitId: input.visitId || undefined,
      dedupeKey: `budget-email-confirmed:${input.budgetItemId}:${input.confirmedAt}:${staff.email}`,
    }).catch((error) => {
      logger.error('Falha ao enviar e-mail de 2ª confirmação à equipe', {
        to: staff.email,
        budgetItemId: input.budgetItemId,
        error: error instanceof Error ? error.message : String(error),
      })
    })
  }
}
