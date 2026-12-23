import { BRAZILIAN_STATES } from '@/lib/constants'
import { VALE_VPS, valeVpLabel } from '@/lib/valeVp'
import type { Visit } from '@/types'

export interface VisitGroupRow {
  label: string
  items: Visit[]
  count: number
}

/** Todas as UFs aparecem (mesmo com 0); "Sem estado" só quando houver experiência sem UF. */
export function groupVisitsByState(visits: Visit[]): VisitGroupRow[] {
  const map = new Map<string, Visit[]>(BRAZILIAN_STATES.map((uf): [string, Visit[]] => [uf, []]))
  for (const visit of visits) {
    const key = visit.state?.trim() || 'Sem estado'
    const list = map.get(key) ?? []
    list.push(visit)
    map.set(key, list)
  }
  return [...map.entries()]
    .map(([label, items]) => ({ label, items, count: items.length }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, 'pt-BR'))
}

export function groupVisitsByVp(visits: Visit[]): VisitGroupRow[] {
  const map = new Map<string, Visit[]>()
  for (const vp of VALE_VPS) map.set(vp, [])
  map.set('Sem VP', [])
  for (const visit of visits) {
    const raw = visit.vp?.trim() ?? ''
    const key = raw && (VALE_VPS as readonly string[]).includes(raw) ? raw : valeVpLabel(visit.vp)
    const list = map.get(key) ?? []
    list.push(visit)
    map.set(key, list)
  }
  return [...map.entries()]
    .map(([label, items]) => ({ label, items, count: items.length }))
    .filter((row) => row.count > 0 || (VALE_VPS as readonly string[]).includes(row.label))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, 'pt-BR'))
}
