import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { toast } from 'sonner'
import { toastMovedToTrash } from '@/lib/toast'
import {
  AlertTriangle,
  Building2,
  CalendarDays,
  CalendarRange,
  Check,
  CheckCircle2,
  Columns3,
  ExternalLink,
  FileText,
  LayoutGrid,
  List,
  Loader2,
  MapPin,
  MoreVertical,
  Pencil,
  Plus,
  Trash2,
  Paperclip,
  ReceiptText,
  Upload,
  X,
} from 'lucide-react'
import { PageHeader } from '@/components/shared/PageHeader'
import { ConfirmDeleteDialog, useConfirmDelete } from '@/components/shared/ConfirmDeleteDialog'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Skeleton } from '@/components/ui/skeleton'
import { Textarea } from '@/components/ui/textarea'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { AppSelect } from '@/components/shared/AppSelect'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useAuth } from '@/contexts/AuthContext'
import { useOrg } from '@/contexts/OrgContext'
import { canApproveFinance, canEditVisitModule } from '@/lib/access'
import { financeItemSchema, type FinanceItemInput } from '@/lib/validations'
import {
  FINANCE_DEVIATION_WARN_RATIO,
  countOverdueNf,
  countPendingApproval,
  deviationContractedVsPlanned,
  financePendingTags,
  formatDeviationPercent,
  getPlannedValue,
  getRealizedValue,
  sumContracted,
  sumOverruns,
  sumPlanned,
  sumRealized,
  type FinancePendingTag,
} from '@/lib/financeMetrics'
import {
  cn,
  formatCurrencyInput,
  formatCurrencyNumber,
  formatCurrency,
  formatDate,
  parseCurrencyInput,
} from '@/lib/utils'
import { useEnforcedExperienceKind } from '@/lib/orgModules'
import { listVisits } from '@/services/visits'
import { writeActivityLog } from '@/services/activityLogs'
import {
  createFinanceItem,
  deleteFinanceItem,
  getFinanceAttachmentUrl,
  listFinanceItems,
  removeFinanceAttachment,
  removeFinanceFile,
  setFinanceApproval,
  updateFinanceItem,
  uploadFinanceAttachment,
  uploadFinanceFile,
} from '@/services/finance'
import { notifyVisitStakeholders } from '@/services/notifications'
import type { FinanceApprovalStatus, FinanceAttachment, FinanceCostCategory, FinanceItem, FinanceServiceType, Visit } from '@/types'
import { ALL_COST_CATEGORIES, FINANCE_COST_CATEGORY_LABEL } from '@/lib/revenueLabels'

type ViewMode = 'table' | 'cards' | 'invoice'
type ApprovalFilter = 'all' | FinanceApprovalStatus
type ExperienceKindFilter = 'visitas' | 'eventos'

const FINANCE_KIND_KEY = 'finance-experience-kind'
const FINANCE_LAST_VISIT_KEY = 'finance-last-visita-id'
const FINANCE_LAST_EVENT_KEY = 'finance-last-evento-id'

function financeLastSelectedKey(kind: ExperienceKindFilter) {
  return kind === 'eventos' ? FINANCE_LAST_EVENT_KEY : FINANCE_LAST_VISIT_KEY
}

function readFinanceLastSelected(kind: ExperienceKindFilter): string {
  return localStorage.getItem(financeLastSelectedKey(kind)) ?? ''
}

function writeFinanceLastSelected(kind: ExperienceKindFilter, id: string) {
  if (!id) {
    localStorage.removeItem(financeLastSelectedKey(kind))
    return
  }
  localStorage.setItem(financeLastSelectedKey(kind), id)
}

function matchesFinanceExperienceKind(visit: Visit, kind: ExperienceKindFilter): boolean {
  return kind === 'eventos' ? visit.eventKind === 'evento' : visit.eventKind !== 'evento'
}

function financeKindFromVisit(visit: Pick<Visit, 'eventKind'>): ExperienceKindFilter {
  return visit.eventKind === 'evento' ? 'eventos' : 'visitas'
}

const SERVICE_TYPE_LABEL: Record<FinanceServiceType, string> = {
  terceiro: 'Serviço de Terceiro',
  despesa_tributavel: 'Despesa Tributável',
}

function resolveServiceType(item: Pick<FinanceItem, 'serviceType'>): FinanceServiceType {
  return item.serviceType === 'despesa_tributavel' ? 'despesa_tributavel' : 'terceiro'
}

function isTaxableExpense(item: Pick<FinanceItem, 'serviceType'>): boolean {
  return resolveServiceType(item) === 'despesa_tributavel'
}

const APPROVAL_LABEL: Record<FinanceApprovalStatus, string> = {
  pending: 'Pendente',
  approved: 'Aprovado',
  rejected: 'Rejeitado',
}

const APPROVAL_VARIANT: Record<FinanceApprovalStatus, 'warning' | 'success' | 'muted'> = {
  pending: 'warning',
  approved: 'success',
  rejected: 'muted',
}

const PENDING_TAG_LABEL: Record<FinancePendingTag, string> = {
  sem_aprovacao: 'Sem aprovação',
  nf_vencida: 'NF vencida',
  nf_a_vencer: 'NF a vencer',
  desvio: 'Desvio acima do previsto',
}

function ApprovalBadge({ item }: { item: FinanceItem }) {
  const status = item.approvalStatus ?? 'pending'
  return (
    <Badge
      variant={APPROVAL_VARIANT[status]}
      title={
        status === 'rejected' && item.rejectionReason
          ? `Motivo: ${item.rejectionReason}`
          : status === 'approved' && item.approvedByName
            ? `Aprovado por ${item.approvedByName}`
            : undefined
      }
    >
      {APPROVAL_LABEL[status]}
    </Badge>
  )
}

function PendingTags({ item }: { item: FinanceItem }) {
  const tags = financePendingTags(item)
  if (tags.length === 0) return null
  return (
    <div className="flex flex-wrap gap-1">
      {tags.map((tag) => (
        <span
          key={tag}
          className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground"
        >
          {PENDING_TAG_LABEL[tag]}
        </span>
      ))}
    </div>
  )
}

/** Desvio do valor contratado em relação ao previsto (menor orçamento). */
function DeviationLabel({ item, className }: { item: FinanceItem; className?: string }) {
  const deviation = deviationContractedVsPlanned(item)
  if (deviation == null) {
    return <span className={`text-muted-foreground ${className ?? ''}`}>—</span>
  }
  const warn = deviation > FINANCE_DEVIATION_WARN_RATIO
  return (
    <span
      className={`inline-flex items-center gap-1 font-medium ${
        warn ? 'text-destructive' : 'text-muted-foreground'
      } ${className ?? ''}`}
      title="Desvio do valor contratado em relação ao menor orçamento"
    >
      {warn ? <AlertTriangle className="h-3.5 w-3.5" /> : null}
      {formatDeviationPercent(deviation)}
    </span>
  )
}

