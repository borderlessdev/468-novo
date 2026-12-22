import { useCallback, useEffect, useMemo, useRef, useState, type ComponentProps } from 'react'
import { useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import { PageHeader, EmptyState } from '@/components/shared/PageHeader'
import {
  CalendarRange,
  CheckCircle2,
  ChevronRight,
  Clock,
  FileDown,
  Globe,
  Loader2,
  MailCheck,
  MapPin,
  Plus,
  Receipt,
  Save,
  Send,
  Trash2,
} from 'lucide-react'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useAuth } from '@/contexts/AuthContext'
import { useOrg } from '@/contexts/OrgContext'
import {
  cn,
  formatCurrency,
  formatCurrencyInput,
  formatCurrencyNumber,
  formatDate,
  formatDateTime,
  parseCurrencyInput,
} from '@/lib/utils'
import { useEnforcedExperienceKind } from '@/lib/orgModules'
import { exportApprovedBudgetPdf } from '@/lib/budgetPdf'
import {
  computeLineAmount,
  createBudget,
  createBudgetItem,
  decideBudgetItem,
  deleteBudget,
  deleteBudgetItem,
  listBudgetItems,
  listBudgetsByOrg,
  listPublishedBudgetItemsForClient,
  listPublishedBudgetsForClient,
  publishBudget,
  reviseBudgetItem,
  updateBudgetItem,
  ensureClientVisitLinks,
} from '@/services/budgets'
import { listOrganizationMembers } from '@/services/organizations'
import { getUsersByIds } from '@/services/users'
import { listVisits } from '@/services/visits'
import type { Budget, BudgetDecision, BudgetItem, OrganizationMember, UserProfile, Visit } from '@/types'
import { BUDGET_EMAIL_CONFIRMED_KEY } from '@/services/budgets'

const DECISION_LABEL: Record<BudgetDecision, string> = {
  pending: 'Pendente',
  approved: 'Aprovado',
  rejected: 'Rejeitado',
  changes_requested: 'Mudanças solicitadas',
}

interface DraftItemRow {
  localId: string
  description: string
  quantity: number
  unitAmount: number
}

function decisionBadgeClass(decision: BudgetDecision): string {
  if (decision === 'pending') {
    return 'border-amber-500/30 bg-amber-500/15 text-amber-700 dark:text-amber-300'
  }
  if (decision === 'changes_requested') {
    return 'border-sky-500/30 bg-sky-500/15 text-sky-700 dark:text-sky-300'
  }
  if (decision === 'rejected') {
    return 'border-destructive/30 bg-destructive/15 text-destructive'
  }
  return 'border-emerald-500/30 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
}

function getBudgetStatusBadge(
  budget: Budget,
  budgetItems: BudgetItem[] | undefined,
  isClient: boolean,
): {
  label: string
  className?: string
  variant: 'outline' | 'secondary' | 'success'
} {
  if (budget.status !== 'published') {
    return { label: 'Rascunho', variant: 'secondary' }
  }
  if (!budgetItems || budgetItems.length === 0) {
    return isClient
      ? { label: 'Pendente', variant: 'outline', className: decisionBadgeClass('pending') }
      : { label: 'Disponibilizado', variant: 'success' }
  }
  if (budgetItems.some((item) => item.decision === 'changes_requested')) {
    return {
      label: 'Mudanças solicitadas',
      variant: 'outline',
      className: decisionBadgeClass('changes_requested'),
    }
  }
  if (budgetItems.some((item) => item.decision === 'pending')) {
    return isClient
      ? { label: 'Pendente', variant: 'outline', className: decisionBadgeClass('pending') }
      : { label: 'Disponibilizado', variant: 'success' }
  }
  if (budgetItems.every((item) => item.decision === 'approved')) {
    if (budgetItems.some((item) => item.emailConfirmationStatus === 'pending')) {
      return {
        label: 'Aguardando e-mail',
        variant: 'outline',
        className: 'border-amber-500/30 bg-amber-500/15 text-amber-800 dark:text-amber-300',
      }
    }
    return { label: 'Aprovado', variant: 'outline', className: decisionBadgeClass('approved') }
  }
  if (budgetItems.every((item) => item.decision === 'rejected')) {
    return { label: 'Rejeitado', variant: 'outline', className: decisionBadgeClass('rejected') }
  }
  return {
    label: 'Respondido',
    variant: 'outline',
    className: 'border-emerald-500/30 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
  }
}

