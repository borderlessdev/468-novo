import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import { AlertTriangle, CheckCircle2, ExternalLink, FileText, Loader2, Undo2 } from 'lucide-react'
import { PageHeader, EmptyState } from '@/components/shared/PageHeader'
import { AppSelect } from '@/components/shared/AppSelect'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { useAuth } from '@/contexts/AuthContext'
import { useOrg } from '@/contexts/OrgContext'
import { isVisitEnabled, useOrgModules } from '@/lib/orgModules'
import { FINANCE_COST_CATEGORY_LABEL } from '@/lib/revenueLabels'
import { cn, formatCurrency, formatDate } from '@/lib/utils'
import { getFinanceAttachmentUrl, listFinanceItemsByOwner } from '@/services/finance'
import {
  isPayable,
  markFinanceItemPaid,
  payableAmount,
  payableInvoice,
  payableStatus,
  type PayableStatus,
} from '@/services/payables'
import { listVisits } from '@/services/visits'
import type { FinanceItem, Visit } from '@/types'

const STATUS_TABS: { value: PayableStatus; label: string; hint: string }[] = [
  { value: 'ready', label: 'Prontas para pagar', hint: 'NF recebida, aguardando pagamento' },
  { value: 'awaiting_nf', label: 'Aguardando NF', hint: 'NF pendente no Financeiro' },
  { value: 'paid', label: 'Pagas', hint: 'Pagamento registrado' },
]

function todayIso(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date())
}

function compareDue(a: FinanceItem, b: FinanceItem): number {
  if (!a.nfDueDate && !b.nfDueDate) return 0
  if (!a.nfDueDate) return 1
  if (!b.nfDueDate) return -1
  return a.nfDueDate.localeCompare(b.nfDueDate)
}