/** Comparativo dos 3 orçamentos, destacando o menor (previsto). */
function BudgetComparison({
  item,
  showCompany = true,
}: {
  item: FinanceItem
  showCompany?: boolean
}) {
  const taxable = isTaxableExpense(item)
  const planned = getPlannedValue(item)
  const realized = getRealizedValue(item)
  const budgets = [
    { label: 'Orçamento 1', value: item.budget1 },
    { label: 'Orçamento 2', value: item.budget2 },
    { label: 'Orçamento 3', value: item.budget3 },
  ]
  let plannedMarked = false

  return (
    <div className="space-y-3">
      {!taxable ? (
        <div className="grid gap-2 sm:grid-cols-3">
          {budgets.map((budget) => {
            const isPlanned =
              !plannedMarked && planned != null && budget.value != null && budget.value === planned
            if (isPlanned) plannedMarked = true
            return (
              <div
                key={budget.label}
                className={`rounded-lg border p-3 ${
                  isPlanned ? 'border-primary/40 bg-primary/5' : 'bg-muted/20'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                    {budget.label}
                  </span>
                  {isPlanned ? (
                    <Badge variant="secondary" className="px-1.5 py-0 text-[10px]">
                      Previsto
                    </Badge>
                  ) : null}
                </div>
                <p className="mt-1 text-sm font-semibold">
                  {budget.value != null ? formatCurrency(budget.value) : '—'}
                </p>
              </div>
            )
          })}
        </div>
      ) : (
        <p className="text-xs text-muted-foreground">
          Despesa tributável — sem orçamentos (recibo/NF direto).
        </p>
      )}
      <div className={`grid gap-2 text-sm ${taxable ? 'sm:grid-cols-2' : 'sm:grid-cols-3'}`}>
        <div>
          <p className="text-xs text-muted-foreground">
            {taxable ? 'Valor do serviço' : 'Contratado'}
          </p>
          <p className="font-medium">{formatCurrency(item.serviceValue)}</p>
        </div>
        <div>
          <p className="text-xs text-muted-foreground">Realizado / pago</p>
          <p className="font-medium">{realized != null ? formatCurrency(realized) : '—'}</p>
        </div>
        {!taxable ? (
          <div>
            <p className="text-xs text-muted-foreground">Desvio vs previsto</p>
            <DeviationLabel item={item} className="text-sm" />
          </div>
        ) : null}
      </div>
      {showCompany && item.winningCompany ? (
        <p className="flex items-center gap-2 text-xs text-muted-foreground">
          <Building2 className="h-3.5 w-3.5" />
          Empresa vencedora: <span className="font-medium text-foreground">{item.winningCompany}</span>
        </p>
      ) : null}
    </div>
  )
}

function formatFileSize(size: number) {
  if (!size) return ''
  return size < 1024 * 1024
    ? `${Math.ceil(size / 1024)} KB`
    : `${(size / (1024 * 1024)).toFixed(1)} MB`
}

function FinanceFiles({
  item,
  canWrite,
  onChanged,
}: {
  item: FinanceItem
  canWrite: boolean
  onChanged: () => Promise<void>
}) {
  const [busyKey, setBusyKey] = useState<string | null>(null)
  const taxable = isTaxableExpense(item)
  const budgets = item.budgetAttachments ?? []
  const invoice = item.invoiceAttachment

  const openFile = async (attachment: FinanceAttachment) => {
    try {
      const url = await getFinanceAttachmentUrl(attachment.storagePath)
      window.open(url, '_blank', 'noopener,noreferrer')
    } catch (error) {
      console.error(error)
      toast.error('Não foi possível abrir o arquivo')
    }
  }

  const upload = async (file: File, kind: 'budget' | 'invoice') => {
    setBusyKey(kind)
    try {
      await uploadFinanceFile(item, file, kind)
      toast.success(kind === 'budget' ? 'Orçamento enviado' : 'Nota fiscal enviada')
      await onChanged()
    } catch (error) {
      console.error(error)
      toast.error(error instanceof Error ? error.message : 'Falha no envio')
    } finally {
      setBusyKey(null)
    }
  }

  const remove = async (
    attachment: FinanceAttachment,
    kind: 'budget' | 'invoice',
  ) => {
    setBusyKey(attachment.id)
    try {
      await removeFinanceFile(item, attachment, kind)
      toast.success(kind === 'budget' ? 'Orçamento removido' : 'Nota fiscal removida')
      await onChanged()
    } catch (error) {
      console.error(error)
      toast.error('Não foi possível remover o arquivo')
    } finally {
      setBusyKey(null)
    }
  }

  const fileRow = (attachment: FinanceAttachment, kind: 'budget' | 'invoice') => (
    <div
      key={attachment.id}
      className="flex min-w-0 items-center gap-1 rounded-md border bg-muted/20 py-1 pl-2 pr-1"
    >
      <FileText className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
      <button
        type="button"
        className="min-w-0 flex-1 truncate text-left text-xs font-medium hover:text-primary hover:underline"
        title={`${attachment.name}${attachment.size ? ` · ${formatFileSize(attachment.size)}` : ''}`}
        onClick={() => void openFile(attachment)}
      >
        {attachment.name}
      </button>
      <Button
        type="button"
        size="icon"
        variant="ghost"
        className="h-6 w-6"
        title="Abrir arquivo"
        onClick={() => void openFile(attachment)}
      >
        <ExternalLink className="h-3 w-3" />
      </Button>
      {canWrite ? (
        <Button
          type="button"
          size="icon"
          variant="ghost"
          className="h-6 w-6 text-destructive hover:text-destructive"
          title="Remover arquivo"
          disabled={busyKey !== null}
          onClick={() => void remove(attachment, kind)}
        >
          {busyKey === attachment.id ? (
            <Loader2 className="h-3 w-3 animate-spin" />
          ) : (
            <X className="h-3 w-3" />
          )}
        </Button>
      ) : null}
    </div>
  )

  return (
    <div className={`grid min-w-64 gap-3 ${taxable ? '' : 'sm:grid-cols-2'}`}>
      {!taxable ? (
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium">Orçamentos</span>
          <span className="text-[11px] text-muted-foreground">{budgets.length}/3</span>
        </div>
        {budgets.length ? (
          <div className="space-y-1">{budgets.map((file) => fileRow(file, 'budget'))}</div>
        ) : (
          <p className="text-xs text-muted-foreground">Nenhum arquivo</p>
        )}
        {canWrite && budgets.length < 3 ? (
          <label className="inline-flex h-8 w-full cursor-pointer items-center justify-center gap-1.5 rounded-md border border-dashed px-2 text-xs font-medium text-muted-foreground transition-colors hover:border-primary/40 hover:bg-primary/5 hover:text-primary">
            <input
              type="file"
              accept=".pdf,.jpg,.jpeg,.png,.webp"
              className="hidden"
              disabled={busyKey !== null}
              onChange={(event) => {
                const file = event.target.files?.[0]
                if (file) void upload(file, 'budget')
                event.target.value = ''
              }}
            />
            {busyKey === 'budget' ? <Loader2 className="animate-spin" /> : <Upload />}
            Enviar orçamento
          </label>
        ) : null}
      </div>
      ) : null}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium">{taxable ? 'Recibo / Nota fiscal' : 'Nota fiscal'}</span>
          <span className="text-[11px] text-muted-foreground">{invoice ? '1/1' : '0/1'}</span>
        </div>
        {invoice ? fileRow(invoice, 'invoice') : <p className="text-xs text-muted-foreground">Nenhum arquivo</p>}
        {canWrite && !invoice ? (
          <label className="inline-flex h-8 w-full cursor-pointer items-center justify-center gap-1.5 rounded-md border border-dashed border-amber-500/40 bg-amber-500/5 px-2 text-xs font-medium text-amber-700 transition-colors hover:bg-amber-500/10 dark:text-amber-400">
            <input
              type="file"
              accept=".pdf,.jpg,.jpeg,.png,.webp"
              className="hidden"
              disabled={busyKey !== null}
              onChange={(event) => {
                const file = event.target.files?.[0]
                if (file) void upload(file, 'invoice')
                event.target.value = ''
              }}
            />
            {busyKey === 'invoice' ? <Loader2 className="animate-spin" /> : <ReceiptText />}
            {taxable ? 'Enviar recibo ou NF' : 'Enviar nota fiscal'}
          </label>
        ) : null}
      </div>
    </div>
  )
}

export function FinancePage() {
  const { user, isAdmin, role, profile } = useAuth()
  const { activeOrgId, isOrgAdmin } = useOrg()
  const [searchParams, setSearchParams] = useSearchParams()
  const [visits, setVisits] = useState<Visit[]>([])
  const [items, setItems] = useState<FinanceItem[]>([])
  const [loading, setLoading] = useState(true)
  const [viewMode, setViewMode] = useState<ViewMode>(() => {
    const saved = localStorage.getItem('finance-view-mode')
    return saved === 'table' || saved === 'cards' || saved === 'invoice' ? saved : 'table'
  })
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState<FinanceItem | null>(null)
  const [viewingItem, setViewingItem] = useState<FinanceItem | null>(null)
  const [saving, setSaving] = useState(false)
  const [pendingNfFile, setPendingNfFile] = useState<File | null>(null)
  const [removePendingAttachment, setRemovePendingAttachment] = useState(false)
  const [approvalFilter, setApprovalFilter] = useState<ApprovalFilter>('all')
  const [approvingId, setApprovingId] = useState<string | null>(null)
  const [rejectDialog, setRejectDialog] = useState<{
    item: FinanceItem
    reason: string
  } | null>(null)
  const nfFileInputRef = useRef<HTMLInputElement>(null)
  const deleteDialog = useConfirmDelete<{ id: string; name: string }>()
  const [experienceKind, setExperienceKind] = useState<ExperienceKindFilter>(() =>
    localStorage.getItem(FINANCE_KIND_KEY) === 'eventos' ? 'eventos' : 'visitas',
  )
  const orgModules = useEnforcedExperienceKind(experienceKind, setExperienceKind)
  const lastByKindRef = useRef<Record<ExperienceKindFilter, string>>({
    visitas: readFinanceLastSelected('visitas'),
    eventos: readFinanceLastSelected('eventos'),
  })
  const skippingKindSyncRef = useRef(false)

  const visitId = searchParams.get('visita') ?? ''
  const selectedVisit = visits.find((v) => v.id === visitId)

  const filteredVisits = useMemo(
    () => visits.filter((visit) => matchesFinanceExperienceKind(visit, experienceKind)),
    [visits, experienceKind],
  )
  const experienceNoun = experienceKind === 'eventos' ? 'evento' : 'visita'

  const rememberSelection = (kind: ExperienceKindFilter, id: string) => {
    lastByKindRef.current[kind] = id
    writeFinanceLastSelected(kind, id)
  }

  const changeExperienceKind = (kind: ExperienceKindFilter) => {
    if (kind === experienceKind) return
    if (visitId) {
      const sourceKind = selectedVisit ? financeKindFromVisit(selectedVisit) : experienceKind
      rememberSelection(sourceKind, visitId)
    }
    skippingKindSyncRef.current = true
    setExperienceKind(kind)
    localStorage.setItem(FINANCE_KIND_KEY, kind)
    const remembered = lastByKindRef.current[kind] || readFinanceLastSelected(kind)
    const match = remembered
      ? visits.find(
          (visit) => visit.id === remembered && matchesFinanceExperienceKind(visit, kind),
        )
      : undefined
    if (match) {
      rememberSelection(kind, match.id)
      setSearchParams({ visita: match.id })
      return
    }
    setSearchParams({})
  }

  const canWrite = Boolean(
    selectedVisit &&
      user &&
      canEditVisitModule(
        selectedVisit,
        'finance',
        user.uid,
        role,
        isAdmin,
        isOrgAdmin,
      ),
  )
  const canApprove = canApproveFinance(
    role,
    isAdmin,
    selectedVisit,
    user?.uid ?? '',
    isOrgAdmin,
  )

  const form = useForm<FinanceItemInput>({
    resolver: zodResolver(financeItemSchema),
    defaultValues: {
      serviceType: 'terceiro',
      costCategory: 'servicos_terceiros',
      serviceName: '',
      budget1: '',
      budget2: '',
      budget3: '',
      serviceValue: '',
      actualValue: '',
      winningCompany: '',
      nfReceived: false,
      nfPaid: false,
      nfDueDate: '',
    },
  })

  const watchedServiceType = form.watch('serviceType')
  const formIsTaxable = watchedServiceType === 'despesa_tributavel'

  const lowestBudgetInput = (): string => {
    const values = (['budget1', 'budget2', 'budget3'] as const)
      .map((field) => parseCurrencyInput(form.getValues(field)))
      .filter((v): v is number => v != null && v > 0)
    return values.length ? formatCurrencyNumber(Math.min(...values)) : ''
  }

  /** Realizado acompanha o serviço até ser editado manualmente. */
  const setServiceValueSynced = (next: string) => {
    const prevService = form.getValues('serviceValue')
    const actual = form.getValues('actualValue')
    form.setValue('serviceValue', next, { shouldDirty: true })
    if (!actual || actual === prevService) {
      form.setValue('actualValue', next, { shouldDirty: true })
    }
  }

  /** Serviço acompanha o menor orçamento até ser editado manualmente. */
  const handleBudgetInput = (field: 'budget1' | 'budget2' | 'budget3', raw: string) => {
    const prevLowest = lowestBudgetInput()
    form.setValue(field, formatCurrencyInput(raw), { shouldDirty: true })
    const service = form.getValues('serviceValue')
    if (!service || service === prevLowest) {
      setServiceValueSynced(lowestBudgetInput())
    }
  }

  useEffect(() => {
    if (!user || !activeOrgId) return
    void (async () => {
      setLoading(true)
      try {
        setVisits(await listVisits(activeOrgId, user.uid, isAdmin, role))
      } finally {
        setLoading(false)
      }
    })()
  }, [user, activeOrgId, isAdmin, role])

  // Lembra a seleção e alinha o toggle em navegação direta (?visita=...).
  useEffect(() => {
    const skipSync = skippingKindSyncRef.current
    skippingKindSyncRef.current = false
    if (!selectedVisit) return
    const nextKind = financeKindFromVisit(selectedVisit)
    rememberSelection(nextKind, selectedVisit.id)
    if (skipSync) return
    if (nextKind !== experienceKind) {
      setExperienceKind(nextKind)
      localStorage.setItem(FINANCE_KIND_KEY, nextKind)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- só reagir à troca de experiência
  }, [selectedVisit?.id])

  // Se a lista carregar depois, reaplica a última seleção do tipo atual.
  useEffect(() => {
    if (visitId || visits.length === 0) return
    const remembered =
      lastByKindRef.current[experienceKind] || readFinanceLastSelected(experienceKind)
    if (!remembered) return
    const match = visits.find(
      (visit) => visit.id === remembered && matchesFinanceExperienceKind(visit, experienceKind),
    )
    if (!match) return
    skippingKindSyncRef.current = true
    setSearchParams({ visita: match.id })
  }, [visits, experienceKind, visitId, setSearchParams])

  const loadItems = useCallback(async () => {
    if (!visitId || !user) {
      setItems([])
      return
    }
    const ownerIdForQuery =
      visits.find((v) => v.id === visitId)?.ownerId ?? user.uid
    try {
      setItems(await listFinanceItems(visitId, ownerIdForQuery, isAdmin))
    } catch (error) {
      console.error(error)
      toast.error('Erro ao carregar financeiro')
    }
  }, [visitId, user, isAdmin, visits])

  useEffect(() => {
    void loadItems()
  }, [loadItems])

  const metrics = useMemo(
    () => ({
      planned: sumPlanned(items),
      contracted: sumContracted(items),
      realized: sumRealized(items),
      pendingApproval: countPendingApproval(items),
      overdueNf: countOverdueNf(items),
      overruns: sumOverruns(items),
    }),
    [items],
  )

  const filteredItems = useMemo(
    () =>
      approvalFilter === 'all'
        ? items
        : items.filter((item) => (item.approvalStatus ?? 'pending') === approvalFilter),
    [items, approvalFilter],
  )

  const changeViewMode = (mode: ViewMode) => {
    setViewMode(mode)
    localStorage.setItem('finance-view-mode', mode)
  }

  const resetNfAttachmentState = () => {
    setPendingNfFile(null)
    setRemovePendingAttachment(false)
    if (nfFileInputRef.current) nfFileInputRef.current.value = ''
  }

  const openCreate = () => {
    setEditing(null)
    resetNfAttachmentState()
    form.reset({
      serviceType: 'terceiro',
      costCategory: 'servicos_terceiros',
      serviceName: '',
      budget1: '',
      budget2: '',
      budget3: '',
      serviceValue: '',
      actualValue: '',
      winningCompany: '',
      nfReceived: false,
      nfPaid: false,
      nfDueDate: '',
    })
    setOpen(true)
  }

  const openEdit = (item: FinanceItem) => {
    setEditing(item)
    resetNfAttachmentState()
    form.reset({
      serviceType: resolveServiceType(item),
      costCategory: item.costCategory ?? (resolveServiceType(item) === 'despesa_tributavel' ? 'despesas_tributaveis' : 'servicos_terceiros'),
      serviceName: item.serviceName,
      budget1: item.budget1 != null ? formatCurrencyNumber(item.budget1) : '',
      budget2: item.budget2 != null ? formatCurrencyNumber(item.budget2) : '',
      budget3: item.budget3 != null ? formatCurrencyNumber(item.budget3) : '',
      serviceValue: item.serviceValue != null ? formatCurrencyNumber(item.serviceValue) : '',
      actualValue: item.actualValue != null ? formatCurrencyNumber(item.actualValue) : '',
      winningCompany: item.winningCompany ?? '',
      nfReceived: item.nfReceived,
      nfPaid: item.nfPaid === true,
      nfDueDate: item.nfDueDate ?? '',
    })
    setOpen(true)
  }

  const handleDeleteConfirm = () => {
    void deleteDialog.confirm(async (item) => {
      if (!user) return
      await deleteFinanceItem(item.id, user.uid)
      toastMovedToTrash()
      await loadItems()
    })
  }

  const registerApprovalTrail = async (
    item: FinanceItem,
    status: Exclude<FinanceApprovalStatus, 'pending'>,
    reason?: string,
  ) => {
    if (!user) return
    const approved = status === 'approved'
    try {
      await writeActivityLog({
        entityType: 'financeItem',
        entityId: item.id,
        visitId: item.visitId,
        action: approved ? 'finance_approved' : 'finance_rejected',
        changes: {
          approvalStatus: { from: item.approvalStatus ?? 'pending', to: status },
        },
        summary: approved
          ? `Aprovou "${item.serviceName}"`
          : `Rejeitou "${item.serviceName}"${reason ? ` — ${reason}` : ''}`,
        actorId: user.uid,
        actorName: profile?.name,
      })
    } catch (error) {
      console.warn('Failed to write finance approval activity log', error)
    }

    const visit = visits.find((v) => v.id === item.visitId)
    if (!visit) return
    try {
      await notifyVisitStakeholders(visit, {
        type: 'finance_approval',
        title: approved ? 'Linha financeira aprovada' : 'Linha financeira rejeitada',
        body: approved
          ? `"${item.serviceName}" foi aprovada`
          : `"${item.serviceName}" foi rejeitada${reason ? `: ${reason}` : ''}`,
        visitId: item.visitId,
        entityId: item.id,
        href: `/financeiro?visita=${item.visitId}`,
        actorId: user.uid,
        actorName: profile?.name,
      })
    } catch (error) {
      console.warn('Failed to send finance_approval notification', error)
    }
  }

  const handleApprove = async (item: FinanceItem) => {
    if (!user) return
    setApprovingId(item.id)
    try {
      await setFinanceApproval(item.id, {
        approvalStatus: 'approved',
        approvedBy: user.uid,
        approvedByName: profile?.name,
      })
      await registerApprovalTrail(item, 'approved')
      toast.success('Linha aprovada')
      setViewingItem(null)
      await loadItems()
    } catch (error) {
      console.error(error)
      toast.error('Não foi possível aprovar a linha')
    } finally {
      setApprovingId(null)
    }
  }

  const handleReject = async () => {
    if (!user || !rejectDialog) return
    const { item } = rejectDialog
    const reason = rejectDialog.reason.trim()
    if (!reason) {
      toast.error('Informe o motivo da rejeição')
      return
    }
    setApprovingId(item.id)
    try {
      await setFinanceApproval(item.id, {
        approvalStatus: 'rejected',
        approvedBy: user.uid,
        approvedByName: profile?.name,
        rejectionReason: reason,
      })
      await registerApprovalTrail(item, 'rejected', reason)
      toast.success('Linha rejeitada')
      setRejectDialog(null)
      setViewingItem(null)
      await loadItems()
    } catch (error) {
      console.error(error)
      toast.error('Não foi possível rejeitar a linha')
    } finally {
      setApprovingId(null)
    }
  }

  const approvalActions = (item: FinanceItem, layout: 'row' | 'stack' = 'row') => {
    if (!canApprove || (item.approvalStatus ?? 'pending') !== 'pending') return null
    return (
      <div className={layout === 'stack' ? 'flex flex-1 gap-2' : 'flex items-center gap-1'}>
        <Button
          size="sm"
          variant="outline"
          className={`gap-1 text-success ${layout === 'stack' ? 'flex-1' : ''}`}
          disabled={approvingId === item.id}
          onClick={() => void handleApprove(item)}
        >
          {approvingId === item.id ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Check className="h-3.5 w-3.5" />
          )}
          Aprovar
        </Button>
        <Button
          size="sm"
          variant="outline"
          className={`gap-1 text-destructive ${layout === 'stack' ? 'flex-1' : ''}`}
          disabled={approvingId === item.id}
          onClick={() => setRejectDialog({ item, reason: '' })}
        >
          <X className="h-3.5 w-3.5" />
          Rejeitar
        </Button>
      </div>
    )
  }

  const onSubmit = form.handleSubmit(async (values) => {
    if (!user || !visitId) return
    setSaving(true)
    const taxable = values.serviceType === 'despesa_tributavel'
    const payload = {
      serviceType: values.serviceType,
      costCategory: values.costCategory,
      serviceName: values.serviceName,
      budget1: taxable ? undefined : parseCurrencyInput(values.budget1),
      budget2: taxable ? undefined : parseCurrencyInput(values.budget2),
      budget3: taxable ? undefined : parseCurrencyInput(values.budget3),
      serviceValue: parseCurrencyInput(values.serviceValue),
      actualValue: parseCurrencyInput(values.actualValue),
      winningCompany: values.winningCompany,
      nfReceived: values.nfPaid === true ? true : values.nfReceived,
      nfPaid: values.nfPaid === true,
      nfDueDate: values.nfDueDate || undefined,
    }
    try {
      let itemId = editing?.id

      if (editing) {
        await updateFinanceItem(editing.id, {
          ...payload,
          budget1: payload.budget1 ?? null,
          budget2: payload.budget2 ?? null,
          budget3: payload.budget3 ?? null,
        })
        itemId = editing.id
      } else {
        itemId = await createFinanceItem(user.uid, {
          visitId,
          ...payload,
          approvalStatus: 'pending',
        })
      }

      if (itemId) {
        if (removePendingAttachment && editing?.attachmentPath) {
          await removeFinanceAttachment(editing)
        }
        if (payload.nfReceived && pendingNfFile) {
          await uploadFinanceAttachment(
            {
            ...(editing ?? {
              id: itemId,
              visitId,
              serviceName: payload.serviceName,
              nfReceived: payload.nfReceived,
              approvalStatus: 'pending' as const,
              ownerId: user.uid,
            }),
              id: itemId,
              visitId,
              serviceName: payload.serviceName,
              nfReceived: payload.nfReceived,
            },
            pendingNfFile,
          )
        }
      }

      const visit = visits.find((v) => v.id === visitId)
      const nfDueDateSet = Boolean(payload.nfDueDate)
      const nfDueDateChanged =
        nfDueDateSet && payload.nfDueDate !== (editing?.nfDueDate ?? undefined)
      if (visit && nfDueDateSet && !payload.nfPaid && !payload.nfReceived && nfDueDateChanged) {
        try {
          await notifyVisitStakeholders(visit, {
            type: 'finance_nf_due',
            title: 'NF com vencimento definido',
            body: `"${payload.serviceName}" — vencimento em ${payload.nfDueDate}`,
            visitId,
            href: `/financeiro?visita=${visitId}`,
            actorId: user.uid,
            actorName: profile?.name,
          })
        } catch (error) {
          console.warn('Failed to send finance_nf_due notification', error)
        }
      }

      toast.success(editing ? 'Linha atualizada' : 'Linha adicionada')

      setOpen(false)
      setEditing(null)
      resetNfAttachmentState()
      form.reset({
        serviceType: 'terceiro',
        serviceName: '',
        budget1: '',
        budget2: '',
        budget3: '',
        serviceValue: '',
        actualValue: '',
        winningCompany: '',
        nfReceived: false,
        nfPaid: false,
        nfDueDate: '',
      })
      await loadItems()
    } catch (error) {
      console.error(error)
      toast.error('Não foi possível salvar')
    } finally {
      setSaving(false)
    }
  })

  return (
    <div>
      <PageHeader
        title="Financeiro"
        description={`Controle de gastos e status financeiro por ${experienceNoun}`}
        actions={
          <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
            <div className="space-y-1">
              <Label className="text-xs">
                {experienceKind === 'eventos' ? 'Evento' : 'Visita'}
              </Label>
              <AppSelect
                searchable
                value={visitId || '_unset'}
                onValueChange={(value) => {
                  if (value === '_unset') {
                    rememberSelection(experienceKind, '')
                    setSearchParams({})
                    return
                  }
                  rememberSelection(experienceKind, value)
                  setSearchParams({ visita: value })
                }}
                placeholder={`Selecione ${experienceKind === 'eventos' ? 'um evento' : 'uma visita'}`}
                emptyMessage={
                  experienceKind === 'eventos'
                    ? 'Nenhum evento cadastrado ainda.'
                    : 'Nenhuma visita cadastrada ainda.'
                }
                searchPlaceholder={
                  experienceKind === 'eventos' ? 'Buscar evento…' : 'Buscar visita…'
                }
                triggerClassName="w-full sm:w-72"
                leadingOption={{
                  value: '_unset',
                  label:
                    experienceKind === 'eventos'
                      ? 'Selecione um evento'
                      : 'Selecione uma visita',
                }}
                options={filteredVisits.map((visit) => ({
                  value: visit.id,
                  label: visit.title,
                  searchLabel: visit.title,
                }))}
              />
            </div>
            <Button
              className="font-semibold"
              disabled={!visitId || !canWrite}
              onClick={openCreate}
            >
              <Plus className="h-4 w-4" />
              Nova linha
            </Button>
          </div>
        }
      />

      <div
        className="mb-4 inline-flex w-fit items-center gap-1 rounded-lg border bg-card p-1"
        role="tablist"
        aria-label="Tipo de experiência"
        hidden={!orgModules.both}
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

      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {([
          {
            label: 'Soma prevista',
            value: formatCurrency(metrics.planned),
            hint: 'Menor orçamento (serviços de terceiro)',
          },
          {
            label: 'Soma contratada',
            value: formatCurrency(metrics.contracted),
            hint: 'Valor do serviço fechado',
          },
          {
            label: 'Soma realizada',
            value: formatCurrency(metrics.realized),
            hint: 'Valores pagos ou com NF recebida',
          },
          {
            label: 'Pendentes de aprovação',
            value: String(metrics.pendingApproval),
            hint: 'Linhas aguardando decisão',
            tone: metrics.pendingApproval > 0 ? 'text-warning' : undefined,
          },
          {
            label: 'NFs vencidas',
            value: String(metrics.overdueNf),
            hint: 'Vencimento passado sem recebimento',
            tone: metrics.overdueNf > 0 ? 'text-destructive' : undefined,
          },
          {
            label: 'Estouro acumulado',
            value: formatCurrency(metrics.overruns),
            hint: 'Realizado acima do contratado',
            tone: metrics.overruns > 0 ? 'text-destructive' : undefined,
          },
        ] as { label: string; value: string; hint: string; tone?: string }[]).map((metric) => (
          <Card key={metric.label}>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">
                {metric.label}
              </CardTitle>
            </CardHeader>
            <CardContent>
              <p className={`text-2xl font-semibold ${metric.tone ?? ''}`}>{metric.value}</p>
              <p className="mt-1 text-xs text-muted-foreground">{metric.hint}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5">
            <Select
              value={approvalFilter}
              onValueChange={(value) => setApprovalFilter(value as ApprovalFilter)}
            >
              <SelectTrigger className="w-44" aria-label="Filtrar por aprovação">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todas as aprovações</SelectItem>
                <SelectItem value="pending">Pendentes</SelectItem>
                <SelectItem value="approved">Aprovadas</SelectItem>
                <SelectItem value="rejected">Rejeitadas</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="flex items-center gap-1 rounded-lg border bg-muted/30 p-1" aria-label="Modo de visualização">
            {([
              { value: 'table', label: 'Tabela', icon: List },
              { value: 'cards', label: 'Cards', icon: LayoutGrid },
              { value: 'invoice', label: 'Por nota fiscal', icon: Columns3 },
            ] as const).map(({ value, label, icon: Icon }) => (
              <Button key={value} type="button" variant={viewMode === value ? 'secondary' : 'ghost'} size="sm" className="gap-2" onClick={() => changeViewMode(value)} aria-pressed={viewMode === value}>
                <Icon className="h-4 w-4" />
                <span className="hidden sm:inline">{label}</span>
              </Button>
            ))}
          </div>
        </div>
        <p className="text-sm text-muted-foreground sm:text-right">
          {filteredItems.length} {filteredItems.length === 1 ? 'lançamento' : 'lançamentos'}
          {approvalFilter !== 'all' ? ` de ${items.length}` : ''}
        </p>
      </div>

      <Card className={viewMode === 'invoice' ? 'border-0 bg-transparent shadow-none' : undefined}>
        <CardHeader>
          <CardTitle className="text-base">
            Planilha de status financeiro
            {selectedVisit ? ` — ${selectedVisit.title}` : ''}
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {loading ? (
            <div className="p-4">
              <Skeleton className="h-40 w-full" />
            </div>
          ) : !visitId ? (
            <p className="p-6 text-sm text-muted-foreground">
              Selecione {experienceKind === 'eventos' ? 'um evento' : 'uma visita'} para visualizar
              a planilha.
            </p>
          ) : items.length === 0 ? (
            <p className="p-6 text-sm text-muted-foreground">
              Nenhum item. Clique em &quot;Nova linha&quot; para adicionar.
            </p>
          ) : filteredItems.length === 0 ? (
            <p className="p-6 text-sm text-muted-foreground">
              Nenhum lançamento com o status de aprovação selecionado.
            </p>
          ) : viewMode === 'cards' ? (
            <div className="grid gap-4 p-4 sm:grid-cols-2 xl:grid-cols-3">
              {filteredItems.map((item) => (
                <article key={item.id} className="flex min-h-64 flex-col rounded-xl border border-border/70 bg-card p-5 transition-all hover:-translate-y-0.5 hover:border-primary/30 hover:shadow-md">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary"><ReceiptText className="h-5 w-5" /></div>
                    <div className="flex flex-wrap items-center justify-end gap-1.5">
                      <ApprovalBadge item={item} />
                      <span
                        className={
                          item.nfPaid
                            ? 'rounded-full bg-emerald-500/10 px-2.5 py-1 text-xs font-medium text-emerald-700 dark:text-emerald-400'
                            : item.nfReceived
                              ? 'rounded-full bg-sky-500/10 px-2.5 py-1 text-xs font-medium text-sky-700 dark:text-sky-400'
                              : 'rounded-full bg-amber-500/10 px-2.5 py-1 text-xs font-medium text-amber-700 dark:text-amber-400'
                        }
                      >
                        {item.nfPaid ? 'NF paga' : item.nfReceived ? 'NF recebida' : 'NF pendente'}
                      </span>
                    </div>
                  </div>
                  <h2 className="mt-4 line-clamp-2 font-semibold">{item.serviceName}</h2>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {SERVICE_TYPE_LABEL[resolveServiceType(item)]}
                  </p>
                  <p className="mt-1 text-2xl font-semibold text-primary">{formatCurrency(item.serviceValue)}</p>
                  <div className="mt-4 space-y-2 text-sm text-muted-foreground">
                    <div className="flex items-center gap-2"><Building2 className="h-4 w-4" />{item.winningCompany || 'Empresa não informada'}</div>
                    <div className="flex items-center gap-2"><CalendarDays className="h-4 w-4" />Vencimento: {formatDate(item.nfDueDate)}</div>
                    {!isTaxableExpense(item) ? (
                      <div className="flex items-center gap-2">Desvio vs previsto: <DeviationLabel item={item} /></div>
                    ) : null}
                    {item.attachmentName ? <div className="flex items-center gap-2"><Paperclip className="h-4 w-4" /><span className="truncate">{item.attachmentName}</span></div> : null}
                  </div>
                  <div className="mt-3"><PendingTags item={item} /></div>
                  <div className="mt-4 border-t pt-4">
                    <BudgetComparison item={item} showCompany={false} />
                  </div>
                  <div className="mt-4 border-t pt-4">
                    <FinanceFiles item={item} canWrite={canWrite} onChanged={loadItems} />
                  </div>
                  {canApprove && (item.approvalStatus ?? 'pending') === 'pending' ? (
                    <div className="mt-4 border-t pt-4">{approvalActions(item, 'stack')}</div>
                  ) : null}
                  {canWrite ? (
                    <div className="mt-auto flex gap-2 pt-5">
                      <Button size="sm" variant="outline" className="flex-1" onClick={() => openEdit(item)}>Editar</Button>
                      <Button size="sm" variant="destructive" onClick={() => deleteDialog.requestDelete({ id: item.id, name: item.serviceName })}><Trash2 className="h-4 w-4" /><span className="sr-only">Excluir</span></Button>
                    </div>
                  ) : null}
                </article>
              ))}
            </div>
          ) : viewMode === 'invoice' ? (
            <div className="grid gap-4 lg:grid-cols-3">
              {([
                {
                  key: 'pending' as const,
                  title: 'Notas pendentes',
                  icon: ReceiptText,
                  tone: 'text-amber-600',
                  match: (item: FinanceItem) => !item.nfReceived && item.nfPaid !== true,
                },
                {
                  key: 'received' as const,
                  title: 'Notas recebidas',
                  icon: CheckCircle2,
                  tone: 'text-sky-600',
                  match: (item: FinanceItem) => item.nfReceived && item.nfPaid !== true,
                },
                {
                  key: 'paid' as const,
                  title: 'Notas pagas',
                  icon: CheckCircle2,
                  tone: 'text-emerald-600',
                  match: (item: FinanceItem) => item.nfPaid === true,
                },
              ] as const).map((group) => {
                const groupItems = filteredItems.filter((item) => group.match(item))
                const subtotal = groupItems.reduce((sum, item) => sum + (item.serviceValue ?? 0), 0)
                const Icon = group.icon
                return (
                  <section key={group.key} className="rounded-xl border bg-muted/20 p-3">
                    <header className="mb-3 flex items-start justify-between gap-3 px-1">
                      <div className="flex items-center gap-2"><Icon className={`h-4 w-4 ${group.tone}`} /><div><h2 className="text-sm font-semibold">{group.title}</h2><p className="text-xs text-muted-foreground">{formatCurrency(subtotal)}</p></div></div>
                      <span className="rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">{groupItems.length}</span>
                    </header>
                    <div className="space-y-3">
                      {groupItems.length === 0 ? <div className="rounded-lg border border-dashed p-6 text-center text-xs text-muted-foreground">Nenhum lançamento</div> : groupItems.map((item) => (
                        <article key={item.id} className="rounded-lg border bg-card p-4 shadow-sm transition-all hover:border-primary/30 hover:shadow-md">
                          <div className="flex items-start justify-between gap-3"><div className="min-w-0"><p className="truncate text-sm font-medium">{item.serviceName}</p><p className="mt-1 truncate text-xs text-muted-foreground">{item.winningCompany || 'Empresa não informada'}</p></div><p className="shrink-0 text-sm font-semibold">{formatCurrency(item.serviceValue)}</p></div>
                          <div className="mt-2 flex flex-wrap items-center gap-2">
                            <Badge variant="secondary">{SERVICE_TYPE_LABEL[resolveServiceType(item)]}</Badge>
                            <ApprovalBadge item={item} />
                            {!isTaxableExpense(item) ? (
                              <span className="text-xs text-muted-foreground">Desvio: <DeviationLabel item={item} className="text-xs" /></span>
                            ) : null}
                          </div>
                          <div className="mt-3 border-t pt-3">
                            <FinanceFiles item={item} canWrite={canWrite} onChanged={loadItems} />
                          </div>
                          {canApprove && (item.approvalStatus ?? 'pending') === 'pending' ? (
                            <div className="mt-3 border-t pt-3">{approvalActions(item)}</div>
                          ) : null}
                          <div className="mt-3 flex items-center justify-between gap-2 border-t pt-3"><span className="text-xs text-muted-foreground">Vencimento: {formatDate(item.nfDueDate)}</span>{canWrite ? <Button size="sm" variant="ghost" className="h-7" onClick={() => openEdit(item)}>Editar</Button> : null}</div>
                        </article>
                      ))}
                    </div>
                  </section>
                )
              })}
            </div>
          ) : (
            <>
            <div className="space-y-3 p-4 md:hidden">
              {filteredItems.map((item) => (
                <div key={item.id} className="rounded-lg border border-border p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-medium">{item.serviceName}</p>
                      <p className="text-xs text-muted-foreground">
                        {SERVICE_TYPE_LABEL[resolveServiceType(item)]}
                      </p>
                    </div>
                    <ApprovalBadge item={item} />
                  </div>
                  <p className="mt-1 text-lg font-semibold">
                    {formatCurrency(item.serviceValue)}
                  </p>
                  <div className="mt-2 space-y-1 text-sm text-muted-foreground">
                    <p>Empresa: {item.winningCompany || '—'}</p>
                    <p>
                      NF:{' '}
                      {item.nfPaid ? 'Paga' : item.nfReceived ? 'Recebida' : 'Pendente'}
                    </p>
                    <p>Vencimento: {formatDate(item.nfDueDate)}</p>
                    <p>
                      Realizado:{' '}
                      {getRealizedValue(item) != null
                        ? formatCurrency(getRealizedValue(item))
                        : '—'}
                    </p>
                    {!isTaxableExpense(item) ? (
                      <p className="flex items-center gap-1">
                        Desvio vs previsto: <DeviationLabel item={item} />
                      </p>
                    ) : null}
                    {item.attachmentName ? (
                      <p>Comprovante: {item.attachmentName}</p>
                    ) : null}
                  </div>
                  <div className="mt-2"><PendingTags item={item} /></div>
                  <div className="mt-4 border-t pt-4">
                    <BudgetComparison item={item} showCompany={false} />
                  </div>
                  <div className="mt-4 border-t pt-4">
                    <FinanceFiles item={item} canWrite={canWrite} onChanged={loadItems} />
                  </div>
                  {canApprove && (item.approvalStatus ?? 'pending') === 'pending' ? (
                    <div className="mt-3 border-t pt-3">{approvalActions(item, 'stack')}</div>
                  ) : null}
                  {canWrite ? (
                    <div className="mt-3 flex flex-wrap gap-2">
                      <Button size="sm" variant="outline" onClick={() => openEdit(item)}>
                        Editar
                      </Button>
                      <Button
                        size="sm"
                        variant="destructive"
                        onClick={() =>
                          deleteDialog.requestDelete({ id: item.id, name: item.serviceName })
                        }
                      >
                        Excluir
                      </Button>
                    </div>
                  ) : null}
                </div>
              ))}
            </div>
            <div className="w-full overflow-x-auto md:block hidden">
              <table className="min-w-full text-sm">
                <thead className="border-y bg-muted/40 text-left text-muted-foreground">
                  <tr>
                    <th className="whitespace-nowrap px-4 py-3 font-medium">Tipo</th>
                    <th className="whitespace-nowrap px-4 py-3 font-medium">Serviços contratados</th>
                    <th className="whitespace-nowrap px-4 py-3 font-medium">Primeiro orçamento</th>
                    <th className="whitespace-nowrap px-4 py-3 font-medium">Segundo orçamento</th>
                    <th className="whitespace-nowrap px-4 py-3 font-medium">Terceiro orçamento</th>
                    <th className="whitespace-nowrap px-4 py-3 font-medium">Valor do serviço</th>
                    <th className="whitespace-nowrap px-4 py-3 font-medium">Valor realizado</th>
                    <th className="whitespace-nowrap px-4 py-3 font-medium">Desvio vs previsto</th>
                    <th className="whitespace-nowrap px-4 py-3 font-medium">Empresa vencedora</th>
                    <th className="whitespace-nowrap px-4 py-3 font-medium">Aprovação</th>
                    <th className="whitespace-nowrap px-4 py-3 font-medium">Status da NF</th>
                    <th className="whitespace-nowrap px-4 py-3 font-medium">
                      Vencimento do pagamento da nota fiscal
                    </th>
                    <th className="whitespace-nowrap px-4 py-3 font-medium">Arquivos</th>
                    <th className="whitespace-nowrap px-4 py-3 text-center font-medium">Ações</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredItems.map((item) => {
                    const taxable = isTaxableExpense(item)
                    return (
                    <tr
                      key={item.id}
                      className="cursor-pointer border-b last:border-0 hover:bg-muted/30"
                      onClick={() => setViewingItem(item)}
                    >
                      <td className="whitespace-nowrap px-4 py-3">
                        <Badge variant="secondary" className="font-normal">
                          {SERVICE_TYPE_LABEL[resolveServiceType(item)]}
                        </Badge>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 font-medium">{item.serviceName}</td>
                      <td className="whitespace-nowrap px-4 py-3">
                        {taxable ? '—' : formatCurrency(item.budget1)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        {taxable ? '—' : formatCurrency(item.budget2)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        {taxable ? '—' : formatCurrency(item.budget3)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">{formatCurrency(item.serviceValue)}</td>
                      <td className="whitespace-nowrap px-4 py-3">
                        {getRealizedValue(item) != null
                          ? formatCurrency(getRealizedValue(item))
                          : '—'}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        {taxable ? '—' : <DeviationLabel item={item} />}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">{item.winningCompany || '—'}</td>
                      <td className="whitespace-nowrap px-4 py-3">
                        <ApprovalBadge item={item} />
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        {item.nfPaid ? 'Paga' : item.nfReceived ? 'Recebida' : 'Pendente'}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">{formatDate(item.nfDueDate)}</td>
                      <td className="px-4 py-3 align-top" onClick={(e) => e.stopPropagation()}>
                        <FinanceFiles item={item} canWrite={canWrite} onChanged={loadItems} />
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-center" onClick={(e) => e.stopPropagation()}>
                        {(canApprove && (item.approvalStatus ?? 'pending') === 'pending') ||
                        canWrite ? (
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                className="h-8 w-8 text-muted-foreground hover:text-foreground"
                                aria-label="Ações da linha"
                                disabled={approvingId === item.id}
                              >
                                {approvingId === item.id ? (
                                  <Loader2 className="h-4 w-4 animate-spin" />
                                ) : (
                                  <MoreVertical className="h-4 w-4" />
                                )}
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                              {canApprove && (item.approvalStatus ?? 'pending') === 'pending' ? (
                                <>
                                  <DropdownMenuItem onClick={() => void handleApprove(item)}>
                                    <Check className="mr-2 h-3.5 w-3.5 text-success" />
                                    Aprovar
                                  </DropdownMenuItem>
                                  <DropdownMenuItem
                                    onClick={() => setRejectDialog({ item, reason: '' })}
                                  >
                                    <X className="mr-2 h-3.5 w-3.5 text-destructive" />
                                    Rejeitar
                                  </DropdownMenuItem>
                                </>
                              ) : null}
                              {canWrite ? (
                                <>
                                  <DropdownMenuItem onClick={() => openEdit(item)}>
                                    <Pencil className="mr-2 h-3.5 w-3.5" />
                                    Editar
                                  </DropdownMenuItem>
                                  <DropdownMenuItem
                                    className="text-destructive focus:text-destructive"
                                    onClick={() =>
                                      deleteDialog.requestDelete({
                                        id: item.id,
                                        name: item.serviceName,
                                      })
                                    }
                                  >
                                    <Trash2 className="mr-2 h-3.5 w-3.5" />
                                    Excluir
                                  </DropdownMenuItem>
                                </>
                              ) : null}
                            </DropdownMenuContent>
                          </DropdownMenu>
                        ) : (
                          <span className="text-xs text-muted-foreground">—</span>
                        )}
                      </td>
                    </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
            </>
          )}
        </CardContent>
      </Card>

      <Dialog
        open={open}
        onOpenChange={(value) => {
          setOpen(value)
          if (!value) {
            setEditing(null)
            resetNfAttachmentState()
          }
        }}
      >
        <DialogContent className="max-h-[90vh] overflow-y-auto overflow-x-hidden sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>{editing ? 'Editar linha financeira' : 'Nova linha financeira'}</DialogTitle>
          </DialogHeader>
          <form onSubmit={onSubmit} className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label>Tipo de Serviço *</Label>
              <Select
                value={watchedServiceType}
                onValueChange={(value) => {
                  const next = value as FinanceServiceType
                  form.setValue('serviceType', next, { shouldDirty: true, shouldValidate: true })
                  if (next === 'despesa_tributavel') {
                    form.setValue('budget1', '')
                    form.setValue('budget2', '')
                    form.setValue('budget3', '')
                    form.setValue('costCategory', 'despesas_tributaveis')
                  } else if (form.watch('costCategory') === 'despesas_tributaveis') {
                    form.setValue('costCategory', 'servicos_terceiros')
                  }
                }}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Selecione o tipo" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="terceiro">{SERVICE_TYPE_LABEL.terceiro}</SelectItem>
                  <SelectItem value="despesa_tributavel">
                    {SERVICE_TYPE_LABEL.despesa_tributavel}
                  </SelectItem>
                </SelectContent>
              </Select>
              {formIsTaxable ? (
                <p className="text-xs text-muted-foreground">
                  Despesas como Uber, alimentação ou táxi — sem orçamento; anexe o recibo ou NF
                  direto.
                </p>
              ) : null}
            </div>
            <div className="space-y-2">
              <Label>Categoria (relatórios de receita)</Label>
              <Select
                value={form.watch('costCategory') ?? 'servicos_terceiros'}
                onValueChange={(value) =>
                  form.setValue('costCategory', value as FinanceCostCategory, {
                    shouldDirty: true,
                  })
                }
              >
                <SelectTrigger>
                  <SelectValue placeholder="Categoria" />
                </SelectTrigger>
                <SelectContent>
                  {ALL_COST_CATEGORIES.map((key) => (
                    <SelectItem key={key} value={key}>
                      {FINANCE_COST_CATEGORY_LABEL[key]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2 sm:col-span-2">
              <Label>Serviço *</Label>
              <Input {...form.register('serviceName')} />
            </div>
            {!formIsTaxable ? (
              <div className="grid gap-4 sm:col-span-2 sm:grid-cols-3">
                <div className="space-y-2">
                  <Label>Orçamento 1</Label>
                  <Input
                    inputMode="decimal"
                    placeholder="0,00"
                    value={form.watch('budget1')}
                    onChange={(e) => handleBudgetInput('budget1', e.target.value)}
                  />
                </div>
                <div className="space-y-2">
                  <Label>Orçamento 2</Label>
                  <Input
                    inputMode="decimal"
                    placeholder="0,00"
                    value={form.watch('budget2')}
                    onChange={(e) => handleBudgetInput('budget2', e.target.value)}
                  />
                </div>
                <div className="space-y-2">
                  <Label>Orçamento 3</Label>
                  <Input
                    inputMode="decimal"
                    placeholder="0,00"
                    value={form.watch('budget3')}
                    onChange={(e) => handleBudgetInput('budget3', e.target.value)}
                  />
                </div>
              </div>
            ) : null}
            <div className="space-y-2">
              <Label>Valor do serviço</Label>
              <Input
                inputMode="decimal"
                placeholder="0,00"
                value={form.watch('serviceValue')}
                onChange={(e) => setServiceValueSynced(formatCurrencyInput(e.target.value))}
              />
              {!formIsTaxable ? (
                <p className="text-xs text-muted-foreground">
                  Preenchido com o menor orçamento; pode ser ajustado.
                </p>
              ) : null}
            </div>
            <div className="space-y-2">
              <Label>Valor realizado / pago</Label>
              <Input
                inputMode="decimal"
                placeholder="0,00"
                value={form.watch('actualValue')}
                onChange={(e) => {
                  form.setValue('actualValue', formatCurrencyInput(e.target.value), {
                    shouldDirty: true,
                  })
                }}
              />
              <p className="text-xs text-muted-foreground">
                Igual ao valor do serviço até ser editado.
              </p>
            </div>
            <div className="space-y-2">
              <Label>Empresa vencedora</Label>
              <Input {...form.register('winningCompany')} />
            </div>
            <div className="space-y-2">
              <Label>Venc. pagamento NF</Label>
              <Input type="date" {...form.register('nfDueDate')} />
            </div>
            <label className="flex items-center gap-2 sm:col-span-2 text-sm">
              <Checkbox
                checked={form.watch('nfReceived')}
                onCheckedChange={(checked) => {
                  const received = checked === true
                  form.setValue('nfReceived', received)
                  if (!received) {
                    form.setValue('nfPaid', false)
                    setPendingNfFile(null)
                    setRemovePendingAttachment(false)
                    if (nfFileInputRef.current) nfFileInputRef.current.value = ''
                  }
                }}
              />
              {formIsTaxable ? 'Recibo / NF recebido' : 'NF recebida'}
            </label>
            <label className="flex items-center gap-2 sm:col-span-2 text-sm">
              <Checkbox
                checked={form.watch('nfPaid') === true}
                onCheckedChange={(checked) => {
                  const paid = checked === true
                  form.setValue('nfPaid', paid)
                  if (paid) form.setValue('nfReceived', true)
                }}
              />
              NF paga
            </label>
            {form.watch('nfReceived') ? (
            <div className="space-y-2 sm:col-span-2">
              <Label>{formIsTaxable ? 'Arquivo do recibo ou NF (opcional)' : 'Arquivo da NF (opcional)'}</Label>
              <p className="text-xs text-muted-foreground">
                Envie em PDF, JPG ou PNG. Máximo 10 MB.
              </p>
              {editing?.attachmentPath && !removePendingAttachment && !pendingNfFile ? (
                <div className="flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-sm">
                  <span className="min-w-0 truncate">{editing.attachmentName}</span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setRemovePendingAttachment(true)}
                  >
                    Remover
                  </Button>
                </div>
              ) : (
                <div className="space-y-2">
                  <label className="inline-flex cursor-pointer items-center justify-center rounded-lg border border-[#f0c27a] bg-[#fff3e0] px-4 py-2 text-sm font-medium text-[#a65f00] transition-colors hover:bg-[#ffe8c7]">
                    <input
                      ref={nfFileInputRef}
                      type="file"
                      accept=".pdf,.jpg,.jpeg,.png,.webp"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0] ?? null
                        setPendingNfFile(file)
                        if (file) setRemovePendingAttachment(false)
                      }}
                    />
                    Escolher arquivo
                  </label>
                  {pendingNfFile ? (
                    <div className="flex cursor-default items-center justify-between gap-2 rounded-lg border bg-muted/30 px-3 py-2 text-sm">
                      <span className="min-w-0 truncate">{pendingNfFile.name}</span>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          setPendingNfFile(null)
                          if (nfFileInputRef.current) nfFileInputRef.current.value = ''
                        }}
                      >
                        Remover
                      </Button>
                    </div>
                  ) : null}
                </div>
              )}
            </div>
            ) : null}
            <div className="flex justify-end gap-2 sm:col-span-2">
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                Cancelar
              </Button>
              <Button type="submit" disabled={saving}>
                {saving ? 'Salvando...' : 'Salvar'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={!!viewingItem} onOpenChange={(value) => !value && setViewingItem(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{viewingItem?.serviceName}</DialogTitle>
          </DialogHeader>
          {viewingItem ? (
            <div className="grid gap-3 text-sm sm:grid-cols-2">
              <div className="sm:col-span-2">
                <Badge variant="secondary">
                  {SERVICE_TYPE_LABEL[resolveServiceType(viewingItem)]}
                </Badge>
              </div>
              <div className="sm:col-span-2">
                <p className="mb-2 text-muted-foreground">
                  {isTaxableExpense(viewingItem)
                    ? 'Valores da despesa'
                    : 'Comparativo de orçamentos'}
                </p>
                <BudgetComparison item={viewingItem} />
              </div>
              <div className="sm:col-span-2 flex flex-wrap items-center gap-2 border-t pt-3">
                <ApprovalBadge item={viewingItem} />
                <PendingTags item={viewingItem} />
              </div>
              {viewingItem.approvalStatus === 'approved' && viewingItem.approvedByName ? (
                <p className="sm:col-span-2 text-xs text-muted-foreground">
                  Aprovado por {viewingItem.approvedByName}
                  {viewingItem.approvedAt ? ` em ${formatDate(viewingItem.approvedAt)}` : ''}
                </p>
              ) : null}
              {viewingItem.approvalStatus === 'rejected' && viewingItem.rejectionReason ? (
                <p className="sm:col-span-2 text-xs text-destructive">
                  Motivo da rejeição: {viewingItem.rejectionReason}
                </p>
              ) : null}
              <div>
                <p className="text-muted-foreground">Status da NF</p>
                <p className="font-medium">
                  {viewingItem.nfPaid
                    ? 'Paga'
                    : viewingItem.nfReceived
                      ? 'Recebida'
                      : 'Pendente'}
                </p>
              </div>
              <div>
                <p className="text-muted-foreground">Vencimento do pagamento da NF</p>
                <p className="font-medium">{formatDate(viewingItem.nfDueDate)}</p>
              </div>
              <div className="sm:col-span-2 border-t pt-3">
                <p className="mb-2 text-muted-foreground">Arquivos</p>
                <FinanceFiles item={viewingItem} canWrite={canWrite} onChanged={loadItems} />
              </div>
              {canApprove && (viewingItem.approvalStatus ?? 'pending') === 'pending' ? (
                <div className="sm:col-span-2 border-t pt-3">{approvalActions(viewingItem)}</div>
              ) : null}
              <div className="flex justify-end gap-2 sm:col-span-2">
                <Button type="button" variant="outline" onClick={() => setViewingItem(null)}>
                  Fechar
                </Button>
                {canWrite ? (
                  <Button
                    type="button"
                    onClick={() => {
                      const item = viewingItem
                      setViewingItem(null)
                      if (item) openEdit(item)
                    }}
                  >
                    Editar
                  </Button>
                ) : null}
              </div>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>

      <Dialog
        open={!!rejectDialog}
        onOpenChange={(value) => {
          if (!value) setRejectDialog(null)
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Rejeitar linha financeira</DialogTitle>
          </DialogHeader>
          {rejectDialog ? (
            <div className="space-y-4">
              <p className="text-sm text-muted-foreground">
                Informe o motivo da rejeição de &quot;{rejectDialog.item.serviceName}&quot;. Os
                envolvidos na visita serão notificados.
              </p>
              <div className="space-y-2">
                <Label>Motivo *</Label>
                <Textarea
                  value={rejectDialog.reason}
                  placeholder="Ex.: valor acima do previsto, falta de orçamento comparativo..."
                  onChange={(event) =>
                    setRejectDialog((current) =>
                      current ? { ...current, reason: event.target.value } : current,
                    )
                  }
                />
              </div>
              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={() => setRejectDialog(null)}>
                  Cancelar
                </Button>
                <Button
                  type="button"
                  variant="destructive"
                  disabled={
                    !rejectDialog.reason.trim() || approvingId === rejectDialog.item.id
                  }
                  onClick={() => void handleReject()}
                >
                  {approvingId === rejectDialog.item.id ? 'Rejeitando...' : 'Rejeitar'}
                </Button>
              </div>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>

      <ConfirmDeleteDialog
        open={deleteDialog.open}
        onOpenChange={deleteDialog.handleOpenChange}
        itemName={deleteDialog.target?.name}
        loading={deleteDialog.loading}
        onConfirm={handleDeleteConfirm}
      />
    </div>
  )
}
