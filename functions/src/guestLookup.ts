import { HttpsError, onCall } from 'firebase-functions/v2/https'
import { logger } from 'firebase-functions'
import { getFirestore } from 'firebase-admin/firestore'

const db = getFirestore()

const WINDOW_MS = 60_000
const MAX_PER_WINDOW = 12
const buckets = new Map<string, { count: number; resetAt: number }>()

function assertLookupRateLimit(key: string): void {
  const now = Date.now()
  const current = buckets.get(key)
  if (!current || now >= current.resetAt) {
    buckets.set(key, { count: 1, resetAt: now + WINDOW_MS })
    return
  }
  if (current.count >= MAX_PER_WINDOW) {
    throw new HttpsError(
      'resource-exhausted',
      'Muitas buscas. Aguarde um momento e tente de novo.',
    )
  }
  current.count += 1
}

function normalizeName(value: string): string {
  return value
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}

export interface GuestLookupResult {
  found: boolean
  visitor?: {
    name: string
    company?: string
    role?: string
  }
}

/**
 * Lookup público (sem auth) protegido pelo token do portal.
 * Não lista visitantes: só devolve match por nome normalizado na mesma org.
 */
export const guestLookupVisitorByName = onCall(
  { invoker: 'public' },
  async (request): Promise<GuestLookupResult> => {
    const token = String(request.data?.token ?? '').trim()
    const fullName = String(request.data?.fullName ?? '').trim()

    if (!token || token.length < 16) {
      throw new HttpsError('invalid-argument', 'Token do portal inválido.')
    }
    if (fullName.length < 3) {
      throw new HttpsError('invalid-argument', 'Informe o nome completo.')
    }

    assertLookupRateLimit(`lookup:${token}`)

    const linkSnap = await db.collection('visitGuestLinks').doc(token).get()
    if (!linkSnap.exists) {
      throw new HttpsError('not-found', 'Link do portal não encontrado.')
    }

    const link = linkSnap.data() ?? {}
    if (link.revoked === true) {
      throw new HttpsError('failed-precondition', 'Link cancelado.')
    }

    const expiresAtTs = link.expiresAtTs?.toMillis?.()
      ?? (link.expiresAt ? Date.parse(String(link.expiresAt)) : NaN)
    if (Number.isFinite(expiresAtTs) && expiresAtTs < Date.now()) {
      throw new HttpsError('failed-precondition', 'Link expirado.')
    }

    const visitId = String(link.visitId ?? '')
    if (!visitId) {
      throw new HttpsError('failed-precondition', 'Link sem visita vinculada.')
    }

    const visitSnap = await db.collection('visits').doc(visitId).get()
    if (!visitSnap.exists) {
      throw new HttpsError('not-found', 'Visita não encontrada.')
    }
    const orgId = String(visitSnap.get('orgId') ?? '')
    if (!orgId) {
      throw new HttpsError('failed-precondition', 'Visita sem organização.')
    }

    const needle = normalizeName(fullName)
    const visitorsSnap = await db
      .collection('visitors')
      .where('orgId', '==', orgId)
      .get()

    const match = visitorsSnap.docs.find((docSnap) => {
      const data = docSnap.data()
      if (data.isDeleted === true) return false
      return normalizeName(String(data.name ?? '')) === needle
    })

    if (!match) {
      logger.info('guestLookupVisitorByName: sem match', { token, orgId })
      return { found: false }
    }

    const data = match.data()
    return {
      found: true,
      visitor: {
        name: String(data.name ?? ''),
        company: data.company ? String(data.company) : undefined,
        role: data.role ? String(data.role) : undefined,
      },
    }
  },
)