export function PayablesPage() {
  const { user, isAdmin, role } = useAuth()
  const { activeOrgId, isOrgAdmin, membership } = useOrg()
  const orgModules = useOrgModules()
  const [searchParams, setSearchParams] = useSearchParams()
  const [visits, setVisits] = useState<Visit[]>([])
  const [items, setItems] = useState<FinanceItem[]>([])
  const [loading, setLoading] = useState(true)
  const [status, setStatus] = useState<PayableStatus>('ready')
  const [busyId, setBusyId] = useState<string | null>(null)

  const visitFilter = searchParams.get('visita') ?? 'todos'
  const canPay = isAdmin || isOrgAdmin || membership?.cargo === 'finan'
  const today = todayIso()

  const load = useCallback(async () => {
    if (!user || !activeOrgId) return
    setLoading(true)
    try {
      const visitList = await listVisits(activeOrgId, user.uid, isAdmin, role)
      const financeItems = await listFinanceItemsByOwner(activeOrgId, user.uid, isAdmin, role, visitList)
      setVisits(visitList)
      setItems(financeItems)
    } catch (error) {
      console.error(error)
      toast.error('Erro ao carregar contas a pagar')
    } finally {
      setLoading(false)
    }
  }, [user, activeOrgId, isAdmin, role])

  useEffect(() => {
    void load()
  }, [load])

  const visitById = useMemo(() => new Map(visits.map((v) => [v.id, v])), [visits])

  const payables = useMemo(
    () =>
      items.filter((item) => {
        if (!isPayable(item)) return false
        const visit = visitById.get(item.visitId)
        if (!visit || !isVisitEnabled(orgModules, visit)) return false
        return visitFilter === 'todos' || item.visitId === visitFilter
      }),
    [items, visitById, orgModules, visitFilter],
  )

  const byStatus = useMemo(() => {
    const groups: Record<PayableStatus, FinanceItem[]> = { ready: [], awaiting_nf: [], paid: [] }
    for (const item of payables) groups[payableStatus(item)].push(item)
    groups.ready.sort(compareDue)
    groups.awaiting_nf.sort(compareDue)
    groups.paid.sort((a, b) => (b.paidAt ?? '').localeCompare(a.paidAt ?? ''))
    return groups
  }, [payables])

  const totals = useMemo(() => {
    const sum = (list: FinanceItem[]) => list.reduce((acc, item) => acc + payableAmount(item), 0)
    const overdue = [...byStatus.ready, ...byStatus.awaiting_nf].filter(
      (item) => item.nfDueDate && item.nfDueDate < today,
    )
    return {
      ready: sum(byStatus.ready),
      awaiting: sum(byStatus.awaiting_nf),
      paid: sum(byStatus.paid),
      overdueCount: overdue.length,
    }
  }, [byStatus, today])

  const visibleItems = byStatus[status]

  const openInvoice = async (item: FinanceItem) => {
    const invoice = payableInvoice(item)
    if (!invoice) return
    try {
      const url = await getFinanceAttachmentUrl(invoice.storagePath)
      window.open(url, '_blank', 'noopener,noreferrer')
    } catch (error) {
      console.error(error)
      toast.error('Não foi possível abrir a NF')
    }
  }

  const togglePaid = async (item: FinanceItem, paid: boolean) => {
    setBusyId(item.id)
    try {
      await markFinanceItemPaid(item.id, paid)
      setItems((prev) =>
        prev.map((i) =>
          i.id === item.id
            ? {
                ...i,
                nfPaid: paid,
                paidAt: paid ? new Date().toISOString() : undefined,
                paidBy: paid ? user?.uid : undefined,
              }
            : i,
        ),
      )
      toast.success(paid ? 'Pagamento registrado; responsáveis avisados' : 'Pagamento desfeito')
    } catch (error) {
      console.error(error)
      toast.error(error instanceof Error ? error.message : 'Não foi possível atualizar o pagamento')
    } finally {
      setBusyId(null)
    }
  }

  const visitOptions = visits
    .filter((v) => isVisitEnabled(orgModules, v))
    .map((v) => ({ value: v.id, label: v.title, searchLabel: v.title }))

  return (
    <div className="space-y-6">
      <PageHeader
        title="Contas a pagar"
        description="Pagamentos das visitas e eventos. A NF vem do Financeiro."
        actions={
          <AppSelect
            value={visitFilter}
            onValueChange={(value) =>
              setSearchParams(value === 'todos' ? {} : { visita: value })
            }
            searchable
            searchPlaceholder="Buscar visita ou evento…"
            triggerClassName="sm:w-64"
            leadingOption={{ value: 'todos', label: 'Todas as visitas e eventos' }}
            options={visitOptions}
          />
        }
      />

      <div className="grid gap-3 sm:grid-cols-4">
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">Prontas para pagar</p>
            <p className="mt-1 text-xl font-semibold">{formatCurrency(totals.ready)}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">Aguardando NF</p>
            <p className="mt-1 text-xl font-semibold">{formatCurrency(totals.awaiting)}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">Vencidas sem pagamento</p>
            <p
              className={cn(
                'mt-1 text-xl font-semibold',
                totals.overdueCount > 0 && 'text-destructive',
              )}
            >
              {totals.overdueCount}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">Pagas</p>
            <p className="mt-1 text-xl font-semibold">{formatCurrency(totals.paid)}</p>
          </CardContent>
        </Card>
      </div>

      <div role="tablist" aria-label="Situação do pagamento" className="flex flex-wrap gap-2">
        {STATUS_TABS.map((tab) => (
          <Button
            key={tab.value}
            type="button"
            role="tab"
            aria-selected={status === tab.value}
            size="sm"
            variant={status === tab.value ? 'default' : 'outline'}
            title={tab.hint}
            onClick={() => setStatus(tab.value)}
          >
            {tab.label}
            <Badge variant="secondary" className="ml-2">
              {byStatus[tab.value].length}
            </Badge>
          </Button>
        ))}
      </div>

      <Card>
        <CardContent className="p-0">
          {loading ? (
            <div className="space-y-2 p-4">
              {[0, 1, 2].map((i) => (
                <Skeleton key={i} className="h-12 w-full" />
              ))}
            </div>
          ) : visibleItems.length === 0 ? (
            <EmptyState
              icon={CheckCircle2}
              title="Nada por aqui"
              description={STATUS_TABS.find((t) => t.value === status)?.hint ?? ''}
              compact
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="border-b bg-muted/40 text-left text-xs text-muted-foreground">
                  <tr>
                    <th className="px-4 py-3 font-medium">Vencimento</th>
                    <th className="px-4 py-3 font-medium">Visita / evento</th>
                    <th className="px-4 py-3 font-medium">Origem</th>
                    <th className="px-4 py-3 font-medium">NF</th>
                    <th className="px-4 py-3 text-right font-medium">Valor</th>
                    <th className="px-4 py-3" />
                  </tr>
                </thead>
                <tbody>
                  {visibleItems.map((item) => {
                    const visit = visitById.get(item.visitId)
                    const overdue =
                      item.nfPaid !== true && Boolean(item.nfDueDate && item.nfDueDate < today)
                    const invoice = payableInvoice(item)
                    return (
                      <tr key={item.id} className="border-b last:border-0">
                        <td className="whitespace-nowrap px-4 py-3">
                          <div className="flex items-center gap-1.5">
                            {overdue ? (
                              <AlertTriangle className="h-3.5 w-3.5 text-destructive" />
                            ) : null}
                            <span className={cn(overdue && 'font-medium text-destructive')}>
                              {item.nfDueDate ? formatDate(item.nfDueDate) : 'Sem vencimento'}
                            </span>
                          </div>
                          {item.nfPaid && item.paidAt ? (
                            <p className="text-xs text-muted-foreground">
                              Pago em {formatDate(item.paidAt)}
                            </p>
                          ) : null}
                        </td>
                        <td className="px-4 py-3">
                          <Link
                            to={`/financeiro?visita=${item.visitId}`}
                            className="font-medium text-primary hover:underline"
                          >
                            {visit?.title ?? 'Visita'}
                          </Link>
                          <p className="text-xs text-muted-foreground">
                            {visit?.eventKind === 'evento' ? 'Evento' : 'Visita'}
                            {visit?.startDate ? ` · ${formatDate(visit.startDate)}` : ''}
                          </p>
                        </td>
                        <td className="px-4 py-3">
                          <p>{item.serviceName}</p>
                          <p className="text-xs text-muted-foreground">
                            {[
                              item.winningCompany,
                              item.costCategory
                                ? FINANCE_COST_CATEGORY_LABEL[item.costCategory]
                                : undefined,
                              item.budgetItemId ? 'Orçamento do cliente' : undefined,
                            ]
                              .filter(Boolean)
                              .join(' · ') || '—'}
                          </p>
                        </td>
                        <td className="px-4 py-3">
                          {invoice ? (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              className="h-8 gap-1.5"
                              onClick={() => void openInvoice(item)}
                            >
                              <FileText className="h-3.5 w-3.5" />
                              Ver NF
                              <ExternalLink className="h-3 w-3" />
                            </Button>
                          ) : (
                            <Badge variant="secondary">
                              {item.nfReceived ? 'Recebida sem anexo' : 'Pendente'}
                            </Badge>
                          )}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-right font-medium">
                          {formatCurrency(payableAmount(item))}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-right">
                          {canPay && status === 'ready' ? (
                            <Button
                              type="button"
                              size="sm"
                              disabled={busyId === item.id}
                              onClick={() => void togglePaid(item, true)}
                            >
                              {busyId === item.id ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                'Marcar como pago'
                              )}
                            </Button>
                          ) : canPay && status === 'paid' ? (
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              className="gap-1.5"
                              disabled={busyId === item.id}
                              onClick={() => void togglePaid(item, false)}
                            >
                              <Undo2 className="h-3.5 w-3.5" />
                              Desfazer
                            </Button>
                          ) : null}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
