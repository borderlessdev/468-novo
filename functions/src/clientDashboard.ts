/**
 * Resumo agregado para o dashboard do cliente.
 * O cliente não lê `financeItems` nem `visitVisitors` diretamente; aqui ele recebe só os totais
 * das visitas às quais está vinculado.
 */
import { HttpsError, onCall } from 'firebase-functions/v2/https'
import { getFirestore } from 'firebase-admin/firestore'

const db = getFirestore()
const MAX_VISITS = 300

function num(value: unknown): number | undefined {
  const n = Number(value)
  return value != null && Number.isFinite(n) ? n : undefined
}

function contracted(data: Record<string, unknown>): number {
  return num(data.serviceValue) ?? 0
}

function realized(data: Record<string, unknown>): number {
  const actual = num(data.actualValue)
  if (actual != null) return actual
  if (data.nfPaid === true || data.nfReceived === true) return num(data.serviceValue) ?? 0
  return 0
}

function chunks<T>(list: T[], size: number): T[][] {
  const out: T[][] = []
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size))
  return out
}

export const getClientDashboardSummary = onCall({ cors: true, invoker: 'public' }, async (request) => {
  const uid = request.auth?.uid
  if (!uid) throw new HttpsError('unauthenticated', 'Faça login.')
  const orgId = String(request.data?.orgId ?? '').trim()
  const rawIds: unknown[] = Array.isArray(request.data?.visitIds) ? request.data.visitIds : []
  const visitIds = [...new Set(rawIds.map((id) => String(id ?? '').trim()).filter(Boolean))].slice(
    0,
    MAX_VISITS,
  )
  if (!orgId) throw new HttpsError('invalid-argument', 'Empresa obrigatória.')

  const member = await db.collection('organizationMembers').doc(`${orgId}_${uid}`).get()
  if (!member.exists || member.get('orgRole') !== 'client') {
    throw new HttpsError('permission-denied', 'Resumo disponível apenas para clientes da empresa.')
  }
  if (visitIds.length === 0) return { contractTotal: 0, spendTotal: 0, visitorCount: 0 }

  const visitSnaps = await db.getAll(...visitIds.map((id) => db.collection('visits').doc(id)))
  const allowed = visitSnaps
    .filter((snap) => {
      if (!snap.exists || snap.get('isDeleted') === true) return false
      if (snap.get('orgId') !== orgId) return false
      const clients = snap.get('clientUserIds')
      return Array.isArray(clients) && clients.includes(uid)
    })
    .map((snap) => snap.id)

  let contractTotal = 0
  let spendTotal = 0
  const visitorIds = new Set<string>()
  for (const group of chunks(allowed, 30)) {
    const [financeSnap, linksSnap] = await Promise.all([
      db.collection('financeItems').where('visitId', 'in', group).get(),
      db.collection('visitVisitors').where('visitId', 'in', group).get(),
    ])
    for (const docSnap of financeSnap.docs) {
      const data = docSnap.data()
      if (data.isDeleted === true) continue
      contractTotal += contracted(data)
      spendTotal += realized(data)
    }
    for (const docSnap of linksSnap.docs) {
      const visitorId = String(docSnap.get('visitorId') ?? '')
      if (visitorId) visitorIds.add(visitorId)
    }
  }

  return {
    contractTotal: Math.round(contractTotal * 100) / 100,
    spendTotal: Math.round(spendTotal * 100) / 100,
    visitorCount: visitorIds.size,
  }
})
