import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import {
  AlertTriangle,
  CalendarDays,
  CheckCircle2,
  FileText,
  Receipt,
  RefreshCw,
  type LucideIcon,
} from 'lucide-react'
import { toast } from 'sonner'
import { EmptyState, PageHeader } from '@/components/shared/PageHeader'
import { ListRowLink, SectionCardHeader } from '@/components/shared/ListRow'
import { TaskStatusBadge, VisitStatusBadge } from '@/components/shared/StatusBadge'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { useAuth } from '@/contexts/AuthContext'
import { useOrg } from '@/contexts/OrgContext'
import {
  financePendingTags,
  type FinancePendingTag,
} from '@/lib/financeMetrics'
import {
  collectPendingDocuments,
  isOverdueTask,
  isUpcomingVisit,
  todayIso,
  type PendingDocumentRow,
} from '@/lib/operations'
import { cn, formatDate } from '@/lib/utils'
import { listFinanceItemsByOwner } from '@/services/finance'
import { listPendingTasks } from '@/services/tasks'
import { listVisits } from '@/services/visits'
import type { FinanceItem, Task, Visit } from '@/types'

const LIST_PREVIEW = 5

const FINANCE_TAG_LABEL: Record<FinancePendingTag, string> = {
  sem_aprovacao: 'Sem aprovação',
  nf_vencida: 'Vencida',
  nf_a_vencer: 'A vencer',
  desvio: 'Desvio',
}

type FinancePendingRow = {
  item: FinanceItem
  tags: FinancePendingTag[]
}

type CardTone = 'critical' | 'attention' | 'default'

function cardBorderClass(tone: CardTone, hasItems: boolean): string {
  if (!hasItems) return 'border-border/80'
  if (tone === 'critical') return 'border-destructive/35'
  if (tone === 'attention') return 'border-amber-500/30'
  return 'border-border/80'
}

function chipClass(tone: CardTone, active: boolean): string {
  if (!active) return 'border-border/70 bg-muted/20 text-muted-foreground hover:bg-muted/40'
  if (tone === 'critical') {
    return 'border-destructive/25 bg-destructive/5 hover:bg-destructive/10'
  }
  return 'border-amber-500/25 bg-amber-500/5 hover:bg-amber-500/10'
}

function chipCountClass(tone: CardTone, active: boolean): string {
  if (!active) return 'bg-muted text-muted-foreground'
  if (tone === 'critical') return 'bg-destructive/15 text-destructive'
  return 'bg-amber-500/15 text-amber-800 dark:text-amber-300'
}

function formatUpdatedAt(date: Date): string {
  return date.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
}

