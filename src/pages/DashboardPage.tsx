import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  CalendarDays,
  CalendarRange,
  Clock3,
  DollarSign,
  TrendingUp,
  Users,
  AlertTriangle,
  MapPin,
} from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { CyclePeriodFields } from '@/components/shared/CyclePeriodFields'
import { EmptyState } from '@/components/shared/PageHeader'
import { ListRowLink, SectionCardHeader } from '@/components/shared/ListRow'
import { VisitStatusBadge, TaskStatusBadge } from '@/components/shared/StatusBadge'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Label } from '@/components/ui/label'
import { Skeleton } from '@/components/ui/skeleton'
import { Switch } from '@/components/ui/switch'
import { ValeBreakdownCards } from '@/components/vale/ValeBreakdownCards'
import { ValeCostOverviewPanel } from '@/components/vale/ValeCostOverviewPanel'
import { ValeCycleSelect } from '@/components/vale/ValeCycleSelect'
import { ValeFinancePanel } from '@/components/vale/ValeFinancePanel'
import { useAuth } from '@/contexts/AuthContext'
import { useOrg } from '@/contexts/OrgContext'
import { useCyclePeriod } from '@/hooks/useCyclePeriod'
import { BRAZILIAN_STATES } from '@/lib/constants'
import { VALE_MONTH_MOCK } from '@/lib/valeDashboardMock'
import { usesValeDashboard } from '@/lib/orgDashboard'
import { sumContracted, sumRealized } from '@/lib/financeMetrics'
import { visitsByMonth } from '@/lib/valeDashboardData'
import { VALE_VPS, valeVpLabel } from '@/lib/valeVp'
import { cn, formatCurrency, formatDate } from '@/lib/utils'
import { useEnforcedExperienceKind, type ExperienceKindFilter } from '@/lib/orgModules'
import { experienceNoun } from '@/lib/experienceNoun'
import {
  getClientDashboardSummary,
  type ClientDashboardSummary,
} from '@/services/clientDashboard'
import {
  VISIT_EVENT_KINDS,
  VISIT_EXPERIENCE_KINDS,
  visitEventKindLabel,
  visitEventLabel,
  visitOverlapsPeriod,
  visitsPeriodHref,
} from '@/lib/visitEvent'
import { listVisits } from '@/services/visits'
import { listPendingTasks } from '@/services/tasks'
import { listFinanceItemsByOwner } from '@/services/finance'
import { listVisitVisitors } from '@/services/visitVisitors'
import { listVisitors } from '@/services/visitors'
import type { FinanceItem, Task, Visit, VisitEventKind, Visitor } from '@/types'
import { Badge } from '@/components/ui/badge'

function visitorCreatedIso(visitor: Visitor): string | null {
  const raw = visitor.createdAt
  if (!raw) return null
  if (typeof raw === 'object' && raw !== null && 'toDate' in raw) {
    const date = (raw as { toDate: () => Date }).toDate()
    if (Number.isNaN(date.getTime())) return null
    return date.toISOString().slice(0, 10)
  }
  const date = new Date(String(raw))
  if (Number.isNaN(date.getTime())) return null
  return date.toISOString().slice(0, 10)
}

const DASHBOARD_KIND_KEY = 'dashboard-experience-kind'

type KpiRecord = {
  id: string
  name: string
  href: string
}

function KpiValue({
  value,
  records,
  onPreview,
}: {
  value: string
  records?: KpiRecord[]
  onPreview?: (records: KpiRecord[]) => void
}) {
  if (!records) {
    return <div className="font-display text-2xl font-semibold tracking-tight tabular-nums">{value}</div>
  }

  return (
    <button
      type="button"
      aria-label={`${value}. Exibir experiências no painel do ciclo`}
      onMouseEnter={() => onPreview?.(records)}
      onFocus={() => onPreview?.(records)}
      onClick={() => onPreview?.(records)}
      className="cursor-pointer border-b border-dashed border-current/35 font-display text-2xl font-semibold tracking-tight tabular-nums outline-none transition-opacity hover:opacity-80 focus-visible:opacity-80"
    >
      {value}
    </button>
  )
}

