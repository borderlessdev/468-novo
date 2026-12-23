import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import { BarChart3, CalendarClock, CalendarDays, CalendarRange, Columns3, Filter, LayoutGrid, List, MapPin, Plus } from 'lucide-react'
import { PageHeader } from '@/components/shared/PageHeader'
import { ExperienceChartsPanel } from '@/components/vale/ExperienceChartsPanel'
import { EmptyState } from '@/components/shared/PageHeader'
import { VisitStatusBadge } from '@/components/shared/StatusBadge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { DatePicker } from '@/components/ui/date-picker'
import { Label } from '@/components/ui/label'
import { Progress } from '@/components/ui/progress'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useAuth } from '@/contexts/AuthContext'
import { useOrg } from '@/contexts/OrgContext'
import { useVisitDialog } from '@/contexts/VisitDialogContext'
import { BRAZILIAN_STATES } from '@/lib/constants'
import { useCyclePeriod } from '@/hooks/useCyclePeriod'
import {
  kindsForExperienceTab,
  visitEventKindLabel,
  visitEventLabel,
  visitOverlapsPeriod,
  type ExperienceTab,
} from '@/lib/visitEvent'
import { cn, formatDate } from '@/lib/utils'
import { enabledEventKinds, isVisitEnabled, useOrgModules } from '@/lib/orgModules'
import { EVENT_NOUN, EXPERIENCE_NOUN, VISIT_NOUN } from '@/lib/experienceNoun'
import { usesValeDashboard } from '@/lib/orgDashboard'
import { listVisits } from '@/services/visits'
import type { Visit, VisitEventKind, VisitStatus } from '@/types'
import { Badge } from '@/components/ui/badge'

type ViewMode = 'table' | 'cards' | 'status'

const EXPERIENCE_TABS: Array<{ value: ExperienceTab; label: string; icon: typeof MapPin }> = [
  { value: 'visitas', label: 'Visitas', icon: MapPin },
  { value: 'eventos', label: 'Eventos', icon: CalendarRange },
  { value: 'periodo', label: 'Período', icon: CalendarClock },
]

function isExperienceTab(value: string | null): value is ExperienceTab {
  return value === 'visitas' || value === 'eventos' || value === 'periodo'
}

const STATUS_COLUMNS: Array<{ value: VisitStatus; label: string }> = [
  { value: 'planejamento', label: 'Planejamento' },
  { value: 'em_andamento', label: 'Em andamento' },
  { value: 'concluida', label: 'Concluídas' },
  { value: 'cancelada', label: 'Canceladas' },
]

function dateValue(value: string, endOfDay = false) {
  if (!value) return null
  const time = new Date(`${value}T${endOfDay ? '23:59:59.999' : '00:00:00.000'}`).getTime()
  return Number.isNaN(time) ? null : time
}

async function copyPvNumber(pvNumber: string) {
  try {
    await navigator.clipboard.writeText(pvNumber)
    toast.success(`PV ${pvNumber} copiada`)
  } catch {
    toast.error('Não foi possível copiar a PV')
  }
}