export function OperationsPage() {
  const { user, isPlatformAdmin, role, isClient } = useAuth()
  const { activeOrgId, isOrgAdmin } = useOrg()
  const canViewAllPendingTasks = isPlatformAdmin || isOrgAdmin || role === 'admin'
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null)
  const [taskScope, setTaskScope] = useState<'me' | 'all'>(() =>
    canViewAllPendingTasks ? 'all' : 'me',
  )
  const [overdueTasks, setOverdueTasks] = useState<Task[]>([])
  const [upcomingVisits, setUpcomingVisits] = useState<Visit[]>([])
  const [pendingDocs, setPendingDocs] = useState<PendingDocumentRow[]>([])
  const [financePending, setFinancePending] = useState<FinancePendingRow[]>([])
  const [visitsById, setVisitsById] = useState<Map<string, Visit>>(new Map())

  const load = useCallback(
    async (mode: 'initial' | 'refresh' = 'initial') => {
      if (!user || !activeOrgId) return
      if (mode === 'refresh') setRefreshing(true)
      else setLoading(true)
      try {
        const today = todayIso()
        const visits = await listVisits(activeOrgId, user.uid, isPlatformAdmin, role)
        const assigneeFilter = canViewAllPendingTasks && taskScope === 'all' ? 'all' : 'me'
        const [tasks, finance] = await Promise.all([
          listPendingTasks(activeOrgId, user.uid, isPlatformAdmin, role, visits, {
            assigneeFilter,
          }),
          isClient
            ? Promise.resolve([] as FinanceItem[])
            : listFinanceItemsByOwner(activeOrgId, user.uid, isPlatformAdmin, role, visits),
        ])
        setVisitsById(new Map(visits.map((visit) => [visit.id, visit])))
        setOverdueTasks(tasks.filter((task) => isOverdueTask(task, today)))
        setUpcomingVisits(
          visits
            .filter((visit) => isUpcomingVisit(visit, today, 7))
            .sort((a, b) => a.startDate.localeCompare(b.startDate)),
        )
        setPendingDocs(await collectPendingDocuments(visits, isPlatformAdmin))
        setFinancePending(
          finance
            .map((item) => ({ item, tags: financePendingTags(item, today) }))
            .filter((row) => row.tags.length > 0),
        )
        setUpdatedAt(new Date())
      } catch (error) {
        console.error(error)
        toast.error('Erro ao carregar a central de operações')
      } finally {
        setLoading(false)
        setRefreshing(false)
      }
    },
    [user, activeOrgId, isPlatformAdmin, role, isClient, canViewAllPendingTasks, taskScope],
  )

  useEffect(() => {
    void load('initial')
  }, [load])

  const criticalFinanceCount = useMemo(
    () =>
      financePending.filter(({ tags }) =>
        tags.some((tag) => tag === 'nf_vencida' || tag === 'desvio'),
      ).length,
    [financePending],
  )

  const totalAttention =
    overdueTasks.length +
    upcomingVisits.length +
    pendingDocs.length +
    (isClient ? 0 : financePending.length)

  const allClear = !loading && totalAttention === 0

  const summaryChips: Array<{
    key: string
    label: string
    value: number
    tone: CardTone
    href: string
  }> = [
    {
      key: 'tasks',
      label: 'Atrasadas',
      value: overdueTasks.length,
      tone: 'critical',
      href: '#ops-tasks',
    },
    {
      key: 'visits',
      label: 'Visitas (7d)',
      value: upcomingVisits.length,
      tone: 'attention',
      href: '#ops-visits',
    },
    {
      key: 'docs',
      label: 'Documentos',
      value: pendingDocs.length,
      tone: 'attention',
      href: '#ops-docs',
    },
    ...(!isClient
      ? [
          {
            key: 'finance',
            label: 'Financeiro',
            value: financePending.length,
            tone: (criticalFinanceCount > 0 ? 'critical' : 'attention') as CardTone,
            href: '#ops-finance',
          },
        ]
      : []),
  ]

  return (
    <div className="animate-fade-in space-y-6">
      <PageHeader
        title="Central de operações"
        description="Pendências que pedem atenção agora. Alertas também aparecem no sino do cabeçalho."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {canViewAllPendingTasks ? (
              <div className="flex rounded-lg border border-border/80 bg-card p-0.5">
                <Button
                  type="button"
                  size="sm"
                  variant={taskScope === 'me' ? 'secondary' : 'ghost'}
                  className="h-8"
                  onClick={() => setTaskScope('me')}
                >
                  Minhas
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={taskScope === 'all' ? 'secondary' : 'ghost'}
                  className="h-8"
                  onClick={() => setTaskScope('all')}
                >
                  Da pasta
                </Button>
              </div>
            ) : null}
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={loading || refreshing}
              onClick={() => void load('refresh')}
            >
              <RefreshCw className={cn('h-3.5 w-3.5', refreshing && 'animate-spin')} />
              Atualizar
            </Button>
          </div>
        }
      />

      {loading ? (
        <div className="space-y-4">
          <Skeleton className="h-16 w-full rounded-xl" />
          <div className="grid gap-4 lg:grid-cols-2">
            {Array.from({ length: 4 }).map((_, index) => (
              <Skeleton key={index} className="h-64 w-full rounded-xl" />
            ))}
          </div>
        </div>
      ) : (
        <>
          <div className="flex flex-col gap-3 rounded-xl border border-border/80 bg-card/80 p-3 sm:flex-row sm:items-center sm:justify-between sm:px-4">
            <div className="flex flex-wrap gap-2">
              {summaryChips.map((chip) => {
                const active = chip.value > 0
                return (
                  <a
                    key={chip.key}
                    href={chip.href}
                    className={cn(
                      'inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-sm transition-colors',
                      chipClass(chip.tone, active),
                    )}
                  >
                    <span
                      className={cn(
                        'inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-[11px] font-semibold tabular-nums',
                        chipCountClass(chip.tone, active),
                      )}
                    >
                      {chip.value}
                    </span>
                    <span className={cn('font-medium', !active && 'text-muted-foreground')}>
                      {chip.label}
                    </span>
                  </a>
                )
              })}
            </div>
            <p className="text-xs text-muted-foreground sm:text-right">
              {totalAttention === 0
                ? 'Nenhuma pendência no momento'
                : `${totalAttention} item(ns) pedindo atenção`}
              {updatedAt ? ` · atualizado às ${formatUpdatedAt(updatedAt)}` : null}
            </p>
          </div>

          {allClear ? (
            <Card>
              <CardContent className="py-2">
                <EmptyState
                  icon={CheckCircle2}
                  title="Operação em dia"
                  description="Não há tarefas atrasadas, visitas próximas sem atenção, documentos pendentes nem alertas financeiros."
                />
              </CardContent>
            </Card>
          ) : (
            <div className="grid gap-4 lg:grid-cols-2">
              {overdueTasks.length > 0 ? (
                <OpsSection
                  id="ops-tasks"
                  title="Tarefas atrasadas"
                  icon={AlertTriangle}
                  count={overdueTasks.length}
                  tone="critical"
                  seeAllHref="/planejamento"
                  seeAllLabel="Abrir planejamento"
                >
                  {overdueTasks.slice(0, LIST_PREVIEW).map((task) => (
                    <li key={task.id}>
                      <ListRowLink
                        to={`/planejamento?visita=${task.visitId}`}
                        title={task.title}
                        meta={[
                          visitsById.get(task.visitId)?.title ?? 'Visita',
                          task.dueDate ? `prazo ${formatDate(task.dueDate)}` : null,
                          task.assigneeName,
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                        trailing={<TaskStatusBadge status={task.status} />}
                      />
                    </li>
                  ))}
                </OpsSection>
              ) : null}

              {upcomingVisits.length > 0 ? (
                <OpsSection
                  id="ops-visits"
                  title="Visitas nos próximos 7 dias"
                  icon={CalendarDays}
                  count={upcomingVisits.length}
                  tone="attention"
                  seeAllHref="/experiencias"
                  seeAllLabel="Ver visitas"
                >
                  {upcomingVisits.slice(0, LIST_PREVIEW).map((visit) => (
                    <li key={visit.id}>
                      <ListRowLink
                        to={`/experiencias/${visit.id}`}
                        title={visit.title}
                        meta={`${formatDate(visit.startDate)}${
                          visit.endDate !== visit.startDate
                            ? ` a ${formatDate(visit.endDate)}`
                            : ''
                        }`}
                        trailing={<VisitStatusBadge status={visit.status} />}
                      />
                    </li>
                  ))}
                </OpsSection>
              ) : null}

              {pendingDocs.length > 0 ? (
                <OpsSection
                  id="ops-docs"
                  title="Documentos pendentes"
                  icon={FileText}
                  count={pendingDocs.length}
                  tone="attention"
                  seeAllHref="/experiencias"
                  seeAllLabel="Ver visitas"
                >
                  {pendingDocs.slice(0, LIST_PREVIEW).map((row) => (
                    <li key={`${row.visitId}-${row.placeholder?.id ?? row.kind}`}>
                      <ListRowLink
                        to={`/experiencias/${row.visitId}`}
                        title={row.label}
                        meta={`${row.visitTitle} · ${
                          row.kind === 'placeholder'
                            ? 'arquivo do playbook'
                            : 'visita sem documentos'
                        }`}
                      />
                    </li>
                  ))}
                </OpsSection>
              ) : null}

              {!isClient && financePending.length > 0 ? (
                <OpsSection
                  id="ops-finance"
                  title="Pendências financeiras"
                  icon={Receipt}
                  count={financePending.length}
                  tone={criticalFinanceCount > 0 ? 'critical' : 'attention'}
                  seeAllHref="/financeiro"
                  seeAllLabel="Abrir financeiro"
                >
                  {financePending.slice(0, LIST_PREVIEW).map(({ item, tags }) => (
                    <li key={item.id}>
                      <ListRowLink
                        to={`/financeiro?visita=${item.visitId}`}
                        title={item.serviceName}
                        meta={[
                          visitsById.get(item.visitId)?.title ?? 'Visita',
                          item.nfDueDate ? `vence ${formatDate(item.nfDueDate)}` : null,
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                        trailing={
                          <>
                            {tags.map((tag) => (
                              <Badge
                                key={tag}
                                variant={
                                  tag === 'nf_vencida' || tag === 'desvio'
                                    ? 'warning'
                                    : 'secondary'
                                }
                                className="text-[10px]"
                              >
                                {FINANCE_TAG_LABEL[tag]}
                              </Badge>
                            ))}
                          </>
                        }
                      />
                    </li>
                  ))}
                </OpsSection>
              ) : null}
            </div>
          )}
        </>
      )}
    </div>
  )
}

function OpsSection({
  id,
  title,
  icon,
  count,
  tone,
  seeAllHref,
  seeAllLabel,
  children,
}: {
  id: string
  title: string
  icon: LucideIcon
  count: number
  tone: CardTone
  seeAllHref: string
  seeAllLabel: string
  children: ReactNode
}) {
  const hiddenCount = Math.max(0, count - LIST_PREVIEW)

  return (
    <Card id={id} className={cn('scroll-mt-24 overflow-hidden', cardBorderClass(tone, true))}>
      <SectionCardHeader
        title={title}
        icon={icon}
        count={count}
        tone={tone === 'default' ? 'default' : tone}
        action={
          <Button asChild type="button" size="sm" variant="ghost" className="h-8 px-2">
            <Link to={seeAllHref}>{seeAllLabel}</Link>
          </Button>
        }
      />
      <CardContent>
        <div className="space-y-2">
          <ul className="space-y-2">{children}</ul>
          {hiddenCount > 0 ? (
            <Button asChild type="button" variant="outline" size="sm" className="w-full">
              <Link to={seeAllHref}>
                Ver mais {hiddenCount} · {seeAllLabel}
              </Link>
            </Button>
          ) : null}
        </div>
      </CardContent>
    </Card>
  )
}