export function DashboardPage() {
  const { user, isPlatformAdmin, role, isClient } = useAuth()
  const { activeOrgId, activeOrg, isOrgAdmin } = useOrg()
  const isValeDash = usesValeDashboard(activeOrg)
  const {
    cycleLabel,
    isDefaultCycle,
    range,
    cycleStart,
    cycleEnd,
    setCycleStart,
    setCycleEnd,
    setCycleRange,
    resetCycle,
  } = useCyclePeriod({ notify: true })
  const canViewAllPendingTasks = isPlatformAdmin || isOrgAdmin || role === 'admin'
  const [experienceKind, setExperienceKind] = useState<ExperienceKindFilter>(() =>
    localStorage.getItem(DASHBOARD_KIND_KEY) === 'eventos' ? 'eventos' : 'visitas',
  )
  const orgModules = useEnforcedExperienceKind(experienceKind, setExperienceKind)
  const changeExperienceKind = (kind: ExperienceKindFilter) => {
    setExperienceKind(kind)
    localStorage.setItem(DASHBOARD_KIND_KEY, kind)
    setPreviewRecordIds(null)
  }
  const noun = experienceNoun(experienceKind)
  const [clientSummary, setClientSummary] = useState<ClientDashboardSummary | null>(null)
  const [loading, setLoading] = useState(true)
  const [visits, setVisits] = useState<Visit[]>([])
  const [allPendingTasks, setAllPendingTasks] = useState<Task[]>([])
  const [showAllPendingTasks, setShowAllPendingTasks] = useState(true)
  const [financeItems, setFinanceItems] = useState<FinanceItem[]>([])
  const [visitorCount, setVisitorCount] = useState(0)
  const [newVisitorsInCycle, setNewVisitorsInCycle] = useState(0)
  const [previewRecordIds, setPreviewRecordIds] = useState<string[] | null>(null)

  const load = useCallback(async () => {
    if (!user || !activeOrgId) return
    setLoading(true)
    try {
      const visitsData = await listVisits(activeOrgId, user.uid, isPlatformAdmin, role)
      if (isClient) {
        const tasksData = await listPendingTasks(
          activeOrgId,
          user.uid,
          isPlatformAdmin,
          role,
          visitsData,
          { assigneeFilter: 'all' },
        ).catch(() => [] as Task[])
        setVisits(visitsData)
        setAllPendingTasks(tasksData)
        setFinanceItems([])
        setNewVisitorsInCycle(0)
        return
      }
      const assigneeFilter = canViewAllPendingTasks ? 'all' : 'me'
      const [tasksData, financeData, visitorsData] = await Promise.all([
        listPendingTasks(activeOrgId, user.uid, isPlatformAdmin, role, visitsData, {
          assigneeFilter,
        }),
        listFinanceItemsByOwner(activeOrgId, user.uid, isPlatformAdmin, role, visitsData),
        listVisitors(activeOrgId),
      ])
      setVisits(visitsData)
      setAllPendingTasks(tasksData)
      setFinanceItems(financeData)
      setNewVisitorsInCycle(
        visitorsData.filter((visitor) => {
          const created = visitorCreatedIso(visitor)
          if (!created) return false
          return created >= range.startIso && created <= range.endIso
        }).length,
      )
    } catch (error) {
      console.error(error)
      toast.error('Erro ao carregar o dashboard')
    } finally {
      setLoading(false)
    }
  }, [
    user,
    activeOrgId,
    isPlatformAdmin,
    role,
    isClient,
    canViewAllPendingTasks,
    range.startIso,
    range.endIso,
  ])

  const kindVisits = useMemo(
    () =>
      visits.filter((visit) =>
        experienceKind === 'eventos' ? visit.eventKind === 'evento' : visit.eventKind !== 'evento',
      ),
    [visits, experienceKind],
  )
  const kindVisitIds = useMemo(() => new Set(kindVisits.map((visit) => visit.id)), [kindVisits])

  const tasks = useMemo(() => {
    if (!user) return []
    const ofKind = allPendingTasks.filter((task) => kindVisitIds.has(task.visitId))
    const scoped =
      isClient || (canViewAllPendingTasks && showAllPendingTasks)
        ? ofKind
        : ofKind.filter((task) => task.assigneeId === user.uid)
    return scoped.slice(0, 8)
  }, [allPendingTasks, canViewAllPendingTasks, isClient, kindVisitIds, showAllPendingTasks, user])

  useEffect(() => {
    void load()
  }, [load])

  const cycleVisits = useMemo(() => {
    return kindVisits.filter((v) => visitOverlapsPeriod(v, range.startIso, range.endIso))
  }, [kindVisits, range.endIso, range.startIso])

  /** Realizadas = concluídas. A realizar = planejamento + em andamento. Canceladas fora. */
  const realizedVisits = useMemo(
    () => cycleVisits.filter((v) => v.status === 'concluida'),
    [cycleVisits],
  )
  const pendingVisits = useMemo(
    () =>
      cycleVisits.filter(
        (v) => v.status === 'planejamento' || v.status === 'em_andamento',
      ),
    [cycleVisits],
  )
  const operationalCycleVisits = useMemo(
    () => [...realizedVisits, ...pendingVisits],
    [realizedVisits, pendingVisits],
  )

  const cycleFinanceItems = useMemo(() => {
    const ids = new Set(cycleVisits.map((v) => v.id))
    return financeItems.filter((item) => ids.has(item.visitId))
  }, [cycleVisits, financeItems])

  const visitorSourceVisits = isValeDash ? operationalCycleVisits : cycleVisits

  useEffect(() => {
    if (!isClient || !activeOrgId) return
    let cancelled = false
    const ids = visitorSourceVisits.map((visit) => visit.id)
    void getClientDashboardSummary(activeOrgId, ids)
      .then((summary) => {
        if (!cancelled) setClientSummary(summary)
      })
      .catch((error) => {
        console.error(error)
        if (!cancelled) setClientSummary(null)
      })
    return () => {
      cancelled = true
    }
  }, [isClient, activeOrgId, visitorSourceVisits])

  const cycleContractTotal = useMemo(
    () => (isClient ? (clientSummary?.contractTotal ?? 0) : sumContracted(cycleFinanceItems)),
    [isClient, clientSummary, cycleFinanceItems],
  )

  /** Gasto do ciclo: realizado (pago / NF). Fallback visual: contratado se ainda sem realizado. */
  const cycleSpend = useMemo(
    () => (isClient ? (clientSummary?.spendTotal ?? 0) : sumRealized(cycleFinanceItems)),
    [isClient, clientSummary, cycleFinanceItems],
  )

  useEffect(() => {
    if (isClient) {
      setVisitorCount(clientSummary?.visitorCount ?? 0)
      return
    }
    if (!user || visitorSourceVisits.length === 0) {
      setVisitorCount(0)
      return
    }
    let cancelled = false
    void (async () => {
      try {
        const links = await Promise.all(
          visitorSourceVisits.map((v) =>
            listVisitVisitors(v.id, user.uid, isPlatformAdmin),
          ),
        )
        if (!cancelled) {
          setVisitorCount(new Set(links.flat().map((l) => l.visitorId)).size)
        }
      } catch (error) {
        console.error(error)
        if (!cancelled) setVisitorCount(0)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [visitorSourceVisits, user, isPlatformAdmin, isClient, clientSummary])

  const planningVisits = cycleVisits.filter((v) => v.status === 'planejamento')
  const ongoingVisits = cycleVisits.filter((v) => v.status === 'em_andamento')
  const vipCommercialVisits = cycleVisits.filter(
    (v) => v.eventKind === 'visita_vip' && v.vipSubtype === 'comercial',
  )

  const visitsByState = useMemo(() => {
    // Todas as UFs aparecem (mesmo com 0 visitas); "Sem estado" só quando houver visita sem UF.
    const map = new Map<string, Visit[]>(
      BRAZILIAN_STATES.map((uf): [string, Visit[]] => [uf, []]),
    )
    for (const visit of operationalCycleVisits) {
      const key = visit.state?.trim() || 'Sem estado'
      const list = map.get(key) ?? []
      list.push(visit)
      map.set(key, list)
    }
    return [...map.entries()]
      .map(([label, items]) => ({ label, items, count: items.length }))
      .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, 'pt-BR'))
  }, [operationalCycleVisits])

  const visitsByVp = useMemo(() => {
    const map = new Map<string, Visit[]>()
    for (const vp of VALE_VPS) map.set(vp, [])
    map.set('Sem VP', [])
    for (const visit of operationalCycleVisits) {
      const raw = visit.vp?.trim() ?? ''
      const key =
        raw && (VALE_VPS as readonly string[]).includes(raw) ? raw : valeVpLabel(visit.vp)
      const list = map.get(key) ?? []
      list.push(visit)
      map.set(key, list)
    }
    return [...map.entries()]
      .map(([label, items]) => ({ label, items, count: items.length }))
      .filter(
        (row) =>
          row.count > 0 || (VALE_VPS as readonly string[]).includes(row.label),
      )
      .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, 'pt-BR'))
  }, [operationalCycleVisits])

  const eventKindCounts = useMemo(() => {
    const counts = Object.fromEntries(
      VISIT_EVENT_KINDS.map((kind) => [kind, [] as Visit[]]),
    ) as Record<VisitEventKind, Visit[]>
    for (const visit of cycleVisits) {
      if (visit.eventKind && counts[visit.eventKind]) {
        counts[visit.eventKind].push(visit)
      }
    }
    return counts
  }, [cycleVisits])

  const toKpiRecords = (items: Visit[]): KpiRecord[] =>
    [...items]
      .sort((a, b) => a.startDate.localeCompare(b.startDate))
      .map((visit) => ({
        id: visit.id,
        name: visit.title,
        href: `/experiencias/${visit.id}`,
      }))
  const upcoming = [...cycleVisits].sort((a, b) => a.startDate.localeCompare(b.startDate))
  const periodHref = visitsPeriodHref(range.startIso, range.endIso)

  const visitById = useMemo(() => new Map(visits.map((v) => [v.id, v])), [visits])
  const displayedVisits = previewRecordIds
    ? previewRecordIds.flatMap((id) => {
        const visit = visitById.get(id)
        return visit ? [visit] : []
      })
    : upcoming

  const eventKindTone: Record<VisitEventKind, string> = isValeDash
    ? {
        visita_vip: 'bg-[#ECB11F]/15 text-[#8A6500]',
        comunidade_prioritaria: 'bg-[#007E7A]/12 text-[#005F5B]',
        visita_comunidade: 'bg-[#007E7A]/10 text-[#007E7A]',
        evento: 'bg-[#003D3A]/10 text-[#003D3A]',
      }
    : {
        visita_vip: 'bg-amber-500/10 text-amber-800 dark:text-amber-400',
        comunidade_prioritaria: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400',
        visita_comunidade: 'bg-teal-500/10 text-teal-700 dark:text-teal-400',
        evento: 'bg-indigo-500/10 text-indigo-700 dark:text-indigo-400',
      }

  // Mesmos cards para todas as organizações (no Vale ficam abaixo do painel de gráficos).
  const isEventsDash = experienceKind === 'eventos'
  const kpis = [
    {
      label: `Total de ${noun.many} do ciclo`,
      value: String(cycleVisits.length),
      records: toKpiRecords(cycleVisits),
      hint: `Tod${isEventsDash ? 'os os' : 'as as'} ${noun.many} · ciclo ${cycleLabel}`,
      icon: CalendarDays,
      tone: 'bg-brand/15 text-brand-foreground dark:text-brand',
    },
    {
      label: `${noun.Many} ${noun.Realized.toLowerCase()}`,
      value: String(realizedVisits.length),
      records: toKpiRecords(realizedVisits),
      hint: `Concluíd${isEventsDash ? 'os' : 'as'} · ciclo ${cycleLabel}`,
      icon: CalendarDays,
      tone: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400',
    },
    ...(isEventsDash
      ? [
          {
            label: 'Eventos internos',
            value: String(cycleVisits.filter((v) => v.eventScope === 'interno').length),
            records: toKpiRecords(cycleVisits.filter((v) => v.eventScope === 'interno')),
            hint: `Escopo interno · ciclo ${cycleLabel}`,
            icon: CalendarDays,
            tone: eventKindTone.evento,
          },
          {
            label: 'Eventos externos',
            value: String(cycleVisits.filter((v) => v.eventScope === 'externo').length),
            records: toKpiRecords(cycleVisits.filter((v) => v.eventScope === 'externo')),
            hint: `Escopo externo · ciclo ${cycleLabel}`,
            icon: CalendarDays,
            tone: 'bg-orange-500/10 text-orange-700 dark:text-orange-400',
          },
        ]
      : [
          ...VISIT_EXPERIENCE_KINDS.map((kind) => ({
            label: visitEventKindLabel(kind),
            value: String(eventKindCounts[kind].length),
            records: toKpiRecords(eventKindCounts[kind]),
            hint: `Tipo de experiência · ciclo ${cycleLabel}`,
            icon: CalendarDays,
            tone: eventKindTone[kind],
          })),
          {
            label: 'VIP comerciais',
            value: String(vipCommercialVisits.length),
            records: toKpiRecords(vipCommercialVisits),
            hint: `Subtipo Comercial · ciclo ${cycleLabel}`,
            icon: TrendingUp,
            tone: 'bg-orange-500/10 text-orange-700 dark:text-orange-400',
          },
        ]),
    {
      label: 'Em planejamento',
      value: String(planningVisits.length),
      records: toKpiRecords(planningVisits),
      icon: Clock3,
      tone: 'bg-warning/10 text-warning',
    },
    {
      label: 'Em andamento',
      value: String(ongoingVisits.length),
      records: toKpiRecords(ongoingVisits),
      icon: TrendingUp,
      tone: 'bg-sky-500/10 text-sky-700 dark:text-sky-400',
    },
    {
      label: 'Total de visitantes',
      value: String(visitorCount),
      hint: `Vinculados ${isEventsDash ? 'aos eventos' : 'às visitas'} do ciclo ${cycleLabel}`,
      icon: Users,
      tone: 'bg-violet-500/10 text-violet-700 dark:text-violet-400',
    },
    ...(!isClient
      ? [
          {
            label: 'Novos no CRM',
            value: String(newVisitorsInCycle),
            hint: `Cadastrados no ciclo ${cycleLabel}`,
            icon: Users,
            tone: 'bg-fuchsia-500/10 text-fuchsia-700 dark:text-fuchsia-400',
          },
        ]
      : []),
    {
      label: isValeDash ? 'Total de gastos do ciclo' : 'Gastos do ciclo',
      value: formatCurrency(cycleSpend),
      hint: `Ciclo ${cycleLabel}`,
      icon: DollarSign,
      tone: 'bg-brand/15 text-brand-foreground dark:text-brand',
    },
  ]


  const monthRows = useMemo(
    () => visitsByMonth(operationalCycleVisits, range.startIso, range.endIso),
    [operationalCycleVisits, range.startIso, range.endIso],
  )
  /** Filtra a lista "Visitas do ciclo" (clique em gráficos/KPIs do dashboard Vale) e rola até ela. */
  const showVisits = useCallback((items: Visit[]) => {
    if (items.length === 0) {
      toast.info(`${noun.none} nesta seleção`)
      return
    }
    const sorted = [...items].sort((a, b) => a.startDate.localeCompare(b.startDate))
    setPreviewRecordIds([...new Set(sorted.map((visit) => visit.id))])
    window.setTimeout(() => {
      document
        .getElementById('dashboard-visit-list')
        ?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }, 50)
  }, [noun])

  const cycleActions = (
    <CyclePeriodFields
      className="sm:w-auto"
      cycleStart={cycleStart}
      cycleEnd={cycleEnd}
      isDefaultCycle={isDefaultCycle}
      onStartChange={setCycleStart}
      onEndChange={setCycleEnd}
      onReset={resetCycle}
    />
  )

  const kindTabs = orgModules.both ? (
    <div
      className="inline-flex w-fit items-center gap-1 rounded-lg border bg-card p-1"
      role="tablist"
      aria-label="Tipo de experiência do dashboard"
    >
      <Button
        type="button"
        role="tab"
        size="sm"
        variant={experienceKind === 'visitas' ? 'secondary' : 'ghost'}
        className={cn('h-8 gap-2', experienceKind === 'visitas' && 'shadow-sm')}
        aria-selected={experienceKind === 'visitas'}
        onClick={() => changeExperienceKind('visitas')}
      >
        <MapPin className="h-4 w-4" />
        Visitas
      </Button>
      <Button
        type="button"
        role="tab"
        size="sm"
        variant={experienceKind === 'eventos' ? 'secondary' : 'ghost'}
        className={cn('h-8 gap-2', experienceKind === 'eventos' && 'shadow-sm')}
        aria-selected={experienceKind === 'eventos'}
        onClick={() => changeExperienceKind('eventos')}
      >
        <CalendarRange className="h-4 w-4" />
        Eventos
      </Button>
    </div>
  ) : null

  const kpiCards = loading ? (
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {Array.from({ length: 8 }).map((_, i) => (
        <Skeleton key={i} className="h-28 w-full rounded-xl" />
      ))}
    </div>
  ) : (
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {kpis.map((kpi, index) => (
        <Card
          key={kpi.label}
          className="relative animate-fade-in-up transition-shadow hover:shadow-[0_2px_8px_rgba(15,47,42,0.06)] hover:z-50 focus-within:z-50"
          style={{ animationDelay: `${index * 40}ms` }}
        >
          <CardHeader className="flex flex-row items-start justify-between space-y-0">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              {kpi.label}
            </CardTitle>
            <div
              className={`flex h-8 w-8 items-center justify-center rounded-lg ${kpi.tone}`}
            >
              <kpi.icon className="h-4 w-4" />
            </div>
          </CardHeader>
          <CardContent>
            <KpiValue
              value={kpi.value}
              records={'records' in kpi ? kpi.records : undefined}
              onPreview={(records) => setPreviewRecordIds(records.map((record) => record.id))}
            />
            {kpi.hint ? (
              <p className="mt-1.5 text-xs text-muted-foreground">{kpi.hint}</p>
            ) : null}
          </CardContent>
        </Card>
      ))}
    </div>
  )

  const eventsAndTasks = (
      <div className="grid gap-4 lg:grid-cols-5">
        <Card id="dashboard-visit-list" className="scroll-mt-4 lg:col-span-3">
          <SectionCardHeader
            title={
              previewRecordIds
                ? `${noun.Many} selecionad${isEventsDash ? 'os' : 'as'}`
                : `${noun.Many} do ciclo`
            }
            icon={MapPin}
            count={loading ? undefined : displayedVisits.length}
            action={
              <div className="flex items-center gap-3">
                {previewRecordIds ? (
                  <button
                    type="button"
                    onClick={() => setPreviewRecordIds(null)}
                    className="text-xs font-medium text-muted-foreground underline-offset-4 hover:underline"
                  >
                    Limpar filtro
                  </button>
                ) : null}
                {!isClient ? (
                  <Link
                    to={periodHref}
                    className="text-xs font-medium text-primary underline-offset-4 hover:underline"
                  >
                    Ver todos
                  </Link>
                ) : null}
              </div>
            }
          />
          <CardContent className="space-y-2">
            {loading ? (
              Array.from({ length: 3 }).map((_, i) => (
                <Skeleton key={i} className="h-16 w-full rounded-xl" />
              ))
            ) : displayedVisits.length === 0 ? (
              <EmptyState
                compact
                icon={MapPin}
                title={`${noun.none} no ciclo`}
                description={
                  kindVisits.length > 0
                    ? 'Há experiências fora deste período. Amplie o ciclo para vê-las.'
                    : isClient
                      ? 'Ajuste o período do ciclo.'
                      : 'Ajuste o período do ciclo ou cadastre uma nova experiência.'
                }
                action={
                  kindVisits.length > 0 ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        const starts = kindVisits.map((visit) => visit.startDate).filter(Boolean)
                        const ends = kindVisits.map((visit) => visit.endDate || visit.startDate).filter(Boolean)
                        if (starts.length === 0) return
                        setCycleRange(
                          starts.reduce((min, value) => (value < min ? value : min)),
                          ends.reduce((max, value) => (value > max ? value : max)),
                        )
                      }}
                    >
                      Mostrar experiências fora do ciclo
                    </Button>
                  ) : undefined
                }
              />
            ) : (
              displayedVisits.map((visit) => (
                <ListRowLink
                  key={visit.id}
                  to={isClient ? `/planejamento?visita=${visit.id}` : `/experiencias/${visit.id}`}
                  title={visit.title}
                  meta={`${visitEventLabel(visit)} · ${formatDate(visit.startDate)}${visit.city ? ` · ${visit.city}` : ''}`}
                  trailing={
                    <div className="flex flex-col items-end gap-1">
                      <VisitStatusBadge status={visit.status} />
                      <Badge variant="secondary" className="font-normal text-[10px]">
                        {visitEventKindLabel(visit.eventKind)}
                      </Badge>
                    </div>
                  }
                />
              ))
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <SectionCardHeader
            title="Tarefas pendentes"
            icon={AlertTriangle}
            count={loading ? undefined : tasks.length}
            action={
              canViewAllPendingTasks ? (
                <div className="flex items-center gap-2">
                  <Label
                    htmlFor="dashboard-pending-tasks-scope"
                    className="cursor-pointer text-xs font-medium text-muted-foreground"
                  >
                    {showAllPendingTasks ? 'Todas' : 'Minhas'}
                  </Label>
                  <Switch
                    id="dashboard-pending-tasks-scope"
                    checked={showAllPendingTasks}
                    onCheckedChange={setShowAllPendingTasks}
                    aria-label={
                      showAllPendingTasks
                        ? 'Mostrando todas as tarefas. Alternar para só as minhas.'
                        : 'Mostrando só as minhas tarefas. Alternar para todas.'
                    }
                  />
                </div>
              ) : undefined
            }
          />
          <CardContent className="space-y-2">
            {loading ? (
              Array.from({ length: 3 }).map((_, i) => (
                <Skeleton key={i} className="h-16 w-full rounded-xl" />
              ))
            ) : tasks.length === 0 ? (
              <EmptyState
                compact
                icon={Clock3}
                title="Nenhuma tarefa pendente"
                description={
                  canViewAllPendingTasks && !showAllPendingTasks
                    ? 'Você não tem tarefas atribuídas no momento.'
                    : 'As tarefas do planejamento aparecerão aqui.'
                }
              />
            ) : (
              tasks.map((task) => {
                const visit = visitById.get(task.visitId)
                return (
                  <ListRowLink
                    key={task.id}
                    to={`/planejamento?visita=${task.visitId}`}
                    title={task.title}
                    meta={[
                      visit?.title,
                      task.assigneeName &&
                      canViewAllPendingTasks &&
                      showAllPendingTasks
                        ? task.assigneeName
                        : null,
                      `Prazo: ${task.dueDate ? formatDate(task.dueDate) : 'Sem prazo'}`,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                    trailing={<TaskStatusBadge status={task.status} />}
                  />
                )
              })
            )}
          </CardContent>
        </Card>
      </div>
  )

  if (isValeDash) {
    return (
      <div className="animate-fade-in space-y-5">
        <div className="mb-7 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0 space-y-1.5">
            <h1 className="font-display text-2xl font-semibold tracking-tight text-foreground md:text-[1.65rem]">
              Dashboard
            </h1>
            <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground">
              Visão geral {isEventsDash ? 'dos eventos' : 'das visitas'} e do contrato
            </p>
          </div>
          <ValeCycleSelect
            cycleStart={cycleStart}
            cycleEnd={cycleEnd}
            isDefaultCycle={isDefaultCycle}
            onStartChange={setCycleStart}
            onEndChange={setCycleEnd}
            onReset={resetCycle}
          />
        </div>

        {kindTabs}

        {loading ? (
          <div className="space-y-5">
            <Skeleton className="h-[26rem] w-full rounded-2xl" />
            <Skeleton className="h-72 w-full rounded-2xl" />
          </div>
        ) : (
          <>
            <ValeCostOverviewPanel
              noun={noun}
              stats={{
                totalVisits: operationalCycleVisits.length,
                realizedVisits: realizedVisits.length,
                pendingVisits: pendingVisits.length,
                visitorCount,
              }}
              vpRows={visitsByVp.map((row) => ({ label: row.label, count: row.count }))}
              onSelectVp={(label) =>
                showVisits(visitsByVp.find((row) => row.label === label)?.items ?? [])
              }
              onSelectKpi={(kind) =>
                showVisits(
                  kind === 'total'
                    ? operationalCycleVisits
                    : kind === 'realized'
                      ? realizedVisits
                      : pendingVisits,
                )
              }
            />

            <ValeBreakdownCards
              noun={noun}
              stateRows={visitsByState.map((row) => ({
                key: row.label,
                label: row.label,
                count: row.count,
              }))}
              vpRows={visitsByVp.map((row) => ({
                key: row.label,
                label: row.label,
                count: row.count,
              }))}
              monthRows={VALE_MONTH_MOCK ?? monthRows}
              onSelectStates={(keys) =>
                showVisits(
                  visitsByState.filter((row) => keys.includes(row.label)).flatMap((row) => row.items),
                )
              }
              onSelectVps={(keys) =>
                showVisits(
                  visitsByVp.filter((row) => keys.includes(row.label)).flatMap((row) => row.items),
                )
              }
              onSelectMonth={(key) =>
                showVisits(monthRows.find((row) => row.key === key)?.items ?? [])
              }
            />

            <ValeFinancePanel
              stats={{ contractTotal: cycleContractTotal, spendTotal: cycleSpend }}
            />

            {kpiCards}
          </>
        )}

        {eventsAndTasks}
      </div>
    )
  }

  return (
    <div className="animate-fade-in space-y-6">
      <div className="mb-7 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0 space-y-1.5">
          <h1 className="font-display text-2xl font-semibold tracking-tight text-foreground md:text-[1.65rem]">
            Dashboard
          </h1>
          <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground">
            Visão geral {isEventsDash ? 'dos eventos' : 'das visitas'} · Ciclo {cycleLabel}
          </p>
        </div>
        {cycleActions}
      </div>

      {kindTabs}
      {kpiCards}
      {eventsAndTasks}
    </div>
  )
}