export function VisitsPage() {
  const { user, isPlatformAdmin, role, canWrite } = useAuth()
  const { activeOrgId, activeOrg } = useOrg()
  const isValeDash = usesValeDashboard(activeOrg)
  const { openNew } = useVisitDialog()
  const [searchParams] = useSearchParams()
  const { range } = useCyclePeriod()
  const [loading, setLoading] = useState(true)
  const [visits, setVisits] = useState<Visit[]>([])
  const [experienceTab, setExperienceTab] = useState<ExperienceTab>(() => {
    const fromUrl = searchParams.get('tab')
    if (isExperienceTab(fromUrl)) return fromUrl
    const saved = localStorage.getItem('visits-experience-tab')
    return isExperienceTab(saved) ? saved : 'visitas'
  })
  const [statusFilter, setStatusFilter] = useState<string>('todos')
  const [eventKindFilter, setEventKindFilter] = useState<string>('todos')
  const [stateFilter, setStateFilter] = useState<string>('todos')
  const [startDateFilter, setStartDateFilter] = useState(() => {
    const fromUrl = searchParams.get('de')
    if (fromUrl) return fromUrl
    const tab = searchParams.get('tab')
    const saved = localStorage.getItem('visits-experience-tab')
    if (tab === 'periodo' || (!isExperienceTab(tab) && saved === 'periodo')) {
      return range.startIso
    }
    return ''
  })
  const [endDateFilter, setEndDateFilter] = useState(() => {
    const fromUrl = searchParams.get('ate')
    if (fromUrl) return fromUrl
    const tab = searchParams.get('tab')
    const saved = localStorage.getItem('visits-experience-tab')
    if (tab === 'periodo' || (!isExperienceTab(tab) && saved === 'periodo')) {
      return range.endIso
    }
    return ''
  })
  const [viewMode, setViewMode] = useState<ViewMode>(() => {
    const saved = localStorage.getItem('visits-view-mode')
    return saved === 'table' || saved === 'cards' || saved === 'status' ? saved : 'table'
  })

  const changeViewMode = (mode: ViewMode) => {
    setViewMode(mode)
    localStorage.setItem('visits-view-mode', mode)
  }

  const applyPeriodRange = useCallback(
    (startIso: string, endIso: string) => {
      setStartDateFilter(startIso)
      setEndDateFilter(endIso)
    },
    [],
  )

  const changeExperienceTab = (tab: ExperienceTab) => {
    // Datas do ciclo em Período não devem filtrar Visitas/Eventos ao voltar.
    if (experienceTab === 'periodo' && tab !== 'periodo') {
      setStartDateFilter('')
      setEndDateFilter('')
    }
    setExperienceTab(tab)
    setEventKindFilter('todos')
    localStorage.setItem('visits-experience-tab', tab)
    if (tab === 'periodo' && (!startDateFilter || !endDateFilter)) {
      applyPeriodRange(range.startIso, range.endIso)
    }
  }

  useEffect(() => {
    const fromUrl = searchParams.get('tab')
    if (isExperienceTab(fromUrl)) {
      setExperienceTab(fromUrl)
      localStorage.setItem('visits-experience-tab', fromUrl)
    }
    const start = searchParams.get('de')
    const end = searchParams.get('ate')
    if (start) setStartDateFilter(start)
    if (end) setEndDateFilter(end)
    if (fromUrl === 'periodo' && !start && !end) {
      applyPeriodRange(range.startIso, range.endIso)
    }
  }, [applyPeriodRange, range.endIso, range.startIso, searchParams])

  const orgModules = useOrgModules()
  const visibleTabs = EXPERIENCE_TABS.filter(
    ({ value }) =>
      (value !== 'visitas' || orgModules.visits) && (value !== 'eventos' || orgModules.events),
  )
  useEffect(() => {
    if (experienceTab === 'visitas' && !orgModules.visits) setExperienceTab('eventos')
    if (experienceTab === 'eventos' && !orgModules.events) setExperienceTab('visitas')
  }, [experienceTab, orgModules.events, orgModules.visits])

  const tabKinds = kindsForExperienceTab(experienceTab).filter((kind) =>
    enabledEventKinds(orgModules).includes(kind),
  )
  const openCreate = () => openNew(experienceTab === 'eventos' ? 'evento' : undefined)

  const load = useCallback(async () => {
    if (!user || !activeOrgId) return
    setLoading(true)
    try {
      setVisits(await listVisits(activeOrgId, user.uid, isPlatformAdmin, role))
    } catch (error) {
      console.error(error)
    } finally {
      setLoading(false)
    }
  }, [user, activeOrgId, isPlatformAdmin, role])

  useEffect(() => {
    void load()
  }, [load])

  const filtered = useMemo(() => {
    const periodStart = dateValue(startDateFilter)
    const periodEnd = dateValue(endDateFilter, true)

    return visits.filter((visit) => {
      const tabOk =
        experienceTab === 'periodo'
          ? isVisitEnabled(orgModules, visit)
          : experienceTab === 'eventos'
            ? visit.eventKind === 'evento'
            : visit.eventKind !== 'evento'
      const statusOk =
        statusFilter === 'todos' || visit.status === (statusFilter as VisitStatus)
      const eventKindOk =
        eventKindFilter === 'todos' ||
        (eventKindFilter === '_none'
          ? !visit.eventKind
          : visit.eventKind === (eventKindFilter as VisitEventKind))
      const stateOk = stateFilter === 'todos' || visit.state === stateFilter
      const visitStart = dateValue(visit.startDate)
      const visitEnd = dateValue(visit.endDate, true)
      const periodOk =
        experienceTab === 'periodo'
          ? !startDateFilter || !endDateFilter
            ? true
            : visitOverlapsPeriod(visit, startDateFilter, endDateFilter)
          : (periodStart === null || (visitStart !== null && visitStart >= periodStart)) &&
            (periodEnd === null || (visitEnd !== null && visitEnd <= periodEnd))

      return tabOk && statusOk && eventKindOk && stateOk && periodOk
    })
  }, [visits, experienceTab, statusFilter, eventKindFilter, stateFilter, startDateFilter, endDateFilter, orgModules])

  const [chartSelection, setChartSelection] = useState<string[] | null>(null)
  const [showCharts, setShowCharts] = useState(
    () => localStorage.getItem('visits-show-charts') !== 'false',
  )
  const toggleCharts = () => {
    const next = !showCharts
    setShowCharts(next)
    localStorage.setItem('visits-show-charts', String(next))
    if (!next) setChartSelection(null)
  }
  useEffect(() => {
    setChartSelection(null)
  }, [filtered])
  const listed = useMemo(() => {
    if (!chartSelection) return filtered
    const ids = new Set(chartSelection)
    return filtered.filter((visit) => ids.has(visit.id))
  }, [filtered, chartSelection])
  const selectFromChart = useCallback(
    (items: Visit[]) => {
      if (items.length === 0) {
        toast.info('Nenhuma experiência nesta seleção')
        return
      }
      setChartSelection(items.map((visit) => visit.id))
      window.setTimeout(() => {
        document
          .getElementById('experiences-list')
          ?.scrollIntoView({ behavior: 'smooth', block: 'start' })
      }, 50)
    },
    [],
  )
  const chartNoun =
    experienceTab === 'eventos' ? EVENT_NOUN : experienceTab === 'visitas' ? VISIT_NOUN : EXPERIENCE_NOUN

  return (
    <div className="animate-fade-in space-y-5">
      <PageHeader
        title="Experiências"
        description={
          experienceTab === 'periodo'
            ? `${filtered.length} experiência${filtered.length === 1 ? '' : 's'} no período${startDateFilter && endDateFilter ? ` · ${formatDate(startDateFilter)} a ${formatDate(endDateFilter)}` : ''}`
            : `${filtered.length} de ${visits.length} experiência${visits.length === 1 ? '' : 's'}`
        }
        actions={
          canWrite ? (
          <Button onClick={openCreate}>
            <Plus className="h-4 w-4" />
            Nova experiência
          </Button>
          ) : undefined
        }
      />

      <div
        className="flex h-10 w-fit items-center gap-1 rounded-lg border border-border/70 bg-muted/25 p-1"
        role="tablist"
        aria-label="Visualização de experiências"
      >
        {visibleTabs.map(({ value, label, icon: Icon }) => (
          <Button
            key={value}
            type="button"
            role="tab"
            variant={experienceTab === value ? 'secondary' : 'ghost'}
            size="sm"
            className={cn('h-8 gap-2', experienceTab === value && 'shadow-sm')}
            onClick={() => changeExperienceTab(value)}
            aria-selected={experienceTab === value}
          >
            <Icon className="h-4 w-4" />
            {label}
          </Button>
        ))}
      </div>

      <Card className="w-full">
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <CardTitle className="flex items-center gap-2 text-base font-semibold">
              <Filter className="h-4 w-4" />
              Filtros
            </CardTitle>
            <div
              className="flex h-10 shrink-0 items-center gap-1 rounded-lg border border-border/70 bg-muted/25 p-1"
              aria-label="Modo de visualização"
            >
              {([
                { value: 'table', label: 'Tabela', icon: List },
                { value: 'cards', label: 'Cards', icon: LayoutGrid },
                { value: 'status', label: 'Por status', icon: Columns3 },
              ] as const).map(({ value, label, icon: Icon }) => (
                <Button
                  key={value}
                  type="button"
                  variant={viewMode === value ? 'secondary' : 'ghost'}
                  size="sm"
                  className="h-8 gap-2"
                  onClick={() => changeViewMode(value)}
                  aria-pressed={viewMode === value}
                >
                  <Icon className="h-4 w-4" />
                  <span className="hidden sm:inline">{label}</span>
                </Button>
              ))}
            </div>
          </div>
        </CardHeader>
        <CardContent className="pt-0">
          <div
            className={cn(
              'grid w-full gap-3 sm:grid-cols-2',
              experienceTab === 'periodo' ? 'xl:grid-cols-6' : 'xl:grid-cols-5',
            )}
          >
            <div className="space-y-1.5">
              <Label className="text-xs text-muted-foreground">Status</Label>
              <Select value={statusFilter} onValueChange={setStatusFilter}>
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="Status" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="todos">Todos os status</SelectItem>
                  <SelectItem value="planejamento">Planejamento</SelectItem>
                  <SelectItem value="em_andamento">Em andamento</SelectItem>
                  <SelectItem value="concluida">Concluída</SelectItem>
                  <SelectItem value="cancelada">Cancelada</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs text-muted-foreground">Tipo de experiência</Label>
              <Select value={eventKindFilter} onValueChange={setEventKindFilter}>
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="Tipo" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="todos">Todos os tipos</SelectItem>
                  {tabKinds.map((kind) => (
                    <SelectItem key={kind} value={kind}>
                      {visitEventKindLabel(kind)}
                    </SelectItem>
                  ))}
                  {experienceTab !== 'eventos' ? (
                    <SelectItem value="_none">Não classificado</SelectItem>
                  ) : null}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs text-muted-foreground">Estado</Label>
              <Select value={stateFilter} onValueChange={setStateFilter}>
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="Estado" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="todos">Todos os estados</SelectItem>
                  {BRAZILIAN_STATES.map((uf) => (
                    <SelectItem key={uf} value={uf}>
                      {uf}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="visits-start-date" className="text-xs text-muted-foreground">
                {experienceTab === 'periodo' ? 'Período de' : 'Data de início'}
              </Label>
              <DatePicker
                id="visits-start-date"
                value={startDateFilter}
                max={endDateFilter || undefined}
                onChange={setStartDateFilter}
                aria-label="Data de início"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="visits-end-date" className="text-xs text-muted-foreground">
                {experienceTab === 'periodo' ? 'Período até' : 'Data final'}
              </Label>
              <DatePicker
                id="visits-end-date"
                value={endDateFilter}
                min={startDateFilter || undefined}
                onChange={setEndDateFilter}
                aria-label="Data final"
              />
            </div>
            {experienceTab === 'periodo' ? (
              <div className="flex items-end">
                <Button
                  type="button"
                  variant="outline"
                  className="h-10 w-full"
                  onClick={() => applyPeriodRange(range.startIso, range.endIso)}
                >
                  Ciclo atual
                </Button>
              </div>
            ) : null}
          </div>
        </CardContent>
      </Card>

      {isValeDash && !loading ? (
        <div className="space-y-3">
          <div className="flex justify-end">
            <Button type="button" variant="ghost" size="sm" className="gap-2" onClick={toggleCharts}>
              <BarChart3 className="h-4 w-4" />
              {showCharts ? 'Ocultar gráficos' : 'Mostrar gráficos'}
            </Button>
          </div>
          {showCharts ? (
            <ExperienceChartsPanel
              visits={filtered}
              noun={chartNoun}
              startIso={startDateFilter && endDateFilter ? startDateFilter : undefined}
              endIso={startDateFilter && endDateFilter ? endDateFilter : undefined}
              onSelect={selectFromChart}
            />
          ) : null}
        </div>
      ) : null}

      {chartSelection ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-primary/30 bg-primary/5 px-4 py-2 text-sm">
          <span>
            Mostrando {listed.length} experiência{listed.length === 1 ? '' : 's'} selecionada
            {listed.length === 1 ? '' : 's'} no gráfico
          </span>
          <Button type="button" variant="ghost" size="sm" onClick={() => setChartSelection(null)}>
            Limpar seleção
          </Button>
        </div>
      ) : null}

      <Card
        id="experiences-list"
        className={cn(
          'scroll-mt-4',
          viewMode === 'status' ? 'border-0 bg-transparent shadow-none' : 'overflow-hidden',
        )}
      >
        <CardContent className="p-0">
          {loading ? (
            <div className="space-y-3 p-5">
              {Array.from({ length: 4 }).map((_, i) => (
                <Skeleton key={i} className="h-12 w-full rounded-lg" />
              ))}
            </div>
          ) : listed.length === 0 ? (
            <div className="p-5">
              <EmptyState
                icon={MapPin}
                title={
                  experienceTab === 'periodo'
                    ? 'Nenhuma experiência no período'
                    : 'Nenhuma experiência encontrada'
                }
                description={
                  experienceTab === 'periodo'
                    ? 'Ajuste as datas do período ou crie uma nova experiência.'
                    : 'Ajuste os filtros ou crie uma nova experiência.'
                }
                action={canWrite ? (
                  <Button onClick={openCreate}>
                    <Plus className="h-4 w-4" />
                    Nova experiência
                  </Button>
                ) : undefined}
              />
            </div>
          ) : viewMode === 'cards' ? (
            <div className="grid gap-3 p-4 sm:grid-cols-2 xl:grid-cols-3">
              {listed.map((visit) => (
                <Link
                  key={visit.id}
                  to={`/experiencias/${visit.id}`}
                  className="group flex min-h-52 flex-col rounded-xl border border-border/70 bg-card p-5 transition-all hover:-translate-y-0.5 hover:border-border hover:shadow-[0_4px_14px_rgba(15,47,42,0.06)]"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p
                        className="truncate font-semibold transition-opacity group-hover:opacity-90"
                        title={visit.title}
                      >
                        {visit.title}
                      </p>
                      {visit.pvNumber ? (
                        <button
                          type="button"
                          className="mt-1 cursor-copy font-mono text-xs text-muted-foreground underline-offset-2 hover:underline"
                          title="Copiar número da PV"
                          onClick={(event) => {
                            event.preventDefault()
                            event.stopPropagation()
                            void copyPvNumber(visit.pvNumber!)
                          }}
                        >
                          PV {visit.pvNumber}
                        </button>
                      ) : null}
                      <Badge variant="secondary" className="mt-2 font-normal">
                        {visitEventLabel(visit)}
                      </Badge>
                    </div>
                    <VisitStatusBadge status={visit.status} />
                  </div>
                  <div className="mt-5 space-y-2 text-sm text-muted-foreground">
                    <div className="flex items-center gap-2"><CalendarDays className="h-4 w-4 shrink-0 opacity-70" />{formatDate(visit.startDate)} — {formatDate(visit.endDate)}</div>
                    <div className="flex items-center gap-2"><MapPin className="h-4 w-4 shrink-0 opacity-70" />{[visit.city, visit.state].filter(Boolean).join(' · ') || 'Local não informado'}</div>
                  </div>
                  <div className="mt-auto pt-5">
                    <div className="mb-2 flex justify-between text-xs text-muted-foreground"><span>Progresso</span><span className="tabular-nums">{visit.progress}%</span></div>
                    <Progress value={visit.progress} />
                  </div>
                </Link>
              ))}
            </div>
          ) : viewMode === 'status' ? (
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
              {STATUS_COLUMNS.map((column) => {
                const columnVisits = listed.filter((visit) => visit.status === column.value)
                return (
                  <section key={column.value} className="rounded-xl border border-border/70 bg-muted/15 p-3">
                    <header className="mb-3 flex items-center justify-between px-1">
                      <h2 className="text-sm font-semibold">{column.label}</h2>
                      <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-muted px-1.5 text-[11px] font-medium tabular-nums text-muted-foreground">{columnVisits.length}</span>
                    </header>
                    <div className="space-y-2.5">
                      {columnVisits.length === 0 ? (
                        <div className="rounded-lg border border-dashed border-border/70 p-5 text-center text-xs text-muted-foreground">Nenhuma experiência</div>
                      ) : columnVisits.map((visit) => (
                        <Link key={visit.id} to={`/experiencias/${visit.id}`} className="block rounded-lg border border-border/70 bg-card p-3 transition-all hover:border-border hover:shadow-[0_2px_8px_rgba(15,47,42,0.05)]">
                          <p className="truncate text-sm font-medium" title={visit.title}>
                            {visit.title}
                          </p>
                          {visit.pvNumber ? (
                            <button
                              type="button"
                              className="mt-1 cursor-copy font-mono text-[11px] text-muted-foreground underline-offset-2 hover:underline"
                              title="Copiar número da PV"
                              onClick={(event) => {
                                event.preventDefault()
                                event.stopPropagation()
                                void copyPvNumber(visit.pvNumber!)
                              }}
                            >
                              PV {visit.pvNumber}
                            </button>
                          ) : null}
                          <Badge variant="secondary" className="mt-2 font-normal text-[11px]">
                            {visitEventLabel(visit)}
                          </Badge>
                          <div className="mt-3 flex items-center gap-1.5 text-xs text-muted-foreground"><CalendarDays className="h-3.5 w-3.5 opacity-70" />{formatDate(visit.startDate)}</div>
                          <div className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground"><MapPin className="h-3.5 w-3.5 opacity-70" />{[visit.city, visit.state].filter(Boolean).join(' · ') || '—'}</div>
                          <div className="mt-3 flex items-center gap-2"><Progress value={visit.progress} className="flex-1" /><span className="text-[11px] tabular-nums text-muted-foreground">{visit.progress}%</span></div>
                        </Link>
                      ))}
                    </div>
                  </section>
                )
              })}
            </div>
          ) : (
            <>
            <div className="space-y-2.5 p-4 md:hidden">
              {listed.map((visit) => (
                <Link
                  key={visit.id}
                  to={`/experiencias/${visit.id}`}
                  className="block rounded-xl border border-border/70 bg-muted/10 p-4 transition-all hover:bg-muted/35 hover:shadow-[0_1px_2px_rgba(15,47,42,0.04)]"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium" title={visit.title}>
                        {visit.title}
                      </p>
                      <p className="mt-1 text-sm text-muted-foreground">
                        {formatDate(visit.startDate)} — {formatDate(visit.endDate)}
                      </p>
                      <p className="mt-1 text-sm text-muted-foreground">
                        {[visit.state, visit.city].filter(Boolean).join(' · ') || '—'}
                      </p>
                      {visit.pvNumber ? (
                        <button
                          type="button"
                          className="mt-1 cursor-copy font-mono text-xs text-muted-foreground underline-offset-2 hover:underline"
                          title="Copiar número da PV"
                          onClick={(event) => {
                            event.preventDefault()
                            void copyPvNumber(visit.pvNumber!)
                          }}
                        >
                          PV: {visit.pvNumber}
                        </button>
                      ) : null}
                      <Badge variant="secondary" className="mt-2 font-normal">
                        {visitEventLabel(visit)}
                      </Badge>
                    </div>
                    <VisitStatusBadge status={visit.status} />
                  </div>
                  <div className="mt-3 flex items-center gap-2">
                    <Progress value={visit.progress} className="flex-1" />
                    <span className="text-xs tabular-nums text-muted-foreground">{visit.progress}%</span>
                  </div>
                </Link>
              ))}
            </div>
            <div className="hidden overflow-x-auto md:block">
              <table className="min-w-full text-sm">
                <thead className="border-b border-border/70 bg-muted/25 text-left text-xs tracking-wide text-muted-foreground uppercase">
                  <tr>
                    <th className="px-4 py-3 font-medium">Título</th>
                    <th className="px-4 py-3 font-medium">Tipo de experiência</th>
                    <th className="px-4 py-3 font-medium">Número da PV</th>
                    <th className="px-4 py-3 font-medium">Data início</th>
                    <th className="px-4 py-3 font-medium">Data fim</th>
                    <th className="px-4 py-3 font-medium">Estado</th>
                    <th className="px-4 py-3 font-medium">Cidade</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    <th className="px-4 py-3 font-medium">Progresso</th>
                  </tr>
                </thead>
                <tbody>
                  {listed.map((visit) => (
                    <tr
                      key={visit.id}
                      className="border-b border-border/50 last:border-0 transition-colors hover:bg-muted/20"
                    >
                      <td className="max-w-[220px] px-4 py-3.5 font-medium">
                        <Link
                          to={`/experiencias/${visit.id}`}
                          className="block truncate underline-offset-4 hover:underline"
                          title={visit.title}
                        >
                          {visit.title}
                        </Link>
                      </td>
                      <td className="px-4 py-3.5">
                        <Badge variant="secondary" className="font-normal">
                          {visitEventLabel(visit)}
                        </Badge>
                      </td>
                      <td className="max-w-[140px] truncate px-4 py-3.5 font-mono text-xs text-muted-foreground">
                        {visit.pvNumber ? (
                          <button
                            type="button"
                            className="cursor-copy truncate underline-offset-2 hover:underline"
                            title="Copiar número da PV"
                            onClick={() => void copyPvNumber(visit.pvNumber!)}
                          >
                            {visit.pvNumber}
                          </button>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className="px-4 py-3.5 tabular-nums">{formatDate(visit.startDate)}</td>
                      <td className="px-4 py-3.5 tabular-nums">{formatDate(visit.endDate)}</td>
                      <td className="px-4 py-3.5 text-muted-foreground">{visit.state || '—'}</td>
                      <td className="px-4 py-3.5 text-muted-foreground">{visit.city || '—'}</td>
                      <td className="px-4 py-3.5">
                        <VisitStatusBadge status={visit.status} />
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="flex w-28 items-center gap-2">
                          <Progress value={visit.progress} className="flex-1" />
                          <span className="text-[11px] tabular-nums text-muted-foreground">{visit.progress}%</span>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