function AutoGrowTextarea({
  value,
  className,
  ...props
}: ComponentProps<typeof Textarea>) {
  const ref = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    const el = ref.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight}px`
  }, [value])

  return (
    <Textarea
      ref={ref}
      rows={1}
      value={value}
      className={`min-h-10 resize-none overflow-hidden ${className ?? ''}`}
      {...props}
    />
  )
}

function money(value: number | null | undefined): string {
  if (value == null || Number.isNaN(value)) return '—'
  return formatCurrency(value)
}

function clientInitials(name: string): string {
  return (
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0] ?? '')
      .join('')
      .toUpperCase() || '?'
  )
}

function formatBudgetDate(value: unknown): string {
  if (!value) return '—'
  if (typeof value === 'string' || value instanceof Date) {
    return formatDate(value)
  }
  if (typeof value === 'object' && 'toDate' in value && typeof (value as { toDate: unknown }).toDate === 'function') {
    return formatDate((value as { toDate: () => Date }).toDate())
  }
  return '—'
}

const BUDGET_KIND_KEY = 'budget-experience-kind'
type ExperienceKindFilter = 'visitas' | 'eventos'

function matchesBudgetExperienceKind(visit: Visit | undefined, kind: ExperienceKindFilter): boolean {
  return kind === 'eventos' ? visit?.eventKind === 'evento' : visit?.eventKind !== 'evento'
}

function parseDecimalInput(raw: string): number {
  return Number(raw.replace(',', '.'))
}

export function BudgetPage() {
  const { user, role, isPlatformAdmin, profile } = useAuth()
  const { activeOrgId, activeOrg, organizations } = useOrg()
  const [searchParams, setSearchParams] = useSearchParams()
  const isClient = !isPlatformAdmin && role === 'client'
  const [budgets, setBudgets] = useState<Budget[]>([])
  const [items, setItems] = useState<BudgetItem[]>([])
  const [itemsByBudgetId, setItemsByBudgetId] = useState<Record<string, BudgetItem[]>>({})
  const [itemsLoading, setItemsLoading] = useState(false)
  const [visits, setVisits] = useState<Visit[]>([])
  const [clients, setClients] = useState<OrganizationMember[]>([])
  const [clientProfiles, setClientProfiles] = useState<Record<string, UserProfile>>({})
  const [selectedId, setSelectedId] = useState('')
  const [emailConfirmedModalOpen, setEmailConfirmedModalOpen] = useState(false)
  const [experienceKind, setExperienceKind] = useState<ExperienceKindFilter>(() =>
    localStorage.getItem(BUDGET_KIND_KEY) === 'eventos' ? 'eventos' : 'visitas',
  )
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)

  // Formulário do card "Novo orçamento" + modal de criação de rascunho
  const [visitId, setVisitId] = useState('')
  const [clientUserId, setClientUserId] = useState('')
  const [draftModalOpen, setDraftModalOpen] = useState(false)
  const [confirmCancelDraftOpen, setConfirmCancelDraftOpen] = useState(false)
  const [draftItems, setDraftItems] = useState<DraftItemRow[]>([])
  const [draftDescription, setDraftDescription] = useState('')
  const [draftQuantity, setDraftQuantity] = useState('1')
  const [draftUnitAmount, setDraftUnitAmount] = useState('')

  // Formulário de itens dentro da janela de detalhe do orçamento
  const [description, setDescription] = useState('')
  const [quantity, setQuantity] = useState('1')
  const [unitAmount, setUnitAmount] = useState('')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [changeRequestItemId, setChangeRequestItemId] = useState<string | null>(null)
  const [changeNote, setChangeNote] = useState('')
  const [pendingDecision, setPendingDecision] = useState<{
    item: BudgetItem
    decision: 'approved' | 'rejected'
  } | null>(null)

  const selected = budgets.find((budget) => budget.id === selectedId) ?? null
  const selectedVisit = visits.find((item) => item.id === selected?.visitId)
  const selectedClient = clients.find((item) => item.uid === selected?.clientUserId)

  const changeExperienceKind = (kind: ExperienceKindFilter) => {
    setExperienceKind(kind)
    localStorage.setItem(BUDGET_KIND_KEY, kind)
  }
  const orgModules = useEnforcedExperienceKind(experienceKind, setExperienceKind)

  const visitsById = useMemo(() => {
    const map = new Map<string, Visit>()
    for (const v of visits) map.set(v.id, v)
    return map
  }, [visits])

  const filteredVisits = useMemo(
    () => visits.filter((visit) => matchesBudgetExperienceKind(visit, experienceKind)),
    [visits, experienceKind],
  )

  const filteredBudgets = useMemo(
    () => budgets.filter((budget) => matchesBudgetExperienceKind(visitsById.get(budget.visitId), experienceKind)),
    [budgets, visitsById, experienceKind],
  )

  const locked = selected?.status === 'published'
  const revisingAfterRequest = Boolean(
    editingId && items.some((item) => item.id === editingId && item.decision === 'changes_requested'),
  )
  const total = items.reduce((sum, item) => sum + item.lineAmount, 0)
  const approvedTotal = items
    .filter((item) => item.decision === 'approved')
    .reduce((sum, item) => sum + item.lineAmount, 0)

  const draftTotal = useMemo(
    () =>
      draftItems.reduce(
        (sum, row) => sum + computeLineAmount(row.quantity, row.unitAmount),
        0,
      ),
    [draftItems],
  )

  const loadBudgets = useCallback(async () => {
    if (!user || !activeOrgId) return
    setLoading(true)
    try {
      if (isClient) {
        await ensureClientVisitLinks()
      }
      const [budgetResult, visitResult, memberResult] = await Promise.allSettled([
        isClient
          ? listPublishedBudgetsForClient(activeOrgId, user.uid)
          : listBudgetsByOrg(activeOrgId),
        listVisits(activeOrgId, user.uid, isPlatformAdmin, role),
        isClient ? Promise.resolve([]) : listOrganizationMembers(activeOrgId),
      ])
      if (budgetResult.status === 'fulfilled') {
        setBudgets(budgetResult.value)
        const budgetsToLoadItems = isClient
          ? budgetResult.value
          : budgetResult.value.filter((b) => b.status === 'published')
        if (budgetsToLoadItems.length > 0) {
          Promise.allSettled(
            budgetsToLoadItems.map(async (b) => ({
              budgetId: b.id,
              list: isClient
                ? await listPublishedBudgetItemsForClient(b.id, b.orgId, user.uid)
                : await listBudgetItems(b.id, b.orgId),
            })),
          )
            .then((results) => {
              const map: Record<string, BudgetItem[]> = {}
              for (const res of results) {
                if (res.status === 'fulfilled') {
                  map[res.value.budgetId] = res.value.list
                }
              }
              setItemsByBudgetId(map)
            })
            .catch((error) => {
              console.error(error)
            })
        } else {
          setItemsByBudgetId({})
        }
      } else {
        console.error(budgetResult.reason)
        toast.error('Não foi possível carregar os orçamentos')
      }
      if (visitResult.status === 'fulfilled') {
        setVisits(visitResult.value)
      } else {
        console.error(visitResult.reason)
        toast.error('Não foi possível carregar as visitas')
      }
      if (memberResult.status === 'fulfilled') {
        const clientMembers = memberResult.value.filter((member) => member.orgRole === 'client')
        setClients(clientMembers)
        if (clientMembers.length > 0) {
          getUsersByIds(clientMembers.map((member) => member.uid))
            .then((profiles) => {
              const map: Record<string, UserProfile> = {}
              for (const profile of profiles) {
                map[profile.uid] = profile
              }
              setClientProfiles(map)
            })
            .catch((error) => {
              console.error(error)
            })
        } else {
          setClientProfiles({})
        }
      } else {
        console.error(memberResult.reason)
        toast.error('Não foi possível carregar os clientes')
      }
    } catch (error) {
      console.error(error)
      toast.error('Não foi possível carregar os orçamentos')
    } finally {
      setLoading(false)
    }
  }, [user, activeOrgId, isClient, isPlatformAdmin, role])

  const loadItems = useCallback(async () => {
    if (!selected || !user) {
      setItems([])
      return
    }
    setItemsLoading(true)
    try {
      const loaded = isClient
          ? await listPublishedBudgetItemsForClient(selected.id, selected.orgId, user.uid)
        : await listBudgetItems(selected.id, selected.orgId)
      setItems(loaded)
      if (isClient) {
        setItemsByBudgetId((prev) => ({ ...prev, [selected.id]: loaded }))
      }
    } catch (error) {
      console.error(error)
      toast.error('Não foi possível carregar os itens')
    } finally {
      setItemsLoading(false)
    }
  }, [selected, user, isClient])

  useEffect(() => {
    void loadBudgets()
  }, [loadBudgets])

  useEffect(() => {
    void loadItems()
  }, [loadItems])

  // Deep-link do convite de cliente: /orcamento?visita=...
  useEffect(() => {
    const visita = searchParams.get('visita')?.trim()
    if (!visita || loading) return
    setVisitId(visita)
    const visit = visits.find((v) => v.id === visita)
    if (visit) {
      const kind: ExperienceKindFilter = visit.eventKind === 'evento' ? 'eventos' : 'visitas'
      if (kind !== experienceKind) {
        setExperienceKind(kind)
        localStorage.setItem(BUDGET_KIND_KEY, kind)
      }
    }
    const match = budgets.find((budget) => budget.visitId === visita)
    if (match) setSelectedId(match.id)
  }, [searchParams, budgets, visits, loading, experienceKind])

  useEffect(() => {
    let budgetId = searchParams.get('budgetId')?.trim() || ''
    let shouldShow = searchParams.get('emailConfirmed') === '1'
    if (!shouldShow) {
      try {
        const raw = sessionStorage.getItem(BUDGET_EMAIL_CONFIRMED_KEY)
        if (raw) {
          const parsed = JSON.parse(raw) as { budgetId?: string; at?: number }
          if (parsed.at && Date.now() - parsed.at < 5 * 60 * 1000) {
            shouldShow = true
            budgetId = budgetId || String(parsed.budgetId ?? '').trim()
          }
          sessionStorage.removeItem(BUDGET_EMAIL_CONFIRMED_KEY)
        }
      } catch {
        /* ignore */
      }
    }
    if (!shouldShow) return
    if (budgetId) setSelectedId(budgetId)
    setEmailConfirmedModalOpen(true)
    if (searchParams.get('emailConfirmed') === '1' || searchParams.get('budgetId')) {
      const next = new URLSearchParams(searchParams)
      next.delete('emailConfirmed')
      next.delete('budgetId')
      setSearchParams(next, { replace: true })
    }
  }, [searchParams, setSearchParams])

  const resetItemForm = () => {
    setEditingId(null)
    setDescription('')
    setQuantity('1')
    setUnitAmount('')
  }

  const resetDraftModal = () => {
    setDraftItems([])
    setDraftDescription('')
    setDraftQuantity('1')
    setDraftUnitAmount('')
  }

  const handleOpenDraftModal = () => {
    resetDraftModal()
    setVisitId('')
    setClientUserId('')
    setDraftModalOpen(true)
  }

  const handleAddDraftItem = () => {
    const cleanDesc = draftDescription.trim()
    const parsedQty = parseDecimalInput(draftQuantity)
    const parsedUnit = parseCurrencyInput(draftUnitAmount)
    if (!cleanDesc) {
      toast.error('Informe a descrição do item')
      return
    }
    if (!Number.isFinite(parsedQty) || parsedQty <= 0) {
      toast.error('Informe uma quantidade válida')
      return
    }
    if (parsedUnit === undefined || parsedUnit < 0) {
      toast.error('Informe um valor unitário válido')
      return
    }
    setDraftItems((prev) => [
      ...prev,
      {
        localId: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        description: cleanDesc,
        quantity: parsedQty,
        unitAmount: parsedUnit,
      },
    ])
    setDraftDescription('')
    setDraftQuantity('1')
    setDraftUnitAmount('')
  }

  const handleSaveDraft = async (publishNow = false) => {
    if (!user || !activeOrgId || !visitId || !clientUserId) return

    const itemsToCreate = [...draftItems]
    const pendingDesc = draftDescription.trim()
    if (pendingDesc) {
      const parsedQty = parseDecimalInput(draftQuantity)
      const parsedUnit = parseCurrencyInput(draftUnitAmount)
      if (!Number.isFinite(parsedQty) || parsedQty <= 0) {
        toast.error('Informe uma quantidade válida para o item preenchido')
        return
      }
      if (parsedUnit === undefined || parsedUnit < 0) {
        toast.error('Informe um valor unitário válido para o item preenchido')
        return
      }
      itemsToCreate.push({
        localId: 'pending',
        description: pendingDesc,
        quantity: parsedQty,
        unitAmount: parsedUnit,
      })
    }

    if (publishNow && itemsToCreate.length === 0) {
      toast.error('Adicione pelo menos um item antes de enviar ao cliente')
      return
    }

    setSaving(true)
    try {
      const budgetId = await createBudget({
        orgId: activeOrgId,
        visitId,
        clientUserId,
        createdBy: user.uid,
      })
      for (const row of itemsToCreate) {
        await createBudgetItem({
          budgetId,
          orgId: activeOrgId,
          visitId,
          clientUserId,
          description: row.description,
          quantity: row.quantity,
          unitAmount: row.unitAmount,
        })
      }
      if (publishNow) {
        await publishBudget(budgetId)
        toast.success('Orçamento enviado ao cliente')
      } else {
        toast.success('Rascunho salvo')
      }
      setDraftModalOpen(false)
      resetDraftModal()
      setVisitId('')
      setClientUserId('')
      await loadBudgets()
    } catch (error) {
      console.error(error)
      toast.error(
        error instanceof Error
          ? error.message
          : publishNow
            ? 'Não foi possível enviar o orçamento ao cliente'
            : 'Não foi possível salvar o rascunho',
      )
    } finally {
      setSaving(false)
    }
  }

  const handleSaveItem = async () => {
    if (!selected) return
    if (locked && !revisingAfterRequest) return
    const parsedQuantity = parseDecimalInput(quantity)
    const parsedUnit = parseCurrencyInput(unitAmount) ?? Number.NaN
    setSaving(true)
    try {
      if (editingId && revisingAfterRequest) {
        await reviseBudgetItem(editingId, {
          description,
          quantity: parsedQuantity,
          unitAmount: parsedUnit,
        })
        toast.success('Item atualizado — aguardando nova decisão do cliente')
      } else if (editingId) {
        await updateBudgetItem(editingId, {
          description,
          quantity: parsedQuantity,
          unitAmount: parsedUnit,
        })
        toast.success('Item atualizado')
      } else {
        await createBudgetItem({
          budgetId: selected.id,
          orgId: selected.orgId,
          visitId: selected.visitId,
          clientUserId: selected.clientUserId,
          description,
          quantity: parsedQuantity,
          unitAmount: parsedUnit,
        })
        toast.success('Item adicionado')
      }
      resetItemForm()
      await loadItems()
    } catch (error) {
      console.error(error)
      toast.error(error instanceof Error ? error.message : 'Não foi possível salvar o item')
    } finally {
      setSaving(false)
    }
  }

  const handleDeleteItem = async (item: BudgetItem) => {
    if (locked) return
    setSaving(true)
    try {
      await deleteBudgetItem(item.id)
      toast.success('Item removido')
      await loadItems()
    } catch (error) {
      console.error(error)
      toast.error('Não foi possível remover o item')
    } finally {
      setSaving(false)
    }
  }

  const handleDeleteBudget = async () => {
    if (!selected || locked) return
    setSaving(true)
    try {
      await deleteBudget(selected.id, selected.orgId)
      toast.success('Orçamento removido')
      setSelectedId('')
      resetItemForm()
      await loadBudgets()
    } catch (error) {
      console.error(error)
      toast.error('Não foi possível remover o orçamento')
    } finally {
      setSaving(false)
    }
  }

  const handlePublish = async () => {
    if (!selected) return
    setSaving(true)
    try {
      await publishBudget(selected.id)
      toast.success('Orçamento disponibilizado ao cliente')
      await loadBudgets()
      await loadItems()
    } catch (error) {
      console.error(error)
      toast.error(error instanceof Error ? error.message : 'Não foi possível publicar')
    } finally {
      setSaving(false)
    }
  }

  const handleSubmitChangeRequest = async (item: BudgetItem) => {
    if (changeNote.trim().length < 3) {
      toast.error('Descreva a mudança desejada')
      return
    }
    setSaving(true)
    try {
      await decideBudgetItem(item.id, 'changes_requested', changeNote.trim())
      toast.success('Pedido de mudança enviado')
      setChangeRequestItemId(null)
      setChangeNote('')
      await loadItems()
    } catch (error) {
      console.error(error)
      toast.error(error instanceof Error ? error.message : 'Não foi possível registrar o pedido')
      await loadItems()
    } finally {
      setSaving(false)
    }
  }

  const handleConfirmDecision = async () => {
    if (!pendingDecision) return
    setSaving(true)
    try {
      const result = await decideBudgetItem(
        pendingDecision.item.id,
        pendingDecision.decision,
      )
      if (pendingDecision.decision === 'approved' && result.integrationStatus !== 'created') {
        toast.error('A decisão foi salva, mas o lançamento financeiro não foi criado. Tente novamente.')
      } else {
        toast.success(
          pendingDecision.decision === 'approved'
            ? '1ª confirmação registrada! Enviamos um e-mail para você confirmar novamente.'
            : 'Item rejeitado',
        )
      }
      setPendingDecision(null)
      await loadItems()
    } catch (error) {
      console.error(error)
      toast.error(error instanceof Error ? error.message : 'Não foi possível registrar a decisão')
      await loadItems()
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Orçamento"
        description={
          isClient
            ? 'Consulte o orçamento disponibilizado. Você pode aprovar, rejeitar ou solicitar mudanças em cada item.'
            : 'Monte a estimativa inicial da visita e disponibilize ao cliente. As cotações de fornecedores continuam no Financeiro.'
        }
        actions={
          !isClient ? (
            <Button disabled={loading || saving} onClick={handleOpenDraftModal}>
              <Plus className="size-4" />
              Criar orçamento
            </Button>
          ) : undefined
        }
      />

      {orgModules.both ? (
      <div
        className="inline-flex w-fit items-center gap-1 rounded-lg border bg-card p-1"
        role="tablist"
        aria-label="Tipo de experiência"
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
      ) : null}

      {loading ? <p className="text-sm text-muted-foreground">Carregando…</p> : null}

      {!loading && filteredBudgets.length === 0 ? (
        <EmptyState
          icon={Receipt}
          title={
            isClient
              ? experienceKind === 'eventos'
                ? 'Nenhum orçamento de evento disponível'
                : 'Nenhum orçamento de visita disponível'
              : experienceKind === 'eventos'
                ? 'Nenhum orçamento de evento nesta empresa'
                : 'Nenhum orçamento de visita nesta empresa'
          }
          description={
            isClient
              ? 'Quando a equipe publicar um orçamento, ele aparece aqui para você aprovar ou rejeitar cada item.'
              : 'Clique em "Criar orçamento" para montar os itens e salvar como rascunho ou enviar ao cliente.'
          }
        />
      ) : null}

      {!loading && filteredBudgets.length > 0 ? (
        <Card>
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <CardTitle className="text-base">
                  {experienceKind === 'eventos' ? 'Orçamentos de eventos' : 'Orçamentos de visitas'}
                </CardTitle>
                <CardDescription>
                  Clique em uma linha para abrir os itens e detalhes do orçamento.
                </CardDescription>
              </div>
              <Badge variant="secondary">{filteredBudgets.length}</Badge>
            </div>
          </CardHeader>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] text-sm">
                <thead>
                  <tr className="border-y bg-muted/30 text-left text-xs text-muted-foreground">
                    <th className="px-6 py-2.5 font-medium">
                      {experienceKind === 'eventos' ? 'Evento' : 'Visita'}
                    </th>
                    <th className="px-4 py-2.5 font-medium">
                      {isClient ? 'Empresa' : 'Cliente'}
                    </th>
                    <th className="px-4 py-2.5 font-medium">Status</th>
                    <th className="px-4 py-2.5 font-medium">Data</th>
                    <th className="w-10 px-4 py-2.5" />
                  </tr>
                </thead>
                <tbody>
                  {filteredBudgets.map((budget) => {
                    const budgetVisit = visitsById.get(budget.visitId)
                    const budgetClient = clients.find((item) => item.uid === budget.clientUserId)
                    const clientPhoto = budgetClient ? clientProfiles[budgetClient.uid]?.photoURL : null
                    const budgetOrg =
                      organizations.find((org) => org.id === budget.orgId) ?? activeOrg
                    return (
                      <tr
                        key={budget.id}
                        role="button"
                        tabIndex={0}
                        onClick={() => {
                          resetItemForm()
                          setSelectedId(budget.id)
                        }}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter' || event.key === ' ') {
                            event.preventDefault()
                            resetItemForm()
                            setSelectedId(budget.id)
                          }
                        }}
                        className="cursor-pointer border-b transition-colors last:border-b-0 hover:bg-muted/50 focus-visible:bg-muted/50 focus-visible:outline-none"
                      >
                        <td className="px-6 py-3 font-medium text-foreground">
                          {budgetVisit?.title ?? 'Visita'}
                        </td>
                        {isClient ? (
                          <td className="px-4 py-3">
                            {budgetOrg ? (
                              <span className="flex items-center gap-2">
                                <Avatar className="h-6 w-6 shrink-0 ring-1 ring-border/60">
                                  {budgetOrg.logoUrl ? (
                                    <AvatarImage
                                      src={budgetOrg.logoUrl}
                                      alt={`Logo de ${budgetOrg.name}`}
                                    />
                                  ) : null}
                                  <AvatarFallback className="bg-primary/10 text-[10px] font-semibold text-primary">
                                    {clientInitials(budgetOrg.name)}
                                  </AvatarFallback>
                                </Avatar>
                                <span className="truncate">{budgetOrg.name}</span>
                              </span>
                            ) : (
                              <span className="text-muted-foreground">Empresa</span>
                            )}
                          </td>
                        ) : (
                          <td className="px-4 py-3">
                            {budgetClient ? (
                              <span className="flex items-center gap-2">
                                <Avatar className="h-6 w-6 shrink-0 ring-1 ring-border/60">
                                  {clientPhoto ? (
                                    <AvatarImage src={clientPhoto} alt={`Foto de ${budgetClient.name}`} />
                                  ) : null}
                                  <AvatarFallback className="bg-primary/10 text-[10px] font-semibold text-primary">
                                    {clientInitials(budgetClient.name || budgetClient.email)}
                                  </AvatarFallback>
                                </Avatar>
                                <span className="truncate">{budgetClient.name}</span>
                              </span>
                            ) : (
                              <span className="text-muted-foreground">Cliente vinculado</span>
                            )}
                          </td>
                        )}
                        <td className="px-4 py-3">
                          {(() => {
                            const statusBadge = getBudgetStatusBadge(
                              budget,
                              itemsByBudgetId[budget.id],
                              isClient,
                            )
                            return (
                              <Badge variant={statusBadge.variant} className={statusBadge.className}>
                                {statusBadge.label}
                              </Badge>
                            )
                          })()}
                        </td>
                        <td className="px-4 py-3 text-muted-foreground">
                          {formatBudgetDate(budget.publishedAt ?? budget.createdAt)}
                        </td>
                        <td className="px-4 py-3 text-right text-muted-foreground">
                          <ChevronRight className="ml-auto h-4 w-4" />
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      ) : null}

      {/* Modal para preenchimento de dados ao criar rascunho */}
      <Dialog
        open={draftModalOpen}
        onOpenChange={(open) => {
          if (!open && !saving) {
            setDraftModalOpen(false)
            resetDraftModal()
          }
        }}
      >
        <DialogContent className="max-h-[90vh] overflow-y-auto overflow-x-hidden sm:max-w-2xl">
          <DialogHeader className="min-w-0">
            <div className="flex items-start justify-between gap-3 pr-6">
              <div className="space-y-1">
                <DialogTitle>Criar orçamento</DialogTitle>
                <DialogDescription>
                  Vincule uma visita da empresa a um cliente e adicione os itens iniciais.
                </DialogDescription>
              </div>
              {visitId || clientUserId ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="shrink-0 text-muted-foreground hover:text-foreground"
                  disabled={saving}
                  onClick={() => {
                    setVisitId('')
                    setClientUserId('')
                  }}
                >
                  Limpar seleção
                </Button>
              ) : null}
            </div>
          </DialogHeader>

          <div className="min-w-0 space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>{experienceKind === 'eventos' ? 'Evento' : 'Visita'}</Label>
              <Select value={visitId} onValueChange={setVisitId}>
                <SelectTrigger><SelectValue placeholder="Selecione" /></SelectTrigger>
                <SelectContent>
                    {filteredVisits.map((item) => (
                    <SelectItem key={item.id} value={item.id}>{item.title}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
              <div className="space-y-1.5">
              <Label>Cliente</Label>
              <Select value={clientUserId} onValueChange={setClientUserId}>
                <SelectTrigger><SelectValue placeholder="Selecione" /></SelectTrigger>
                <SelectContent>
                    {clients.map((item) => {
                      const photoURL = clientProfiles[item.uid]?.photoURL
                      return (
                        <SelectItem key={item.uid} value={item.uid}>
                          <span className="flex items-center gap-2">
                            <Avatar className="h-5 w-5 shrink-0 ring-1 ring-border/60">
                              {photoURL ? (
                                <AvatarImage src={photoURL} alt={`Foto de ${item.name}`} />
                              ) : null}
                              <AvatarFallback className="bg-primary/10 text-[9px] font-semibold text-primary">
                                {clientInitials(item.name || item.email)}
                              </AvatarFallback>
                            </Avatar>
                            <span className="truncate">{item.name}</span>
                          </span>
                        </SelectItem>
                      )
                    })}
                </SelectContent>
              </Select>
            </div>
            </div>
            <form
              className="grid gap-3 rounded-xl border border-border/70 bg-muted/20 p-3.5 sm:grid-cols-2"
              onSubmit={(event) => {
                event.preventDefault()
                handleAddDraftItem()
              }}
            >
              <div className="space-y-1.5">
                <Label htmlFor="draft-quantity">Quantidade</Label>
                <Input
                  id="draft-quantity"
                  inputMode="decimal"
                  value={draftQuantity}
                  onChange={(event) => setDraftQuantity(event.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="draft-unit">Valor unitário</Label>
                <div className="relative">
                  <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">
                    R$
                  </span>
                  <Input
                    id="draft-unit"
                    inputMode="numeric"
                    className="pl-9"
                    value={draftUnitAmount}
                    onChange={(event) => setDraftUnitAmount(formatCurrencyInput(event.target.value))}
                    placeholder="0,00"
                  />
                </div>
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="draft-description">Descrição</Label>
                <Textarea
                  id="draft-description"
                  rows={4}
                  value={draftDescription}
                  onChange={(event) => setDraftDescription(event.target.value)}
                  placeholder="Ex.: Transporte executivo, coffee break…"
                />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 sm:col-span-2">
                <p className="text-xs text-muted-foreground">
                  Total da linha:{' '}
                  <span className="font-medium text-foreground">
                    {money(
                      computeLineAmount(
                        parseDecimalInput(draftQuantity) || 0,
                        parseCurrencyInput(draftUnitAmount) || 0,
                      ),
                    )}
                  </span>
                </p>
                <Button type="submit" size="sm" variant="secondary" disabled={saving}>
                  <Plus className="size-4" />
                  Adicionar item
                </Button>
              </div>
            </form>

            {draftItems.length > 0 ? (
              <div className="overflow-x-auto rounded-lg border border-border/70">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b bg-muted/30 text-left text-xs text-muted-foreground">
                      <th className="px-3 py-2 font-medium">Descrição</th>
                      <th className="px-3 py-2 font-medium">Qtd.</th>
                      <th className="px-3 py-2 font-medium">Valor unit.</th>
                      <th className="px-3 py-2 font-medium">Total</th>
                      <th className="w-10 px-2 py-2" />
                    </tr>
                  </thead>
                  <tbody>
                    {draftItems.map((row) => (
                      <tr key={row.localId} className="border-b last:border-b-0">
                        <td className="px-3 py-2">{row.description}</td>
                        <td className="px-3 py-2">{row.quantity}</td>
                        <td className="px-3 py-2">{money(row.unitAmount)}</td>
                        <td className="px-3 py-2 font-medium">
                          {money(computeLineAmount(row.quantity, row.unitAmount))}
                        </td>
                        <td className="px-2 py-2 text-right">
            <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            disabled={saving}
                            onClick={() =>
                              setDraftItems((prev) => prev.filter((item) => item.localId !== row.localId))
                            }
                          >
                            <Trash2 className="size-3.5" />
            </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <div className="flex items-center justify-between border-t bg-muted/20 px-3 py-2 text-xs">
                  <span className="text-muted-foreground">
                    {draftItems.length} {draftItems.length === 1 ? 'item adicionado' : 'itens adicionados'}
                  </span>
                  <span className="font-semibold text-foreground">
                    Total: {money(draftTotal)}
                  </span>
                </div>
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">
                Adicione os itens acima ou salve o rascunho vazio para preencher depois.
              </p>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-3">
              <Button
                type="button"
                variant="outline"
                disabled={saving}
                onClick={() => setConfirmCancelDraftOpen(true)}
              >
                Cancelar
              </Button>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  disabled={saving || !visitId || !clientUserId}
                  onClick={() => void handleSaveDraft(false)}
                >
                  <Save className="size-4" />
                  {saving ? 'Salvando...' : 'Salvar rascunho'}
                </Button>
                <Button
                  type="button"
                  disabled={
                    saving ||
                    !visitId ||
                    !clientUserId ||
                    (draftItems.length === 0 && !draftDescription.trim())
                  }
                  onClick={() => void handleSaveDraft(true)}
                >
                  <Send className="size-4" />
                  {saving ? 'Enviando...' : 'Enviar ao cliente'}
                </Button>
              </div>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Modal de confirmação ao cancelar criação de orçamento */}
      <Dialog open={confirmCancelDraftOpen} onOpenChange={setConfirmCancelDraftOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Cancelar criação do orçamento?</DialogTitle>
            <DialogDescription>
              Os dados e itens preenchidos que não foram salvos serão descartados.
            </DialogDescription>
          </DialogHeader>
          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setConfirmCancelDraftOpen(false)}
            >
              Continuar editando
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={() => {
                setConfirmCancelDraftOpen(false)
                setDraftModalOpen(false)
                resetDraftModal()
                setVisitId('')
                setClientUserId('')
              }}
            >
              Descartar
            </Button>
              </div>
        </DialogContent>
      </Dialog>

      {/* Janela com detalhes específicos do orçamento selecionado na tabela */}
      <Dialog
        open={Boolean(selected)}
        onOpenChange={(open) => {
          if (!open) {
            setSelectedId('')
            setChangeRequestItemId(null)
            setChangeNote('')
            resetItemForm()
          }
        }}
      >
        <DialogContent className="max-h-[90vh] overflow-y-auto overflow-x-hidden sm:max-w-4xl">
          {selected ? (
            <>
              <DialogHeader className="min-w-0">
                <div className="flex flex-wrap items-center gap-2 pr-6">
                  <DialogTitle>{selectedVisit?.title ?? 'Visita'}</DialogTitle>
                  {(() => {
                    const statusBadge = getBudgetStatusBadge(
                      selected,
                      items.length > 0 ? items : itemsByBudgetId[selected.id],
                      isClient,
                    )
                    return (
                      <Badge variant={statusBadge.variant} className={statusBadge.className}>
                        {statusBadge.label}
                      </Badge>
                    )
                  })()}
            </div>
                <DialogDescription className="flex flex-wrap items-center gap-2 pt-0.5">
                  {isClient ? (
                    (() => {
                      const selectedOrg =
                        organizations.find((org) => org.id === selected.orgId) ?? activeOrg
                      return selectedOrg ? (
                        <span className="inline-flex items-center gap-1.5">
                          <Avatar className="h-4 w-4 shrink-0 ring-1 ring-border/60">
                            {selectedOrg.logoUrl ? (
                              <AvatarImage
                                src={selectedOrg.logoUrl}
                                alt={`Logo de ${selectedOrg.name}`}
                              />
                            ) : null}
                            <AvatarFallback className="bg-primary/10 text-[8px] font-semibold text-primary">
                              {clientInitials(selectedOrg.name)}
                            </AvatarFallback>
                          </Avatar>
                          <span>{selectedOrg.name}</span>
                        </span>
                      ) : (
                        <span>Empresa</span>
                      )
                    })()
                  ) : selectedClient ? (
                    <span className="inline-flex items-center gap-1.5">
                      <Avatar className="h-4 w-4 shrink-0 ring-1 ring-border/60">
                        {clientProfiles[selectedClient.uid]?.photoURL ? (
                          <AvatarImage
                            src={clientProfiles[selectedClient.uid]?.photoURL ?? undefined}
                            alt={`Foto de ${selectedClient.name}`}
                          />
                        ) : null}
                        <AvatarFallback className="bg-primary/10 text-[8px] font-semibold text-primary">
                          {clientInitials(selectedClient.name || selectedClient.email)}
                        </AvatarFallback>
                      </Avatar>
                      <span>Cliente: {selectedClient.name}</span>
                    </span>
                  ) : (
                    <span>Cliente vinculado</span>
                  )}
                  <span>·</span>
                  <span>{formatBudgetDate(selected.publishedAt ?? selected.createdAt)}</span>
                </DialogDescription>
              </DialogHeader>

              <div className="min-w-0 space-y-5 pt-1">
            <div className="grid gap-3 sm:grid-cols-3">
                  <div className="rounded-xl border border-border/60 bg-muted/30 px-4 py-3">
                <p className="text-xs text-muted-foreground">Total orçado</p>
                <p className="mt-1 text-lg font-semibold">{money(total)}</p>
              </div>
                  <div className="rounded-xl border border-border/60 bg-muted/30 px-4 py-3">
                    <p className="text-xs text-muted-foreground">
                      {isClient ? 'Aprovado por você' : 'Aprovado pelo cliente'}
                    </p>
                <p className="mt-1 text-lg font-semibold">{money(approvedTotal)}</p>
              </div>
                  <div className="rounded-xl border border-border/60 bg-muted/30 px-4 py-3">
                <p className="text-xs text-muted-foreground">Itens pendentes</p>
                    <p className="mt-1 text-lg font-semibold">
                      {items.filter((item) => item.decision === 'pending').length}
                    </p>
              </div>
            </div>

                {items.some((item) => item.decision === 'approved') ? (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/5 px-4 py-3">
                    <p className="text-sm text-muted-foreground">
                      {items.every(
                        (item) =>
                          item.decision === 'rejected' ||
                          (item.decision === 'approved' &&
                            item.emailConfirmationStatus === 'confirmed'),
                      )
                        ? 'Orçamento aprovado e confirmado. Baixe o PDF com a comprovação para a medição.'
                        : 'PDF dos itens aprovados até agora, com as confirmações registradas.'}
                    </p>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="gap-1.5"
                      onClick={() =>
                        exportApprovedBudgetPdf({
                          orgName: (
                            organizations.find((org) => org.id === selected.orgId) ?? activeOrg
                          )?.name,
                          visitTitle: selectedVisit?.title ?? 'Visita',
                          clientName: isClient
                            ? profile?.name || 'Cliente'
                            : selectedClient?.name || 'Cliente',
                          publishedAt: selected.publishedAt,
                          items,
                        })
                      }
                    >
                      <FileDown className="h-4 w-4" />
                      PDF do aprovado
                    </Button>
                  </div>
                ) : null}

                {itemsLoading ? (
                  <p className="py-4 text-sm text-muted-foreground">Carregando itens…</p>
                ) : items.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-border/80 px-4 py-8 text-center text-sm text-muted-foreground">
                    Nenhum item neste orçamento.
                  </div>
                ) : (
                  <div className="space-y-3">
                    {items.map((item) => {
                      const hasClientPendingActions = isClient && item.decision === 'pending'
                      const hasClientRetryAction =
                        isClient &&
                        item.decision === 'approved' &&
                        item.integrationStatus === 'failed'
                      const hasTeamActions =
                        !isClient && (!locked || item.decision === 'changes_requested')
                      const hasActions =
                        hasClientPendingActions || hasClientRetryAction || hasTeamActions

                      return (
                        <div
                          key={item.id}
                          className="space-y-3 rounded-xl border border-border/70 bg-card p-4 shadow-xs"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <p className="min-w-0 flex-1 whitespace-pre-wrap text-sm font-medium leading-relaxed text-foreground">
                              {item.description}
                            </p>
                            <Badge
                              variant="outline"
                              className={cn('shrink-0', decisionBadgeClass(item.decision))}
                            >
                              {DECISION_LABEL[item.decision]}
                            </Badge>
                          </div>

                          <div className="flex flex-wrap items-center gap-x-6 gap-y-1.5 text-xs text-muted-foreground">
                            <span>
                              Quantidade:{' '}
                              <strong className="font-medium text-foreground">
                                {item.quantity}
                              </strong>
                            </span>
                            <span>
                              Valor unitário:{' '}
                              <strong className="font-medium text-foreground">
                                {money(item.unitAmount)}
                              </strong>
                            </span>
                            <span>
                              Total:{' '}
                              <strong className="font-semibold text-foreground">
                                {money(item.lineAmount)}
                              </strong>
                            </span>
                          </div>

                          {item.decision === 'approved' ? (
                            <div className="grid gap-2 pt-1 sm:grid-cols-2">
                              <div className="flex items-start gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-800 dark:text-emerald-200">
                                <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                                <div className="min-w-0">
                                  <p className="flex items-center gap-1 font-semibold">
                                    <Globe className="h-3 w-3 shrink-0" />
                                    1ª confirmação · Pelo site
                                  </p>
                                  <p className="opacity-85">
                                    {item.decidedAt
                                      ? `Confirmado em ${formatDateTime(item.decidedAt)}`
                                      : 'Confirmado pelo site'}
                                  </p>
                                </div>
                              </div>

                              {item.emailConfirmationStatus === 'confirmed' ? (
                                <div className="flex items-start gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-800 dark:text-emerald-200">
                                  <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                                  <div className="min-w-0">
                                    <p className="flex items-center gap-1 font-semibold">
                                      <MailCheck className="h-3 w-3 shrink-0" />
                                      2ª confirmação · Pelo e-mail
                                    </p>
                                    <p className="opacity-85">
                                      {item.emailConfirmedAt
                                        ? `Confirmado em ${formatDateTime(item.emailConfirmedAt)}`
                                        : 'Confirmado por e-mail'}
                                    </p>
                                  </div>
                                </div>
                              ) : item.emailConfirmationStatus === 'pending' ? (
                                <div className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-200">
                                  <Clock className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                                  <div className="min-w-0">
                                    <p className="flex items-center gap-1 font-semibold">
                                      <MailCheck className="h-3 w-3 shrink-0" />
                                      2ª confirmação · Pelo e-mail
                                    </p>
                                    <p className="opacity-85">
                                      {isClient
                                        ? 'Verifique seu e-mail para confirmar novamente.'
                                        : 'Aguardando confirmação por e-mail do cliente'}
                                    </p>
                                  </div>
                                </div>
                              ) : null}
                            </div>
                          ) : null}

                        {item.decision === 'changes_requested' && item.changeRequestNote ? (
                            <div className="space-y-1.5">
                              <p className="text-xs font-semibold text-sky-900 dark:text-sky-200">
                                Pedido de mudança
                          </p>
                              <div className="rounded-lg border border-sky-500/30 bg-sky-500/10 px-3 py-2 text-xs whitespace-pre-wrap text-sky-900 dark:text-sky-200">
                                {item.changeRequestNote}
                              </div>
                            </div>
                        ) : null}

                        {item.integrationStatus === 'failed' ? (
                            <div className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                              Falha ao criar o lançamento financeiro.
                          </div>
                        ) : null}

                          {hasActions ? (
                            <div className="flex flex-wrap items-center gap-2 border-t border-border/60 pt-3">
                              {hasClientPendingActions ? (
                                <>
                                  <Button
                                    size="sm"
                                    disabled={saving}
                                    onClick={() => {
                                      setChangeNote('')
                                      setPendingDecision({ item, decision: 'approved' })
                                    }}
                                  >
                                    Aprovar
                          </Button>
                                  <Button
                                    size="sm"
                                    variant="secondary"
                                    disabled={saving}
                                    onClick={() => {
                                      if (changeRequestItemId === item.id) {
                                        setChangeRequestItemId(null)
                                        setChangeNote('')
                                      } else {
                                        setChangeRequestItemId(item.id)
                                        setChangeNote('')
                                      }
                                    }}
                                  >
                                    Solicitar mudanças
                                  </Button>
                                  <Button
                                    size="sm"
                                    variant="destructive"
                                    className="ml-auto"
                                    disabled={saving}
                                    onClick={() => {
                                      setChangeNote('')
                                      setPendingDecision({ item, decision: 'rejected' })
                                    }}
                                  >
                                    Rejeitar
                                  </Button>
                                </>
                        ) : null}

                              {hasClientRetryAction ? (
                            <Button
                              size="sm"
                              variant="outline"
                                  disabled={saving}
                                  onClick={() =>
                                    setPendingDecision({ item, decision: 'approved' })
                                  }
                                >
                                  Tentar novamente
                                </Button>
                              ) : null}

                              {hasTeamActions ? (
                                <>
                                  <Button
                                    size="sm"
                                    variant={
                                      item.decision === 'changes_requested' ? 'default' : 'outline'
                                    }
                                    className={
                                      item.decision === 'changes_requested'
                                        ? 'text-white hover:text-white'
                                        : undefined
                                    }
                              onClick={() => {
                                setEditingId(item.id)
                                setDescription(item.description)
                                setQuantity(String(item.quantity))
                                      setUnitAmount(formatCurrencyNumber(item.unitAmount))
                              }}
                            >
                                    {item.decision === 'changes_requested'
                                      ? 'Responder pedido'
                                      : 'Editar'}
                            </Button>
                            {!locked ? (
                                    <Button
                                      size="sm"
                                      variant="ghost"
                                      onClick={() => void handleDeleteItem(item)}
                                    >
                                <Trash2 className="size-3.5" />
                                      Excluir
                              </Button>
                                  ) : null}
                                </>
                            ) : null}
                          </div>
                        ) : null}

                          {hasClientPendingActions && changeRequestItemId === item.id ? (
                            <div className="space-y-3 pt-1">
                              <div className="space-y-1.5">
                                <Label htmlFor={`change-note-${item.id}`}>
                                  O que você gostaria de alterar?
                                </Label>
                                <AutoGrowTextarea
                                  id={`change-note-${item.id}`}
                                  value={changeNote}
                                  onChange={(event) => setChangeNote(event.target.value)}
                                  placeholder="Ex.: reduzir quantidade, trocar descrição, ajustar valor…"
                                />
            </div>
                              <div className="flex justify-end gap-2">
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  disabled={saving}
                                  onClick={() => {
                                    setChangeRequestItemId(null)
                                    setChangeNote('')
                                  }}
                                >
                                  Cancelar
                                </Button>
                                <Button
                                  type="button"
                                  size="sm"
                                  disabled={saving || changeNote.trim().length < 3}
                                  onClick={() => void handleSubmitChangeRequest(item)}
                                >
                                  {saving ? 'Enviando...' : 'Enviar pedido'}
                                </Button>
                              </div>
                            </div>
                          ) : null}
                        </div>
                      )
                    })}
                  </div>
                )}

                {!isClient && (!locked || revisingAfterRequest) ? (
              <form
                className="grid gap-3 border-t pt-4 sm:grid-cols-2"
                onSubmit={(event) => {
                  event.preventDefault()
                  void handleSaveItem()
                }}
              >
                {revisingAfterRequest ? (
                      <p className="text-sm text-muted-foreground sm:col-span-2">
                    Ajuste o item conforme o pedido do cliente. Ao salvar, a linha volta para pendente para nova decisão.
                  </p>
                ) : null}
                <div className="space-y-2">
                  <Label htmlFor="budget-quantity">Quantidade</Label>
                      <Input
                        id="budget-quantity"
                        inputMode="decimal"
                        value={quantity}
                        onChange={(event) => setQuantity(event.target.value)}
                        required
                      />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="budget-unit">Valor unitário</Label>
                      <div className="relative">
                        <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">
                          R$
                        </span>
                        <Input
                          id="budget-unit"
                          inputMode="numeric"
                          className="pl-9"
                          value={unitAmount}
                          onChange={(event) => setUnitAmount(formatCurrencyInput(event.target.value))}
                          placeholder="0,00"
                          required
                        />
                </div>
                    </div>
                <div className="space-y-2 sm:col-span-2">
                  <Label htmlFor="budget-description">Descrição</Label>
                      <AutoGrowTextarea
                        id="budget-description"
                        value={description}
                        onChange={(event) => setDescription(event.target.value)}
                        required
                      />
                </div>
                    <p className="text-xs text-muted-foreground sm:col-span-2">
                      Total da linha:{' '}
                      {money(
                        computeLineAmount(
                          parseDecimalInput(quantity) || 0,
                          parseCurrencyInput(unitAmount) || 0,
                        ),
                      )}
                </p>
                <div className="flex flex-wrap items-center gap-2 sm:col-span-2">
                  {editingId ? (
                    <Button
                      type="button"
                      variant="outline"
                      className={
                        revisingAfterRequest
                          ? 'border-destructive/30 bg-destructive/15 text-destructive hover:bg-destructive/25 hover:text-destructive'
                          : undefined
                      }
                      disabled={saving}
                      onClick={resetItemForm}
                    >
                      {revisingAfterRequest ? 'Cancelar revisão' : 'Cancelar edição'}
                    </Button>
                  ) : null}
                  {!locked ? (
                    <Button
                      type="button"
                      variant="ghost"
                      className="text-destructive hover:text-destructive"
                      disabled={saving}
                      onClick={() => void handleDeleteBudget()}
                    >
                      Excluir rascunho
                    </Button>
                  ) : null}
                  <div className="ml-auto flex flex-wrap items-center gap-2">
                    {!locked ? (
                      <Button
                        type="button"
                        variant="outline"
                        disabled={saving || items.length === 0}
                        onClick={() => void handlePublish()}
                      >
                        Disponibilizar ao cliente
                      </Button>
                    ) : null}
                    <Button type="submit" disabled={saving}>
                      {revisingAfterRequest ? (
                        <Send className="size-4" />
                      ) : (
                        <Plus className="size-4" />
                      )}
                      {revisingAfterRequest
                        ? 'Enviar revisão ao cliente'
                        : editingId
                          ? 'Salvar item'
                          : 'Adicionar item'}
                    </Button>
                  </div>
                </div>
              </form>
            ) : null}
              </div>
            </>
      ) : null}
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(pendingDecision)}
        onOpenChange={(open) => {
          if (!open && !saving) {
            setPendingDecision(null)
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {pendingDecision?.decision === 'approved' ? 'Aprovar item' : 'Rejeitar item'}
            </DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            {pendingDecision?.item.integrationStatus === 'failed'
              ? `Tentar de novo a criação do lançamento financeiro de "${pendingDecision.item.description}"? A aprovação já está registrada.`
                : pendingDecision
                ? pendingDecision.decision === 'approved'
                  ? `Confirmar a aprovação de "${pendingDecision.item.description}"? Após confirmar aqui no site (1ª confirmação), enviaremos um e-mail para você confirmar novamente.`
                  : `Confirmar a rejeição de "${pendingDecision.item.description}"? Essa decisão não poderá ser desfeita.`
                  : null}
          </p>
          <div className="flex justify-end gap-2">
            <Button
              variant="outline"
              disabled={saving}
              onClick={() => {
                setPendingDecision(null)
              }}
            >
              Cancelar
            </Button>
            <Button disabled={saving} onClick={() => void handleConfirmDecision()}>
              {saving ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Confirmando…
                </>
              ) : (
                'Confirmar'
              )}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={emailConfirmedModalOpen} onOpenChange={setEmailConfirmedModalOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader className="items-center text-center sm:items-center">
            <div className="mx-auto mb-1 flex h-12 w-12 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
              <CheckCircle2 className="h-7 w-7" />
            </div>
            <DialogTitle>Orçamento confirmado por e-mail</DialogTitle>
            <DialogDescription>
              Sua confirmação por e-mail foi registrada. A empresa foi notificada.
            </DialogDescription>
          </DialogHeader>
          <div className="flex justify-center pt-1">
            <Button type="button" onClick={() => setEmailConfirmedModalOpen(false)}>
              OK
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}
