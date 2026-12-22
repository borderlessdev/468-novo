import { useCallback, useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { jsPDF } from 'jspdf'
import { toast } from 'sonner'
import {
  BarChart3,
  CalendarDays,
  DollarSign,
  FileText,
  MapPin,
  Users,
} from 'lucide-react'
import { PageHeader } from '@/components/shared/PageHeader'
import { CyclePeriodFields } from '@/components/shared/CyclePeriodFields'
import { ValeBarChart } from '@/components/vale/ValeBarChart'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { useAuth } from '@/contexts/AuthContext'
import { useOrg } from '@/contexts/OrgContext'
import { useCyclePeriod } from '@/hooks/useCyclePeriod'
import {
  visitEventKindLabel,
  visitEventLabel,
  visitEventScopeLabel,
  visitOverlapsPeriod,
  visitVipSubtypeLabel,
} from '@/lib/visitEvent'
import { cn, downloadCsv, formatCurrency, formatDate } from '@/lib/utils'
import {
  exportRecordsPdf,
  exportTable,
  getExportFormatLabel,
  type TableExportFormat,
} from '@/lib/export'
import { usesValeDashboard } from '@/lib/orgDashboard'
import {
  VALE_EXPORT_HEADERS,
  operationalVisitsInCycle,
  valeDetailLines,
  valeExportColumns,
  visitsByState,
  visitsByVp,
  type DistributionRow,
} from '@/lib/visitReports'
import { listVisits } from '@/services/visits'
import { listVisitors } from '@/services/visitors'
import { listFinanceItemsByOwner } from '@/services/finance'
import { BudgetComparisonReport } from '@/features/budgets/BudgetComparisonReport'
import { ExportMenu } from '@/features/reports/ExportMenu'
import { PvHistoryImportCard } from '@/features/reports/PvHistoryImportCard'
import {
  listVisitIdsForVisitor,
  listVisitVisitors,
} from '@/services/visitVisitors'
import type { FinanceItem, Visit, VisitEventKind, Visitor } from '@/types'

type ReportsTab = 'operacional' | 'visitantes' | 'financeiro'

const TAB_OPTIONS: { value: ReportsTab; label: string }[] = [
  { value: 'operacional', label: 'Operacional' },
  { value: 'visitantes', label: 'Visitantes' },
  { value: 'financeiro', label: 'Financeiro' },
]

const CHART_COLORS = [
  '#0F2F2A',
  '#3D9B87',
  '#1A5C52',
  '#6BB8A8',
  '#0B2623',
  '#247A6C',
  '#4A8F82',
  '#8FCFC3',
]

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

function parseTab(value: string | null): ReportsTab {
  if (value === 'visitantes' || value === 'financeiro' || value === 'operacional') {
    return value
  }
  return 'operacional'
}

export function ReportsPage() {
  const { user, isPlatformAdmin, role, canWrite } = useAuth()
  const { activeOrgId, activeOrg } = useOrg()
  const [searchParams, setSearchParams] = useSearchParams()
  const isValeOrg = usesValeDashboard(activeOrg)
  const valeHeaders: string[] = isValeOrg ? [...VALE_EXPORT_HEADERS] : []
  const valeColumns = (visit: Visit): string[] => (isValeOrg ? valeExportColumns(visit) : [])
  const {
    cycleLabel,
    isDefaultCycle,
    range,
    cycleStart,
    cycleEnd,
    setCycleStart,
    setCycleEnd,
    resetCycle,
  } = useCyclePeriod({ notify: true })
  const [visits, setVisits] = useState<Visit[]>([])
  const [visitors, setVisitors] = useState<Visitor[]>([])
  const [financeItems, setFinanceItems] = useState<FinanceItem[]>([])
  const [loading, setLoading] = useState(true)
  const [nfStart, setNfStart] = useState('')
  const [nfEnd, setNfEnd] = useState('')
  const [nfStatus, setNfStatus] = useState('todos')
  const [visitorFilterId, setVisitorFilterId] = useState('todos')
  const [visitorSearch, setVisitorSearch] = useState('')
  const [visitorHistory, setVisitorHistory] = useState<Visit[]>([])
  const [loadingHistory, setLoadingHistory] = useState(false)
  const [visitCountByVisitorId, setVisitCountByVisitorId] = useState<Record<string, number>>(
    {},
  )
  const [loadingRecurring, setLoadingRecurring] = useState(false)

  const activeTab = parseTab(searchParams.get('tab'))

  const setActiveTab = (tab: ReportsTab) => {
    const next = new URLSearchParams(searchParams)
    if (tab === 'operacional') next.delete('tab')
    else next.set('tab', tab)
    setSearchParams(next, { replace: true })
  }

  const load = useCallback(async () => {
    if (!user || !activeOrgId) return
    setLoading(true)
    try {
      const visitsData = await listVisits(activeOrgId, user.uid, isPlatformAdmin, role)
      const [visitorsData, financeData] = await Promise.all([
        listVisitors(activeOrgId),
        listFinanceItemsByOwner(activeOrgId, user.uid, isPlatformAdmin, role, visitsData),
      ])
      setVisits(visitsData)
      setVisitors(visitorsData)
      setFinanceItems(financeData)
    } catch (error) {
      console.error(error)
      toast.error('Erro ao carregar dados dos relatórios')
    } finally {
      setLoading(false)
    }
  }, [user, activeOrgId, isPlatformAdmin, role])

  useEffect(() => {
    void load()
  }, [load])

  useEffect(() => {
    if (!user || visits.length === 0) {
      setVisitCountByVisitorId({})
      return
    }
    let cancelled = false
    setLoadingRecurring(true)
    void (async () => {
      try {
        const counts = new Map<string, number>()
        await Promise.all(
          visits.map(async (visit) => {
            const links = await listVisitVisitors(visit.id, user.uid, isPlatformAdmin)
            for (const link of links) {
              counts.set(link.visitorId, (counts.get(link.visitorId) ?? 0) + 1)
            }
          }),
        )
        if (cancelled) return
        const next: Record<string, number> = {}
        counts.forEach((value, key) => {
          next[key] = value
        })
        setVisitCountByVisitorId(next)
      } catch (error) {
        console.error(error)
        if (!cancelled) setVisitCountByVisitorId({})
      } finally {
        if (!cancelled) setLoadingRecurring(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [user, visits, isPlatformAdmin])

  const visitorsInCycle = useMemo(() => {
    return visitors.filter((visitor) => {
      const created = visitorCreatedIso(visitor)
      if (!created) return true
      return created >= range.startIso && created <= range.endIso
    })
  }, [visitors, range.endIso, range.startIso])

  const filteredVisitorOptions = useMemo(() => {
    const q = visitorSearch.trim().toLowerCase()
    const base = visitorsInCycle.length > 0 ? visitorsInCycle : visitors
    if (!q) return base.slice(0, 80)
    return base
      .filter(
        (v) =>
          v.name.toLowerCase().includes(q) ||
          (v.document ?? '').toLowerCase().includes(q) ||
          (v.company ?? '').toLowerCase().includes(q),
      )
      .slice(0, 80)
  }, [visitors, visitorsInCycle, visitorSearch])

  useEffect(() => {
    if (!user || !activeOrgId || visitorFilterId === 'todos') {
      setVisitorHistory([])
      return
    }
    let cancelled = false
    setLoadingHistory(true)
    void (async () => {
      try {
        const visitIds = await listVisitIdsForVisitor(
          visitorFilterId,
          activeOrgId,
          user.uid,
          isPlatformAdmin,
          role,
        )
        if (cancelled) return
        const matched = visits
          .filter((v) => visitIds.includes(v.id))
          .filter((v) => v.startDate >= range.startIso && v.startDate <= range.endIso)
          .sort((a, b) => b.startDate.localeCompare(a.startDate))
        setVisitorHistory(matched)
      } catch (error) {
        console.error(error)
        if (!cancelled) {
          setVisitorHistory([])
          toast.error('Erro ao carregar histórico do visitante')
        }
      } finally {
        if (!cancelled) setLoadingHistory(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [
    visitorFilterId,
    user,
    activeOrgId,
    isPlatformAdmin,
    role,
    visits,
    range.startIso,
    range.endIso,
  ])

  const cycleOperationalVisits = useMemo(
    () => operationalVisitsInCycle(visits, range.startIso, range.endIso),
    [visits, range.startIso, range.endIso],
  )

  const cycleVisitIdSet = useMemo(() => {
    const ids = new Set<string>()
    for (const visit of visits) {
      if (visitOverlapsPeriod(visit, range.startIso, range.endIso)) ids.add(visit.id)
    }
    return ids
  }, [visits, range.startIso, range.endIso])

  const visitsInCycleByStart = useMemo(
    () =>
      visits.filter(
        (visit) => visit.startDate >= range.startIso && visit.startDate <= range.endIso,
      ),
    [visits, range.startIso, range.endIso],
  )

  const cycleSpend = useMemo(
    () =>
      financeItems
        .filter((item) => cycleVisitIdSet.has(item.visitId))
        .reduce((sum, item) => sum + (item.serviceValue ?? 0), 0),
    [financeItems, cycleVisitIdSet],
  )

  const pendingNfCount = useMemo(
    () =>
      financeItems.filter(
        (item) => Boolean(item.nfDueDate) && item.nfPaid !== true && !item.nfReceived,
      ).length,
    [financeItems],
  )

  const nfFilteredItems = useMemo(
    () =>
      financeItems.filter((item) => {
        if (!item.nfDueDate) return false
        if (nfStart && item.nfDueDate < nfStart) return false
        if (nfEnd && item.nfDueDate > nfEnd) return false
        if (nfStatus === 'paga' && item.nfPaid !== true) return false
        if (nfStatus === 'recebida' && (!item.nfReceived || item.nfPaid === true)) return false
        if (nfStatus === 'pendente' && (item.nfReceived || item.nfPaid === true)) return false
        return true
      }),
    [financeItems, nfStart, nfEnd, nfStatus],
  )

  const countKindVisits = (kind: VisitEventKind, onlyCommercial = false) =>
    visitsInCycleByStart.filter(
      (visit) =>
        visit.eventKind === kind && (!onlyCommercial || visit.vipSubtype === 'comercial'),
    ).length

  const stateDistribution = useMemo(
    () => visitsByState(cycleOperationalVisits),
    [cycleOperationalVisits],
  )

  const vpDistribution = useMemo(
    () => (isValeOrg ? visitsByVp(cycleOperationalVisits) : []),
    [isValeOrg, cycleOperationalVisits],
  )

  const stateChartRows = useMemo(
    () =>
      stateDistribution
        .filter((row) => row.total > 0)
        .slice(0, 10)
        .map((row, index) => ({
          key: row.label,
          label: row.label.length > 14 ? `${row.label.slice(0, 12)}…` : row.label,
          tooltipLabel: row.label,
          value: row.total,
          color: CHART_COLORS[index % CHART_COLORS.length],
        })),
    [stateDistribution],
  )

  const vpChartRows = useMemo(
    () =>
      vpDistribution
        .filter((row) => row.total > 0)
        .slice(0, 10)
        .map((row, index) => ({
          key: row.label,
          label: row.label.length > 18 ? `${row.label.slice(0, 16)}…` : row.label,
          tooltipLabel: row.label,
          value: row.total,
          color: CHART_COLORS[index % CHART_COLORS.length],
        })),
    [vpDistribution],
  )

  const spendByStateCount = useMemo(() => {
    const byState = new Map<string, number>()
    financeItems.forEach((item) => {
      const visit = visits.find((v) => v.id === item.visitId)
      const state = visit?.state || 'N/A'
      byState.set(state, (byState.get(state) ?? 0) + (item.serviceValue ?? 0))
    })
    return byState.size
  }, [financeItems, visits])

  const spendByCategoryCount = useMemo(() => {
    const byService = new Set(financeItems.map((item) => item.serviceName))
    return byService.size
  }, [financeItems])

  const recurringVisitors = useMemo(
    () =>
      visitors
        .map((visitor) => ({
          visitor,
          count: visitCountByVisitorId[visitor.id] ?? 0,
        }))
        .filter((item) => item.count > 1)
        .sort((a, b) => b.count - a.count || a.visitor.name.localeCompare(b.visitor.name)),
    [visitors, visitCountByVisitorId],
  )

  const getVisitorReportRows = () => {
    if (visitorFilterId !== 'todos' && visitorHistory.length > 0) {
      return {
        headers: [
          'Visitante',
          'Documento',
          'Visita',
          'Tipo',
          'Início',
          'Fim',
          'Cidade',
          'Status',
        ],
        rows: visitorHistory.map((visit) => {
          const visitor = visitors.find((v) => v.id === visitorFilterId)
          return [
            visitor?.name ?? '',
            visitor?.document || visitor?.cpf || visitor?.passport || '',
            visit.title,
            visitEventLabel(visit),
            formatDate(visit.startDate),
            formatDate(visit.endDate),
            visit.city ?? '',
            visit.status,
          ]
        }),
        title: `Histórico de visitas — ${
          visitors.find((v) => v.id === visitorFilterId)?.name ?? 'visitante'
        } (${cycleLabel})`,
      }
    }

    const selected =
      visitorFilterId === 'todos'
        ? visitorsInCycle
        : visitors.filter((v) => v.id === visitorFilterId)

    return {
      headers: [
        'Nome',
        'Documento',
        'Empresa',
        'E-mail',
        'Telefone',
        ...(isValeOrg ? ['Centro de custos'] : []),
        'Visitas no ciclo',
        'Cadastrado em',
      ],
      rows: selected.map((visitor) => [
        visitor.name,
        visitor.document || visitor.cpf || visitor.passport || '',
        visitor.company ?? '',
        visitor.email ?? '',
        visitor.phone ?? visitor.whatsapp ?? '',
        ...(isValeOrg ? [visitor.costCenter ?? ''] : []),
        visitorFilterId === 'todos' ? '—' : String(visitorHistory.length),
        visitorCreatedIso(visitor) ? formatDate(visitorCreatedIso(visitor)!) : '—',
      ]),
      title: `Visitantes cadastrados (${cycleLabel})`,
    }
  }

  const exportVisitorReport = async (format: TableExportFormat) => {
    const { headers, rows, title } = getVisitorReportRows()
    await exportTable(format, {
      filenameBase: 'relatorio-visitantes',
      title,
      headers,
      rows,
    })
    toast.success(`${getExportFormatLabel(format)} exportado`)
  }

  const getNfReportRows = () => {
    const headers = ['Serviço', 'Valor', 'Empresa', 'Status NF', 'Vencimento', 'Visita']
    const rows = nfFilteredItems.map((item) => [
      item.serviceName,
      String(item.serviceValue ?? 0),
      item.winningCompany ?? '',
      item.nfPaid ? 'Paga' : item.nfReceived ? 'Recebida' : 'Pendente',
      formatDate(item.nfDueDate!),
      visits.find((v) => v.id === item.visitId)?.title ?? item.visitId,
    ])
    return { headers, rows }
  }

  const exportNfReport = async (format: TableExportFormat) => {
    const { headers, rows } = getNfReportRows()
    await exportTable(format, {
      filenameBase: 'relatorio-vencimento-nfs',
      title: 'Relatório de vencimento das NFs',
      headers,
      rows,
    })
    toast.success(`${getExportFormatLabel(format)} exportado`)
  }

  const exportMonthVisits = (asPdf = false) => {
    const rows = visitsInCycleByStart
    if (rows.length === 0) {
      toast.message('Nenhuma visita neste ciclo para exportar')
      return
    }
    if (asPdf && isValeOrg) {
      exportRecordsPdf({
        filenameBase: 'visitas-do-ciclo',
        title: `Visitas do ciclo (${cycleLabel})`,
        subtitle: `${rows.length} visita(s)`,
        blocks: rows.map((visit) => ({
          heading: visit.title,
          lines: [
            `${visitEventLabel(visit)} · ${formatDate(visit.startDate)} a ${formatDate(visit.endDate)} · ${[visit.city, visit.state].filter(Boolean).join('/') || '—'} · ${visit.status}`,
            ...valeDetailLines(visit),
          ],
        })),
      })
    } else if (asPdf) {
      const doc = new jsPDF()
      doc.setFontSize(14)
      doc.text(`Visitas do ciclo (${cycleLabel})`, 14, 20)
      rows.forEach((visit, index) => {
        doc.setFontSize(10)
        doc.text(
          `${visit.title} | ${visitEventLabel(visit)} | ${formatDate(visit.startDate)} | ${visit.city ?? '—'} | ${visit.status}`,
          14,
          32 + index * 8,
        )
      })
      doc.save('visitas-do-ciclo.pdf')
    } else {
      downloadCsv('visitas-do-ciclo.csv', [
        [
          'Título',
          'Tipo de experiência',
          'Início',
          'Fim',
          'Local',
          'Estado',
          'Status',
          ...valeHeaders,
        ],
        ...rows.map((v) => [
          v.title,
          visitEventLabel(v),
          formatDate(v.startDate),
          formatDate(v.endDate),
          v.city ?? '',
          v.state ?? '',
          v.status,
          ...valeColumns(v),
        ]),
      ])
    }
    toast.success(asPdf ? 'PDF exportado' : 'CSV exportado')
  }

  const exportKindVisits = (
    kind: VisitEventKind,
    asPdf = false,
    options?: { onlyCommercial?: boolean },
  ) => {
    const onlyCommercial = options?.onlyCommercial === true
    const rows = visitsInCycleByStart.filter(
      (v) =>
        v.eventKind === kind && (!onlyCommercial || v.vipSubtype === 'comercial'),
    )
    if (rows.length === 0) {
      toast.message('Nada para exportar neste filtro')
      return
    }
    const kindLabel = onlyCommercial
      ? 'Visitas VIP comerciais'
      : visitEventKindLabel(kind)
    const title = `${kindLabel} (${cycleLabel})`
    const filenameBase = onlyCommercial
      ? 'visitas-vip-comerciais'
      : kind === 'visita_vip'
        ? 'visitas-vip'
        : kind === 'comunidade_prioritaria'
          ? 'comunidade-prioritaria'
          : kind === 'visita_comunidade'
            ? 'visita-comunidade'
            : 'eventos'
    const extraHeader =
      kind === 'visita_vip' ? 'Subtipo VIP' : kind === 'evento' ? 'Escopo' : 'Tipo'
    const extraValue = (v: (typeof rows)[number]) =>
      kind === 'visita_vip'
        ? visitVipSubtypeLabel(v.vipSubtype)
        : kind === 'evento'
          ? visitEventScopeLabel(v.eventScope)
          : visitEventKindLabel(v.eventKind)

    if (asPdf && isValeOrg) {
      exportRecordsPdf({
        filenameBase,
        title,
        subtitle: `${rows.length} experiência(s)`,
        blocks: rows.map((visit) => ({
          heading: visit.title,
          lines: [
            `${extraHeader}: ${extraValue(visit)} · ${formatDate(visit.startDate)} a ${formatDate(visit.endDate)} · ${[visit.city, visit.state].filter(Boolean).join('/') || '—'} · ${visit.status}`,
            ...valeDetailLines(visit),
          ],
        })),
      })
    } else if (asPdf) {
      const doc = new jsPDF()
      doc.setFontSize(14)
      doc.text(title, 14, 20)
      rows.forEach((visit, index) => {
        doc.setFontSize(10)
        doc.text(
          `${visit.title} | ${extraValue(visit)} | ${formatDate(visit.startDate)} | ${visit.city ?? '—'} | ${visit.status}`,
          14,
          32 + index * 8,
        )
      })
      doc.save(`${filenameBase}.pdf`)
    } else {
      downloadCsv(`${filenameBase}.csv`, [
        ['Título', extraHeader, 'Início', 'Fim', 'Local', 'Estado', 'Status', ...valeHeaders],
        ...rows.map((v) => [
          v.title,
          extraValue(v),
          formatDate(v.startDate),
          formatDate(v.endDate),
          v.city ?? '',
          v.state ?? '',
          v.status,
          ...valeColumns(v),
        ]),
      ])
    }
    toast.success(
      asPdf
        ? `PDF exportado (${rows.length} experiência${rows.length === 1 ? '' : 's'})`
        : `CSV exportado (${rows.length} experiência${rows.length === 1 ? '' : 's'})`,
    )
  }

  const exportDistribution = (
    options: {
      title: string
      filenameBase: string
      firstHeader: string
      rows: DistributionRow[]
    },
    asPdf: boolean,
  ) => {
    const { title, filenameBase, firstHeader, rows } = options
    const total = rows.reduce((sum, row) => sum + row.total, 0)
    if (asPdf) {
      const doc = new jsPDF()
      doc.setFontSize(14)
      doc.text(`${title} (${cycleLabel})`, 14, 20)
      doc.setFontSize(10)
      doc.text(`Total: ${total} visita(s)`, 14, 28)
      rows.forEach((row, index) => {
        doc.text(
          `${row.label}: ${row.total} (realizadas ${row.realized} · a realizar ${row.pending})`,
          14,
          38 + index * 8,
        )
      })
      doc.save(`${filenameBase}.pdf`)
    } else {
      downloadCsv(`${filenameBase}.csv`, [
        [firstHeader, 'Visitas', 'Realizadas', 'A realizar'],
        ...rows.map((row) => [
          row.label,
          String(row.total),
          String(row.realized),
          String(row.pending),
        ]),
        [
          'Total',
          String(total),
          String(rows.reduce((s, r) => s + r.realized, 0)),
          String(rows.reduce((s, r) => s + r.pending, 0)),
        ],
      ])
    }
    toast.success(asPdf ? 'PDF exportado' : 'CSV exportado')
  }

  const exportVisitorsPerVisit = async (asPdf = false) => {
    if (!user) return
    try {
      const nameById = new Map(visitors.map((visitor) => [visitor.id, visitor.name]))
      const rows = await Promise.all(
        cycleOperationalVisits.map(async (visit) => {
          const links = await listVisitVisitors(visit.id, user.uid, isPlatformAdmin)
          const ids = [...new Set(links.map((link) => link.visitorId))]
          return {
            visit,
            count: ids.length,
            names: ids.map((id) => nameById.get(id) ?? 'Visitante removido'),
          }
        }),
      )
      rows.sort((a, b) => a.visit.startDate.localeCompare(b.visit.startDate))
      const totalVisitors = rows.reduce((sum, row) => sum + row.count, 0)

      if (asPdf) {
        exportRecordsPdf({
          filenameBase: 'visitantes-por-visita',
          title: `Visitantes por visita (${cycleLabel})`,
          subtitle: `${rows.length} visita(s) · ${totalVisitors} vínculo(s) de visitante`,
          blocks: rows.map((row) => ({
            heading: `${row.visit.title} — ${row.count} visitante(s)`,
            lines: [
              `${formatDate(row.visit.startDate)} a ${formatDate(row.visit.endDate)} · ${row.visit.state ?? '—'} · ${row.visit.status}`,
              ...valeDetailLines(row.visit),
              ...(row.names.length > 0 ? [`Visitantes: ${row.names.join('; ')}`] : []),
            ],
          })),
        })
      } else {
        downloadCsv('visitantes-por-visita.csv', [
          [
            'Visita',
            'Tipo de experiência',
            'Início',
            'Fim',
            'Estado',
            'Status',
            ...valeHeaders,
            'Qtd. visitantes',
            'Visitantes',
          ],
          ...rows.map((row) => [
            row.visit.title,
            visitEventLabel(row.visit),
            formatDate(row.visit.startDate),
            formatDate(row.visit.endDate),
            row.visit.state ?? '',
            row.visit.status,
            ...valeColumns(row.visit),
            String(row.count),
            row.names.join('; '),
          ]),
        ])
      }
      toast.success(asPdf ? 'PDF exportado' : 'CSV exportado')
    } catch (error) {
      console.error(error)
      toast.error('Não foi possível gerar o relatório de visitantes por visita')
    }
  }

  const exportRecurringVisitors = async (asPdf = false) => {
    const recurring = recurringVisitors
    if (recurring.length === 0) {
      toast.message('Nenhum visitante recorrente', {
        description:
          'Só entram quem está vinculado a mais de uma visita. O KPI “Visitantes no ciclo” conta cadastros, não recorrência.',
      })
      return
    }

    if (asPdf) {
      exportRecordsPdf({
        filenameBase: 'visitantes-recorrentes',
        title: 'Visitantes recorrentes',
        subtitle: `${recurring.length} visitante(s) com mais de uma visita vinculada`,
        blocks: recurring.map((item) => ({
          heading: `${item.visitor.name} — ${item.count} visitas`,
          lines: [
            `Documento: ${item.visitor.document || item.visitor.cpf || item.visitor.passport || '—'}`,
            `Empresa: ${item.visitor.company || '—'}`,
            `E-mail: ${item.visitor.email || '—'}`,
            `Telefone: ${item.visitor.phone || item.visitor.whatsapp || '—'}`,
          ],
        })),
      })
    } else {
      downloadCsv('visitantes-recorrentes.csv', [
        ['Nome', 'Documento', 'Empresa', 'E-mail', 'Telefone', 'Visitas'],
        ...recurring.map((item) => [
          item.visitor.name,
          item.visitor.document || item.visitor.cpf || item.visitor.passport || '',
          item.visitor.company ?? '',
          item.visitor.email ?? '',
          item.visitor.phone || item.visitor.whatsapp || '',
          String(item.count),
        ]),
      ])
    }
    toast.success(asPdf ? 'PDF exportado' : 'CSV exportado')
  }

  const exportSpendByState = (asPdf = false) => {
    const byState = new Map<string, number>()
    financeItems.forEach((item) => {
      const visit = visits.find((v) => v.id === item.visitId)
      const state = visit?.state || 'N/A'
      byState.set(state, (byState.get(state) ?? 0) + (item.serviceValue ?? 0))
    })
    const rows = [...byState.entries()]

    if (asPdf) {
      const doc = new jsPDF()
      doc.setFontSize(14)
      doc.text('Gastos por estado', 14, 20)
      rows.forEach(([state, value], index) => {
        doc.setFontSize(10)
        doc.text(`${state}: ${formatCurrency(value)}`, 14, 32 + index * 8)
      })
      doc.save('gastos-por-estado.pdf')
    } else {
      downloadCsv('gastos-por-estado.csv', [
        ['Estado', 'Total'],
        ...rows.map(([state, value]) => [state, String(value)]),
      ])
    }
    toast.success(asPdf ? 'PDF exportado' : 'CSV exportado')
  }

  const exportSpendByCategory = (asPdf = false) => {
    const byService = new Map<string, number>()
    financeItems.forEach((item) => {
      byService.set(
        item.serviceName,
        (byService.get(item.serviceName) ?? 0) + (item.serviceValue ?? 0),
      )
    })
    const rows = [...byService.entries()]

    if (asPdf) {
      const doc = new jsPDF()
      doc.setFontSize(14)
      doc.text('Gastos por categoria', 14, 20)
      rows.forEach(([name, value], index) => {
        doc.setFontSize(10)
        doc.text(`${name}: ${formatCurrency(value)}`, 14, 32 + index * 8)
      })
      doc.save('gastos-por-categoria.pdf')
    } else {
      downloadCsv('gastos-por-categoria.csv', [
        ['Categoria', 'Total'],
        ...rows.map(([name, value]) => [name, String(value)]),
      ])
    }
    toast.success(asPdf ? 'PDF exportado' : 'CSV exportado')
  }

  const handleBinaryExport = (
    format: TableExportFormat,
    run: (asPdf: boolean) => void | Promise<void>,
  ) => {
    if (format === 'pdf') {
      void run(true)
      return
    }
    if (format === 'csv') {
      void run(false)
      return
    }
    toast.message('Este relatório exporta em CSV ou PDF neste momento.')
  }

  return (
    <div className="animate-fade-in space-y-6">
      <PageHeader
        title="Relatórios"
        description={`Hub de exportações e indicadores · ciclo ${cycleLabel}`}
      />

      <CyclePeriodFields
        cycleStart={cycleStart}
        cycleEnd={cycleEnd}
        isDefaultCycle={isDefaultCycle}
        onStartChange={setCycleStart}
        onEndChange={setCycleEnd}
        onReset={resetCycle}
        idPrefix="reports-cycle"
      />

      {loading ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, index) => (
            <Skeleton key={index} className="h-24 w-full rounded-xl" />
          ))}
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <KpiCard
            icon={CalendarDays}
            label="Visitas no ciclo"
            value={String(cycleOperationalVisits.length)}
            hint="Sem canceladas"
          />
          <KpiCard
            icon={Users}
            label="Visitantes no ciclo"
            value={String(visitorsInCycle.length)}
            hint="Cadastros no período"
          />
          <KpiCard
            icon={DollarSign}
            label="Gasto no ciclo"
            value={formatCurrency(cycleSpend)}
            hint="Linhas financeiras vinculadas"
          />
          <KpiCard
            icon={FileText}
            label="NFs pendentes"
            value={String(pendingNfCount)}
            hint="Com vencimento e não recebidas"
          />
        </div>
      )}

      <div
        className="flex flex-wrap items-center gap-1 rounded-lg border bg-muted/30 p-1"
        aria-label="Seções de relatórios"
      >
        {TAB_OPTIONS.map(({ value, label }) => (
          <Button
            key={value}
            type="button"
            size="sm"
            variant={activeTab === value ? 'secondary' : 'ghost'}
            className="gap-2"
            onClick={() => setActiveTab(value)}
            aria-pressed={activeTab === value}
          >
            {label}
          </Button>
        ))}
      </div>

      {activeTab === 'operacional' ? (
        <div className="space-y-6">
          {stateChartRows.length > 0 || vpChartRows.length > 0 ? (
            <div className={cn('grid gap-4', isValeOrg ? 'lg:grid-cols-2' : 'lg:grid-cols-1')}>
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-base">Visitas por estado</CardTitle>
                  <CardDescription>
                    Distribuição operacional no ciclo {cycleLabel}
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  {stateChartRows.length === 0 ? (
                    <p className="py-8 text-center text-sm text-muted-foreground">
                      Nenhuma visita operacional neste ciclo.
                    </p>
                  ) : (
                    <ValeBarChart rows={stateChartRows} labelWidth={96} rowHeight={30} />
                  )}
                </CardContent>
              </Card>
              {isValeOrg ? (
                <Card>
                  <CardHeader className="pb-2">
                    <CardTitle className="text-base">Visitas por VP</CardTitle>
                    <CardDescription>Áreas solicitantes no ciclo</CardDescription>
                  </CardHeader>
                  <CardContent>
                    {vpChartRows.length === 0 ? (
                      <p className="py-8 text-center text-sm text-muted-foreground">
                        Sem dados de VP neste ciclo.
                      </p>
                    ) : (
                      <ValeBarChart rows={vpChartRows} labelWidth={110} rowHeight={30} />
                    )}
                  </CardContent>
                </Card>
              ) : null}
            </div>
          ) : null}

          {isValeOrg && canWrite && activeOrgId && user ? (
            <PvHistoryImportCard orgId={activeOrgId} userId={user.uid} />
          ) : null}

          <div className="grid gap-4 md:grid-cols-2">
            <ReportCard
              icon={BarChart3}
              title="Visitas do ciclo"
              description={`Todas as visitas com início em ${cycleLabel}.`}
              count={visitsInCycleByStart.length}
              countLabel="visita(s)"
              onExport={(format) => handleBinaryExport(format, exportMonthVisits)}
            />
            <ReportCard
              icon={Users}
              title="Visitas VIP"
              description={`Visitas VIP no ciclo ${cycleLabel}.`}
              count={countKindVisits('visita_vip')}
              countLabel="visita(s)"
              onExport={(format) =>
                handleBinaryExport(format, (asPdf) => exportKindVisits('visita_vip', asPdf))
              }
            />
            <ReportCard
              icon={BarChart3}
              title="Visitas VIP comerciais"
              description="Subtipo Comercial no ciclo."
              count={countKindVisits('visita_vip', true)}
              countLabel="visita(s)"
              onExport={(format) =>
                handleBinaryExport(format, (asPdf) =>
                  exportKindVisits('visita_vip', asPdf, { onlyCommercial: true }),
                )
              }
            />
            <ReportCard
              icon={Users}
              title="Comunidade prioritária"
              description={`Experiências no ciclo ${cycleLabel}.`}
              count={countKindVisits('comunidade_prioritaria')}
              countLabel="experiência(s)"
              onExport={(format) =>
                handleBinaryExport(format, (asPdf) =>
                  exportKindVisits('comunidade_prioritaria', asPdf),
                )
              }
            />
            <ReportCard
              icon={Users}
              title="Visita comunidade"
              description={`Experiências no ciclo ${cycleLabel}.`}
              count={countKindVisits('visita_comunidade')}
              countLabel="experiência(s)"
              onExport={(format) =>
                handleBinaryExport(format, (asPdf) =>
                  exportKindVisits('visita_comunidade', asPdf),
                )
              }
            />
            <ReportCard
              icon={CalendarDays}
              title="Eventos"
              description={`Eventos internos e externos no ciclo ${cycleLabel}.`}
              count={countKindVisits('evento')}
              countLabel="evento(s)"
              onExport={(format) =>
                handleBinaryExport(format, (asPdf) => exportKindVisits('evento', asPdf))
              }
            />
            <ReportCard
              icon={MapPin}
              title="Visitas por estado"
              description="Distribuição operacional (sem canceladas)."
              count={stateDistribution.filter((row) => row.total > 0).length}
              countLabel="estado(s)"
              onExport={(format) =>
                handleBinaryExport(format, (asPdf) =>
                  exportDistribution(
                    {
                      title: 'Visitas por estado',
                      filenameBase: 'visitas-por-estado',
                      firstHeader: 'Estado',
                      rows: stateDistribution,
                    },
                    asPdf,
                  ),
                )
              }
            />
            {isValeOrg ? (
              <ReportCard
                icon={BarChart3}
                title="Visitas por VP / demandante"
                description="Quantas visitas cada área solicitou."
                count={vpDistribution.filter((row) => row.total > 0).length}
                countLabel="área(s)"
                onExport={(format) =>
                  handleBinaryExport(format, (asPdf) =>
                    exportDistribution(
                      {
                        title: 'Visitas por VP / demandante',
                        filenameBase: 'visitas-por-vp',
                        firstHeader: 'VP / área solicitante',
                        rows: vpDistribution,
                      },
                      asPdf,
                    ),
                  )
                }
              />
            ) : null}
            {isValeOrg ? (
              <ReportCard
                icon={Users}
                title="Visitantes por visita"
                description="Quantidade e nomes por visita operacional."
                count={cycleOperationalVisits.length}
                countLabel="visita(s)"
                onExport={(format) =>
                  handleBinaryExport(format, (asPdf) => void exportVisitorsPerVisit(asPdf))
                }
              />
            ) : null}
            <ReportCard
              icon={Users}
              title="Visitantes recorrentes"
              description="Só quem tem mais de uma visita vinculada (não é o KPI de cadastros no ciclo)."
              count={recurringVisitors.length}
              countLabel="recorrente(s)"
              loading={loadingRecurring}
              onExport={(format) =>
                handleBinaryExport(format, (asPdf) => void exportRecurringVisitors(asPdf))
              }
            />
          </div>
        </div>
      ) : null}

      {activeTab === 'visitantes' ? (
        <Card>
          <CardHeader>
            <div className="flex items-start gap-3">
              <Users className="mt-0.5 h-5 w-5 text-primary" />
              <div>
                <CardTitle>Relatório de visitantes</CardTitle>
                <CardDescription>
                  Filtre por visitante no ciclo {cycleLabel}. Exporte em CSV, PDF, Excel ou
                  Word.
                </CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
              <div className="space-y-1 sm:w-48">
                <Label className="text-xs">Busca</Label>
                <Input
                  placeholder="Nome, documento…"
                  value={visitorSearch}
                  onChange={(e) => setVisitorSearch(e.target.value)}
                />
              </div>
              <div className="flex-1 space-y-1">
                <Label className="text-xs">Visitante</Label>
                <Select value={visitorFilterId} onValueChange={setVisitorFilterId}>
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder="Todos" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="todos">
                      Todos ({visitorsInCycle.length} no ciclo)
                    </SelectItem>
                    {filteredVisitorOptions.map((visitor) => (
                      <SelectItem key={visitor.id} value={visitor.id}>
                        {visitor.name}
                        {visitor.company ? ` · ${visitor.company}` : ''}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <ExportMenu
                disabled={
                  visitorFilterId === 'todos'
                    ? visitorsInCycle.length === 0
                    : !loadingHistory && visitorHistory.length === 0
                }
                onExport={(format) => void exportVisitorReport(format)}
              />
            </div>

            <div className="rounded-md border text-sm">
              <div className="border-b bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
                {visitorFilterId === 'todos'
                  ? `${visitorsInCycle.length} visitante(s) com cadastro no ciclo ${cycleLabel}`
                  : loadingHistory
                    ? 'Carregando histórico…'
                    : `${visitorHistory.length} visita(s) no ciclo para o visitante selecionado`}
              </div>
              {visitorFilterId !== 'todos' && !loadingHistory && visitorHistory.length === 0 ? (
                <p className="px-3 py-4 text-muted-foreground">
                  Nenhuma visita vinculada neste ciclo.
                </p>
              ) : null}
              {visitorFilterId !== 'todos' && visitorHistory.length > 0 ? (
                <ul className="max-h-56 divide-y overflow-auto">
                  {visitorHistory.map((visit) => (
                    <li
                      key={visit.id}
                      className="flex flex-wrap items-center justify-between gap-2 px-3 py-2"
                    >
                      <span className="font-medium">{visit.title}</span>
                      <span className="text-muted-foreground">
                        {formatDate(visit.startDate)} · {visitEventLabel(visit)} ·{' '}
                        {visit.status}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : null}
              {visitorFilterId === 'todos' && visitorsInCycle.length === 0 ? (
                <p className="px-3 py-4 text-muted-foreground">
                  Nenhum visitante cadastrado neste ciclo.
                </p>
              ) : null}
              {visitorFilterId === 'todos' && visitorsInCycle.length > 0 ? (
                <ul className="max-h-56 divide-y overflow-auto">
                  {visitorsInCycle.slice(0, 30).map((visitor) => (
                    <li
                      key={visitor.id}
                      className="flex flex-wrap items-center justify-between gap-2 px-3 py-2"
                    >
                      <span className="font-medium">{visitor.name}</span>
                      <span className="text-muted-foreground">
                        {visitor.company ?? '—'}
                        {visitorCreatedIso(visitor)
                          ? ` · ${formatDate(visitorCreatedIso(visitor)!)}`
                          : ''}
                      </span>
                    </li>
                  ))}
                  {visitorsInCycle.length > 30 ? (
                    <li className="px-3 py-2 text-xs text-muted-foreground">
                      +{visitorsInCycle.length - 30} outros — use Exportar para a lista
                      completa
                    </li>
                  ) : null}
                </ul>
              ) : null}
            </div>
          </CardContent>
        </Card>
      ) : null}

      {activeTab === 'financeiro' ? (
        <div className="space-y-6">
          {activeOrgId ? (
            <BudgetComparisonReport
              orgId={activeOrgId}
              visits={visits}
              financeItems={financeItems}
            />
          ) : null}

          <Card>
            <CardHeader>
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <FileText className="mt-0.5 h-5 w-5 text-primary" />
                  <div>
                    <CardTitle>Vencimento das NFs</CardTitle>
                    <CardDescription>
                      Filtre por período e status. {nfFilteredItems.length} nota(s) no
                      filtro atual.
                    </CardDescription>
                  </div>
                </div>
                <ExportMenu
                  disabled={nfFilteredItems.length === 0}
                  onExport={(format) => void exportNfReport(format)}
                />
              </div>
            </CardHeader>
            <CardContent className="flex flex-col gap-3 sm:flex-row sm:items-end">
              <div className="space-y-1">
                <Label className="text-xs">Data início</Label>
                <Input
                  type="date"
                  value={nfStart}
                  onChange={(e) => setNfStart(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Data fim</Label>
                <Input type="date" value={nfEnd} onChange={(e) => setNfEnd(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Status</Label>
                <Select value={nfStatus} onValueChange={setNfStatus}>
                  <SelectTrigger className="w-full sm:w-40">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="todos">Todos</SelectItem>
                    <SelectItem value="recebida">Recebida</SelectItem>
                    <SelectItem value="paga">Paga</SelectItem>
                    <SelectItem value="pendente">Pendente</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </CardContent>
          </Card>

          <div className="grid gap-4 md:grid-cols-2">
            <ReportCard
              icon={MapPin}
              title="Gastos por estado"
              description="Totais financeiros por UF da visita."
              count={spendByStateCount}
              countLabel="estado(s)"
              onExport={(format) => handleBinaryExport(format, exportSpendByState)}
            />
            <ReportCard
              icon={DollarSign}
              title="Gastos por categoria"
              description="Breakdown por nome de serviço."
              count={spendByCategoryCount}
              countLabel="categoria(s)"
              onExport={(format) => handleBinaryExport(format, exportSpendByCategory)}
            />
          </div>
        </div>
      ) : null}
    </div>
  )
}

function KpiCard({
  icon: Icon,
  label,
  value,
  hint,
}: {
  icon: typeof Users
  label: string
  value: string
  hint: string
}) {
  return (
    <Card className="border-border/80">
      <CardContent className="flex items-start gap-3 p-4">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
          <Icon className="h-5 w-5" />
        </div>
        <div className="min-w-0 space-y-0.5">
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            {label}
          </p>
          <p className="truncate text-xl font-semibold tabular-nums">{value}</p>
          <p className="text-xs text-muted-foreground">{hint}</p>
        </div>
      </CardContent>
    </Card>
  )
}

function ReportCard({
  icon: Icon,
  title,
  description,
  count,
  countLabel,
  loading: cardLoading,
  onExport,
}: {
  icon: typeof BarChart3
  title: string
  description: string
  count?: number
  countLabel?: string
  loading?: boolean
  onExport: (format: TableExportFormat) => void
}) {
  const empty = typeof count === 'number' && count === 0
  return (
    <Card className="flex h-full flex-col">
      <CardHeader>
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-muted">
            <Icon className="h-5 w-5 text-primary" />
          </div>
          <div className="min-w-0 space-y-1">
            <CardTitle className="text-base">{title}</CardTitle>
            <CardDescription>{description}</CardDescription>
            {cardLoading ? (
              <p className="text-xs font-medium text-muted-foreground">Calculando…</p>
            ) : typeof count === 'number' ? (
              <p className="text-xs font-medium text-muted-foreground">
                {count} {countLabel ?? 'item(ns)'}
              </p>
            ) : null}
          </div>
        </div>
      </CardHeader>
      <CardContent className="mt-auto space-y-3">
        {!cardLoading && empty ? (
          <p className="text-sm text-muted-foreground">Nada para exportar neste ciclo.</p>
        ) : null}
        <ExportMenu
          size="sm"
          disabled={cardLoading || empty}
          formats={['csv', 'pdf']}
          onExport={onExport}
        />
      </CardContent>
    </Card>
  )
}
