import type { VisitorGift } from '@/types'
import { formatDate } from '@/lib/utils'

function normalizeGiftName(name: string): string {
  return name
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}

/** Brindes já entregues em outras visitas (ou sem visita registrada). */
export function previousGifts(
  gifts: VisitorGift[] | undefined,
  currentVisitId?: string,
): VisitorGift[] {
  return (gifts ?? []).filter(
    (g) => g.name.trim() && (!currentVisitId || g.visitId !== currentVisitId),
  )
}

/** Entregas anteriores do mesmo brinde (comparação sem acento/caixa). */
export function findSameGift(
  gifts: VisitorGift[] | undefined,
  name: string,
  currentVisitId?: string,
): VisitorGift[] {
  const needle = normalizeGiftName(name)
  if (!needle) return []
  return previousGifts(gifts, currentVisitId).filter(
    (g) => normalizeGiftName(g.name) === needle,
  )
}

/** Mais recente primeiro; brindes antigos sem data vão para o fim. */
export function sortGiftsByDate(gifts: VisitorGift[] | undefined): VisitorGift[] {
  return (gifts ?? [])
    .filter((g) => g.name.trim())
    .sort((a, b) => {
      if (!a.givenAt && !b.givenAt) return 0
      if (!a.givenAt) return 1
      if (!b.givenAt) return -1
      return b.givenAt.localeCompare(a.givenAt)
    })
}

export function describeGift(gift: VisitorGift): string {
  const parts = [gift.quantity && gift.quantity > 1 ? `${gift.quantity}× ${gift.name}` : gift.name]
  const where = [
    gift.visitTitle,
    gift.givenAt ? formatDate(gift.givenAt) : undefined,
  ].filter(Boolean)
  if (where.length) parts.push(`(${where.join(', ')})`)
  return parts.join(' ')
}

export function describeGifts(gifts: VisitorGift[]): string {
  return gifts.map(describeGift).join('; ')
}
