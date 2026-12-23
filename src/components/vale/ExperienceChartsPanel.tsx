import { useEffect, useMemo, useRef, useState } from 'react'
import { ValeBreakdownCards } from '@/components/vale/ValeBreakdownCards'
import { ValeCostOverviewPanel } from '@/components/vale/ValeCostOverviewPanel'
import { useAuth } from '@/contexts/AuthContext'
import { useOrg } from '@/contexts/OrgContext'
import { groupVisitsByState, groupVisitsByVp } from '@/lib/experienceCharts'
import type { ChartScope, ExperienceNoun } from '@/lib/experienceNoun'
import { visitsByMonth } from '@/lib/valeDashboardData'
import { getClientDashboardSummary } from '@/services/clientDashboard'
import { listVisitVisitors } from '@/services/visitVisitors'
import type { Visit } from '@/types'

const SELECTION_SCOPE: ChartScope = { of: 'da seleção', in: 'na seleção' }

function monthBounds(visits: Visit[]): { startIso: string; endIso: string } | null {
  const starts = visits.map((visit) => visit.startDate).filter(Boolean)
  if (starts.length === 0) return null
  const ends = visits.map((visit) => visit.endDate || visit.startDate).filter(Boolean)
  return {
    startIso: starts.reduce((min, value) => (value < min ? value : min)),
    endIso: ends.reduce((max, value) => (value > max ? value : max)),
  }
}

/** Gráficos do dashboard (sem o financeiro) calculados sobre uma lista de experiências. */
export function ExperienceChartsPanel({
  visits,
  noun,
  startIso,
  endIso,
  onSelect,
}: {
  /** Já filtradas; canceladas ficam fora dos números, como no dashboard. */
  visits: Visit[]
  noun: ExperienceNoun
  /** Eixo do gráfico por mês; sem período, vai da primeira à última experiência. */
  startIso?: string
  endIso?: string
  onSelect: (visits: Visit[]) => void
}) {
  const { user, isPlatformAdmin, isClient } = useAuth()
  const { activeOrgId } = useOrg()
  const [visitorCount, setVisitorCount] = useState(0)
  const visitorIdsByVisit = useRef(new Map<string, string[]>())

  const realized = useMemo(() => visits.filter((v) => v.status === 'concluida'), [visits])
  const pending = useMemo(
    () => visits.filter((v) => v.status === 'planejamento' || v.status === 'em_andamento'),
    [visits],
  )
  const operational = useMemo(() => [...realized, ...pending], [realized, pending])
  const byState = useMemo(() => groupVisitsByState(operational), [operational])
  const byVp = useMemo(() => groupVisitsByVp(operational), [operational])
  const monthRows = useMemo(() => {
    const bounds = startIso && endIso ? { startIso, endIso } : monthBounds(operational)
    return bounds ? visitsByMonth(operational, bounds.startIso, bounds.endIso) : []
  }, [operational, startIso, endIso])

  useEffect(() => {
    if (!user || !activeOrgId || operational.length === 0) {
      setVisitorCount(0)
      return
    }
    let cancelled = false
    const ids = operational.map((visit) => visit.id)
    void (async () => {
      try {
        if (isClient) {
          const summary = await getClientDashboardSummary(activeOrgId, ids)
          if (!cancelled) setVisitorCount(summary.visitorCount)
          return
        }
        const cache = visitorIdsByVisit.current
        const missing = ids.filter((id) => !cache.has(id))
        const links = await Promise.all(
          missing.map((id) => listVisitVisitors(id, user.uid, isPlatformAdmin)),
        )
        missing.forEach((id, index) => cache.set(id, links[index].map((l) => l.visitorId)))
        if (!cancelled) {
          setVisitorCount(new Set(ids.flatMap((id) => cache.get(id) ?? [])).size)
        }
      } catch (error) {
        console.error(error)
        if (!cancelled) setVisitorCount(0)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [operational, user, activeOrgId, isClient, isPlatformAdmin])

  return (
    <div className="space-y-5">
      <ValeCostOverviewPanel
        noun={noun}
        scope={SELECTION_SCOPE}
        stats={{
          totalVisits: operational.length,
          realizedVisits: realized.length,
          pendingVisits: pending.length,
          visitorCount,
        }}
        vpRows={byVp.map((row) => ({ label: row.label, count: row.count }))}
        onSelectVp={(label) => onSelect(byVp.find((row) => row.label === label)?.items ?? [])}
        onSelectKpi={(kind) =>
          onSelect(kind === 'total' ? operational : kind === 'realized' ? realized : pending)
        }
      />
      <ValeBreakdownCards
        noun={noun}
        scope={SELECTION_SCOPE}
        stateRows={byState.map((row) => ({ key: row.label, label: row.label, count: row.count }))}
        vpRows={byVp.map((row) => ({ key: row.label, label: row.label, count: row.count }))}
        monthRows={monthRows}
        onSelectStates={(keys) =>
          onSelect(byState.filter((row) => keys.includes(row.label)).flatMap((row) => row.items))
        }
        onSelectVps={(keys) =>
          onSelect(byVp.filter((row) => keys.includes(row.label)).flatMap((row) => row.items))
        }
        onSelectMonth={(key) => onSelect(monthRows.find((row) => row.key === key)?.items ?? [])}
      />
    </div>
  )
}
