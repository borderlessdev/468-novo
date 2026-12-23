import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'
import { toastMovedToTrash } from '@/lib/toast'
import { Building2, CalendarRange, Columns3, Gift, Globe2, LayoutGrid, List, MapPin, Plus, Search, Upload, Utensils, Users } from 'lucide-react'
import { Link } from 'react-router-dom'
import { PageHeader, EmptyState } from '@/components/shared/PageHeader'
import { ConfirmDeleteDialog, useConfirmDelete } from '@/components/shared/ConfirmDeleteDialog'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Skeleton } from '@/components/ui/skeleton'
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
import { VisitorProfileFields } from '@/features/visitors/VisitorProfileFields'
import {
  resolveVisitorFormVariant,
  t,
} from '@/features/visitors/visitorFormConfig'
import {
  EMPTY_VISITOR_PROFILE,
  mergeProfilePatch,
  profileFormToVisitorPayload,
  visitorToProfileForm,
  type VisitorProfileFormValues,
} from '@/features/visitors/visitorProfileModel'
import { describeGift, describeGifts, findSameGift } from '@/features/visitors/giftHistory'
import { GiftHistoryList } from '@/features/visitors/GiftHistoryList'
import { usesValeDashboard } from '@/lib/orgDashboard'
import { parseVisitorWorkbook, visitorIdentityKey } from '@/lib/visitorImport'
import { visitorSchema, parseOptionalNumber } from '@/lib/validations'
import { cn, formatDateTime, formatWeightKgNumber } from '@/lib/utils'
import { useEnforcedExperienceKind } from '@/lib/orgModules'
import { createVisitor, deleteVisitor, listVisitors, updateVisitor } from '@/services/visitors'
import {
  linkVisitorToVisit,
  listVisitIdsForVisitor,
  listVisitVisitors,
} from '@/services/visitVisitors'
import { getVisit, listVisits } from '@/services/visits'
import type { Visit, VisitVisitor, Visitor, VisitorFormVariant } from '@/types'
import { Badge } from '@/components/ui/badge'

type ViewMode = 'table' | 'cards' | 'company'
type GiftRow = {
  name: string
  quantity: string
  notes: string
  visitId: string
  givenAt: string
}
type ExperienceKind = 'visitas' | 'eventos'

const CRM_LAST_VISIT_KEY = 'crm-last-visita-id'
const CRM_LAST_EVENT_KEY = 'crm-last-evento-id'

function crmLastSelectedKey(kind: ExperienceKind) {
  return kind === 'eventos' ? CRM_LAST_EVENT_KEY : CRM_LAST_VISIT_KEY
}

function readCrmLastSelected(kind: ExperienceKind): string {
  return localStorage.getItem(crmLastSelectedKey(kind)) ?? ''
}

function writeCrmLastSelected(kind: ExperienceKind, id: string) {
  if (!id || id === 'todos') {
    localStorage.removeItem(crmLastSelectedKey(kind))
    return
  }
  localStorage.setItem(crmLastSelectedKey(kind), id)
}

function matchesCrmExperienceKind(visit: Visit, kind: ExperienceKind) {
  return kind === 'eventos' ? visit.eventKind === 'evento' : visit.eventKind !== 'evento'
}

export function VisitorsPage() {
  const { user, isAdmin, role, canWrite } = useAuth()
  const { activeOrgId, activeOrg } = useOrg()
  const isValeOrg = usesValeDashboard(activeOrg)
  const [loading, setLoading] = useState(true)
  const [visitors, setVisitors] = useState<Visitor[]>([])
  const [visits, setVisits] = useState<Visit[]>([])
  const [search, setSearch] = useState('')
  const [experienceKind, setExperienceKind] = useState<ExperienceKind>(() => {
    const saved = localStorage.getItem('crm-experience-kind')
    return saved === 'eventos' ? 'eventos' : 'visitas'
  })
  const orgModules = useEnforcedExperienceKind(experienceKind, setExperienceKind)
  const [visitFilter, setVisitFilter] = useState<string>(() => {
    const kind =
      localStorage.getItem('crm-experience-kind') === 'eventos' ? 'eventos' : 'visitas'
    return readCrmLastSelected(kind) || 'todos'
  })
  const lastByKindRef = useRef<Record<ExperienceKind, string>>({
    visitas: readCrmLastSelected('visitas'),
    eventos: readCrmLastSelected('eventos'),
  })
  const [visitVisitorIds, setVisitVisitorIds] = useState<Set<string> | null>(null)
  const [visitRegistrationByVisitorId, setVisitRegistrationByVisitorId] = useState<Record<string, VisitVisitor>>({})
  const [viewMode, setViewMode] = useState<ViewMode>(() => {
    const saved = localStorage.getItem('visitors-view-mode')
    return saved === 'table' || saved === 'cards' || saved === 'company' ? saved : 'table'
  })
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState<Visitor | null>(null)
  const [visitHistory, setVisitHistory] = useState<{ id: string; title: string }[]>([])
  const [saving, setSaving] = useState(false)
  const [gifts, setGifts] = useState<GiftRow[]>([])
  const [profile, setProfile] = useState<VisitorProfileFormValues>(EMPTY_VISITOR_PROFILE)
  const [formVariant, setFormVariant] = useState<VisitorFormVariant>('vip')
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<'name' | 'document', string>>>({})
  const deleteDialog = useConfirmDelete<{ id: string; name: string }>()
  const importInputRef = useRef<HTMLInputElement>(null)
  const [importing, setImporting] = useState(false)

  const changeViewMode = (mode: ViewMode) => {
    setViewMode(mode)
    localStorage.setItem('visitors-view-mode', mode)
  }

  const rememberSelection = (kind: ExperienceKind, id: string) => {
    lastByKindRef.current[kind] = id === 'todos' ? '' : id
    writeCrmLastSelected(kind, id)
  }

  const changeVisitFilter = (id: string) => {
    setVisitFilter(id)
    rememberSelection(experienceKind, id)
  }

  const changeExperienceKind = (kind: ExperienceKind) => {
    if (kind === experienceKind) return

    if (visitFilter && visitFilter !== 'todos') {
      rememberSelection(experienceKind, visitFilter)
    }

    setExperienceKind(kind)
    localStorage.setItem('crm-experience-kind', kind)

    const remembered = lastByKindRef.current[kind] || readCrmLastSelected(kind)
    const match = remembered
      ? visits.find((visit) => visit.id === remembered && matchesCrmExperienceKind(visit, kind))
      : undefined

    setVisitFilter(match ? match.id : 'todos')
  }

  const filteredVisits = useMemo(
    () => visits.filter((visit) => matchesCrmExperienceKind(visit, experienceKind)),
    [visits, experienceKind],
  )

  // Se a lista carregar depois, reaplica a última seleção do tipo atual.
  useEffect(() => {
    if (visits.length === 0) return
    if (visitFilter !== 'todos') {
      const stillValid = visits.some(
        (visit) => visit.id === visitFilter && matchesCrmExperienceKind(visit, experienceKind),
      )
      if (stillValid) return
    }
    const remembered = lastByKindRef.current[experienceKind] || readCrmLastSelected(experienceKind)
    if (!remembered) {
      if (visitFilter !== 'todos') setVisitFilter('todos')
      return
    }
    const match = visits.find(
      (visit) => visit.id === remembered && matchesCrmExperienceKind(visit, experienceKind),
    )
    if (match) setVisitFilter(match.id)
    else if (visitFilter !== 'todos') setVisitFilter('todos')
  }, [visits, experienceKind, visitFilter])

  const load = useCallback(async (options?: { showLoading?: boolean }) => {
    if (!user || !activeOrgId) return
    const showLoading = options?.showLoading ?? false
    if (showLoading) setLoading(true)
    try {
      const [visitorList, visitList] = await Promise.all([
        listVisitors(activeOrgId),
        listVisits(activeOrgId, user.uid, isAdmin, role),
      ])
      setVisitors(visitorList)
      setVisits(visitList)
    } catch (error) {
      console.error(error)
      toast.error('Erro ao carregar visitantes')
    } finally {
      if (showLoading) setLoading(false)
    }
  }, [user, activeOrgId, isAdmin, role])

  useEffect(() => {
    void load({ showLoading: true })
  }, [load])

  useEffect(() => {
    if (visitFilter === 'todos') {
      setVisitVisitorIds(null)
      setVisitRegistrationByVisitorId({})
      return
    }
    let cancelled = false
    void (async () => {
      try {
        const visit = visits.find((item) => item.id === visitFilter)
        const links = await listVisitVisitors(
          visitFilter,
          visit?.ownerId ?? user?.uid,
          isAdmin,
        )
        if (!cancelled) {
          setVisitVisitorIds(new Set(links.map((link) => link.visitorId)))
          setVisitRegistrationByVisitorId(
            Object.fromEntries(links.map((link) => [link.visitorId, link])),
          )
        }
      } catch (error) {
        console.error(error)
        if (!cancelled) setVisitVisitorIds(new Set())
        if (!cancelled) setVisitRegistrationByVisitorId({})
      }
    })()
    return () => {
      cancelled = true
    }
  }, [visitFilter, visits, user?.uid, isAdmin])

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase()
    return visitors.filter((v) => {
      const visitOk = visitVisitorIds == null || visitVisitorIds.has(v.id)
      if (!visitOk) return false
      if (!term) return true
      return (
        v.name.toLowerCase().includes(term) ||
        v.document.toLowerCase().includes(term) ||
        (v.company ?? '').toLowerCase().includes(term) ||
        (v.gifts ?? []).some((g) => g.name.toLowerCase().includes(term))
      )
    })
  }, [visitors, search, visitVisitorIds])

  const handleImportFile = async (file: File) => {
    if (!user || !activeOrgId || !canWrite) return
    setImporting(true)
    try {
      const rows = parseVisitorWorkbook(await file.arrayBuffer())
      if (rows.length === 0) {
        toast.error('Nenhum visitante válido encontrado na planilha')
        return
      }
      const existingByDocument = new Map(
        visitors
          .map((item) => [visitorIdentityKey(item), item] as const)
          .filter(([key]) => key),
      )
      let created = 0
      let skipped = 0
      for (const row of rows) {
        const key = visitorIdentityKey(row)
        if (existingByDocument.has(key)) {
          skipped += 1
          continue
        }
        const id = await createVisitor(user.uid, activeOrgId, row)
        existingByDocument.set(key, { ...row, id, ownerId: user.uid, orgId: activeOrgId })
        created += 1
      }
      await load()
      toast.success(
        `${created} visitante(s) importado(s)${skipped ? ` · ${skipped} já estavam no CRM` : ''}`,
      )
    } catch (error) {
      console.error(error)
      toast.error(
        error instanceof Error ? error.message : 'Não foi possível importar a planilha',
      )
    } finally {
      setImporting(false)
      if (importInputRef.current) importInputRef.current.value = ''
    }
  }

  const openCreate = () => {
    if (!canWrite) return
    setEditing(null)
    setVisitHistory([])
    setGifts([])
    setProfile(EMPTY_VISITOR_PROFILE)
    setFieldErrors({})
    const filteredVisit = visits.find((item) => item.id === visitFilter)
    setFormVariant(
      filteredVisit
        ? resolveVisitorFormVariant(filteredVisit.eventKind)
        : 'vip',
    )
    setOpen(true)
  }

  const [pendingExisting, setPendingExisting] = useState<Visitor | null>(null)
  const openExisting = (visitor: Visitor) => {
    setPendingExisting(null)
    toast.info('Abrindo cadastro já existente')
    void openEdit(visitor)
  }
  const handlePickExisting = (visitor: Visitor) => {
    const draftFields = Object.entries(profile).filter(([key]) => key !== 'name')
    const hasDraft =
      gifts.length > 0 ||
      draftFields.some(
        ([key, value]) =>
          JSON.stringify(value) !==
          JSON.stringify(EMPTY_VISITOR_PROFILE[key as keyof VisitorProfileFormValues]),
      )
    if (hasDraft) setPendingExisting(visitor)
    else openExisting(visitor)
  }

  const openEdit = async (visitor: Visitor) => {
    if (!canWrite) return
    setEditing(visitor)
    setGifts(
      (visitor.gifts ?? []).map((g) => ({
        name: g.name,
        quantity: g.quantity != null ? String(g.quantity) : '',
        notes: g.notes ?? '',
        visitId: g.visitId ?? '',
        givenAt: g.givenAt ?? '',
      })),
    )
    setProfile(visitorToProfileForm(visitor))
    setFieldErrors({})
    setFormVariant('vip')
    setOpen(true)
    if (user) {
      if (!activeOrgId) {
        setVisitHistory([])
        return
      }
      try {
        const ids = await listVisitIdsForVisitor(visitor.id, activeOrgId, user.uid, isAdmin, role)
        const linkedVisits = await Promise.all(ids.map((id) => getVisit(id)))
        const active = linkedVisits.filter(Boolean) as Visit[]
        setVisitHistory(active.map((v) => ({ id: v.id, title: v.title })))
        const withKind = active.find((v) => v.eventKind)
        if (withKind) {
          setFormVariant(resolveVisitorFormVariant(withKind.eventKind))
        }
      } catch {
        setVisitHistory([])
      }
    }
  }

  const onSubmit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!user || !activeOrgId || !canWrite) return
    const parsed = visitorSchema.safeParse({
      name: profile.name,
      document: profile.document,
      cpf: profile.cpf,
      passport: profile.passport,
      company: profile.company,
      role: profile.role,
      country: profile.country,
      nationality: profile.nationality,
      sex: profile.sex || '',
      birthDate: profile.birthDate,
      phone: profile.phone,
      email: profile.email,
      emergencyPhone: profile.emergencyPhone,
      whatsapp: profile.whatsapp,
      language: profile.language,
      neighborhood: profile.neighborhood,
      weightKg: profile.weightKg,
      shoeSize: profile.shoeSize,
      shirtSize: profile.shirtSize,
      dietaryHasRestriction: profile.dietaryHasRestriction,
      dietaryRestriction: profile.dietaryRestriction,
      mobilityReduced: profile.mobilityReduced,
      mobilityNotes: profile.mobilityNotes,
      comorbidity: profile.comorbidity,
      comorbidityNotes: profile.comorbidityNotes,
      specialAttention: profile.specialAttention,
      specialAttentionNotes: profile.specialAttentionNotes,
      fliesByAir: profile.fliesByAir,
      hasFlightData: profile.hasFlightData,
      hotelName: profile.hotelName,
      notes: profile.notes,
    })
    if (!parsed.success) {
      const nextErrors: Partial<Record<'name' | 'document', string>> = {}
      for (const issue of parsed.error.issues) {
        const key = issue.path[0]
        if (key === 'name' || key === 'document') nextErrors[key] = issue.message
      }
      setFieldErrors(nextErrors)
      toast.error('Revise os campos obrigatórios')
      return
    }
    setFieldErrors({})
    setSaving(true)
    const payload = {
      ...profileFormToVisitorPayload(profile),
      gifts: gifts
        .filter((g) => g.name.trim())
        .map((g) => {
          const previous = editing?.gifts?.find(
            (item) => item.visitId === g.visitId && item.visitTitle,
          )
          return {
            name: g.name.trim(),
            quantity: parseOptionalNumber(g.quantity),
            notes: g.notes || undefined,
            visitId: g.visitId || undefined,
            visitTitle: g.visitId
              ? visits.find((v) => v.id === g.visitId)?.title ?? previous?.visitTitle
              : undefined,
            givenAt: g.givenAt || undefined,
          }
        }),
    }
    try {
      if (editing) {
        await updateVisitor(editing.id, {
          ...payload,
          lgpdConsent: editing.lgpdConsent,
          lgpdConsentAt: editing.lgpdConsentAt,
        })
        toast.success('Visitante atualizado')
      } else {
        const visitorId = await createVisitor(user.uid, activeOrgId, payload)
        const shouldLink = visitFilter !== 'todos'
        if (shouldLink) {
          await linkVisitorToVisit(user.uid, visitFilter, visitorId)
          setVisitVisitorIds((prev) => {
            const next = new Set(prev ?? [])
            next.add(visitorId)
            return next
          })
        }
        toast.success(
          shouldLink
            ? 'Visitante criado e vinculado à experiência'
            : 'Visitante criado',
        )
      }
      setOpen(false)
      await load()
    } catch (error) {
      console.error(error)
      toast.error(
        error instanceof Error ? error.message : 'Não foi possível salvar',
      )
    } finally {
      setSaving(false)
    }
  }

  const handleDeleteConfirm = () => {
    void deleteDialog.confirm(async (item) => {
      if (!user || !canWrite) return
      try {
        await deleteVisitor(item.id, user.uid)
        toastMovedToTrash('Visitante movido para a lixeira')
        await load()
      } catch (error) {
        console.error(error)
        toast.error('Não foi possível excluir')
        throw error
      }
    })
  }

  const experienceNoun = experienceKind === 'eventos' ? 'evento' : 'visita'
  const experienceNounPlural = experienceKind === 'eventos' ? 'eventos' : 'visitas'

  return (
    <div className="animate-fade-in space-y-5">
      <PageHeader
        title="CRM"
        description={`${filtered.length} visitante${filtered.length === 1 ? '' : 's'} · ${experienceNounPlural}`}
        actions={
          canWrite ? (
            <>
              <input
                ref={importInputRef}
                type="file"
                accept=".xlsx,.xls,.csv"
                className="hidden"
                onChange={(event) => {
                  const file = event.target.files?.[0]
                  if (file) void handleImportFile(file)
                }}
              />
              <Button
                type="button"
                variant="outline"
                disabled={importing}
                onClick={() => importInputRef.current?.click()}
              >
                <Upload className="h-4 w-4" />
                {importing ? 'Importando...' : 'Importar'}
              </Button>
              <Button onClick={openCreate}>
                <Plus className="h-4 w-4" />
                Novo visitante
              </Button>
            </>
          ) : undefined
        }
      />

      <div
        className="flex h-10 w-fit items-center gap-1 rounded-lg border border-border/70 bg-muted/25 p-1"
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

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 flex-1 flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative min-w-[12rem] max-w-md flex-1">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              className="pl-9"
              placeholder="Buscar por nome ou documento"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              aria-label="Buscar visitantes"
            />
          </div>
          <AppSelect
            value={visitFilter}
            onValueChange={changeVisitFilter}
            searchable
            searchPlaceholder={`Buscar ${experienceNoun}…`}
            placeholder={`Filtrar por ${experienceNoun}`}
            emptyMessage={`Nenhum ${experienceNoun} cadastrado ainda.`}
            triggerClassName="sm:w-64"
            leadingOption={{
              value: 'todos',
              label: `Tod${experienceKind === 'eventos' ? 'os' : 'as'} ${experienceNounPlural}`,
            }}
            options={filteredVisits.map((visit) => ({
              value: visit.id,
              label: visit.title,
            }))}
          />
        </div>
        <div
          className="flex h-10 shrink-0 items-center gap-1 rounded-lg border border-border/70 bg-muted/25 p-1"
          aria-label="Modo de visualização"
        >
          {([
            { value: 'table', label: 'Tabela', icon: List },
            { value: 'cards', label: 'Cards', icon: LayoutGrid },
            { value: 'company', label: 'Empresa', icon: Columns3 },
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

      <Card className={viewMode === 'company' ? 'border-0 bg-transparent shadow-none' : undefined}>
        <CardContent className="p-0">
          {loading ? (
            <div className="space-y-3 p-4">
              {Array.from({ length: 4 }).map((_, i) => (
                <Skeleton key={i} className="h-12 w-full" />
              ))}
            </div>
          ) : filtered.length === 0 ? (
            <div className="p-4">
              <EmptyState
                icon={Users}
                title="Nenhum visitante"
                description="Cadastre visitantes para associá-los às visitas."
                action={
                  canWrite ? (
                    <Button onClick={openCreate}>
                      <Plus className="h-4 w-4" />
                      Novo visitante
                    </Button>
                  ) : undefined
                }
              />
            </div>
          ) : viewMode === 'cards' ? (
            <div className="grid gap-4 p-4 sm:grid-cols-2 xl:grid-cols-3">
              {filtered.map((visitor) => (
                <article key={visitor.id} className="flex min-h-56 flex-col rounded-xl border border-border/70 bg-card p-5 transition-all hover:-translate-y-0.5 hover:border-primary/30 hover:shadow-md">
                  <div className="flex items-start gap-3">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary/10 font-semibold text-primary">
                      {visitor.name.trim().charAt(0).toUpperCase() || '?'}
                    </div>
                    <div className="min-w-0">
                      <h2 className="truncate font-semibold">{visitor.name}</h2>
                      <p className="truncate text-sm text-muted-foreground">{visitor.role || 'Cargo não informado'}</p>
                    </div>
                  </div>
                  <div className="mt-5 space-y-2 text-sm text-muted-foreground">
                    <div className="flex items-center gap-2"><Building2 className="h-4 w-4" />{visitor.company || 'Empresa não informada'}</div>
                    <div className="flex items-center gap-2"><Globe2 className="h-4 w-4" />{visitor.country || 'País não informado'}</div>
                    {visitor.dietaryRestriction ? <div className="flex items-start gap-2 text-amber-700 dark:text-amber-400"><Utensils className="mt-0.5 h-4 w-4 shrink-0" />{visitor.dietaryRestriction}</div> : null}
                    {(visitor.gifts?.length ?? 0) > 0 ? <div className="flex items-start gap-2 text-primary"><Gift className="mt-0.5 h-4 w-4 shrink-0" />{visitor.gifts!.map(describeGift).join('; ')}</div> : null}
                    {visitor.lgpdConsent ? (
                      <Badge variant="outline" className="font-normal">
                        LGPD · {visitor.lgpdConsentAt ? formatDateTime(visitor.lgpdConsentAt) : 'ok'}
                      </Badge>
                    ) : null}
                  </div>
                  {canWrite ? (
                    <div className="mt-auto flex gap-2 pt-5">
                      <Button size="sm" variant="outline" className="flex-1" onClick={() => void openEdit(visitor)}>Editar</Button>
                      <Button size="sm" variant="destructive" className="flex-1" onClick={() => deleteDialog.requestDelete({ id: visitor.id, name: visitor.name })}>Excluir</Button>
                    </div>
                  ) : null}
                </article>
              ))}
            </div>
          ) : viewMode === 'company' ? (
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {Array.from(new Set(filtered.map((visitor) => visitor.company?.trim() || 'Sem empresa')))
                .sort((a, b) => a.localeCompare(b, 'pt-BR'))
                .map((company) => {
                  const companyVisitors = filtered.filter((visitor) => (visitor.company?.trim() || 'Sem empresa') === company)
                  return (
                    <section key={company} className="rounded-xl border bg-muted/20 p-3">
                      <header className="mb-3 flex items-center justify-between gap-2 px-1">
                        <div className="flex min-w-0 items-center gap-2">
                          <Building2 className="h-4 w-4 shrink-0 text-primary" />
                          <h2 className="truncate text-sm font-semibold">{company}</h2>
                        </div>
                        <span className="rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">{companyVisitors.length}</span>
                      </header>
                      <div className="space-y-3">
                        {companyVisitors.map((visitor) => (
                          <article key={visitor.id} className="rounded-lg border bg-card p-3 shadow-sm transition-all hover:border-primary/30 hover:shadow-md">
                            <div className="flex items-start gap-2">
                              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary">{visitor.name.trim().charAt(0).toUpperCase() || '?'}</div>
                              <div className="min-w-0 flex-1">
                                <p className="truncate text-sm font-medium">{visitor.name}</p>
                                <p className="truncate text-xs text-muted-foreground">{visitor.role || visitor.country || 'Sem detalhes'}</p>
                              </div>
                            </div>
                            {canWrite ? (
                              <div className="mt-3 flex gap-2 border-t pt-3">
                                <Button size="sm" variant="ghost" className="h-7 flex-1" onClick={() => void openEdit(visitor)}>Editar</Button>
                                <Button size="sm" variant="ghost" className="h-7 flex-1 text-destructive hover:text-destructive" onClick={() => deleteDialog.requestDelete({ id: visitor.id, name: visitor.name })}>Excluir</Button>
                              </div>
                            ) : null}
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
              {filtered.map((visitor) => (
                <div
                  key={visitor.id}
                  className="rounded-lg border border-border p-4"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-medium">{visitor.name}</p>
                      <p className="mt-1 text-sm text-muted-foreground">
                        {visitor.company || '—'}
                        {visitor.role ? ` · ${visitor.role}` : ''}
                      </p>
                      {(visitor.gifts?.length ?? 0) > 0 ? (
                        <p className="mt-1 text-xs text-primary">
                          {visitor.gifts!.length} brinde(s):{' '}
                          {visitor.gifts!.map(describeGift).join('; ')}
                        </p>
                      ) : null}
                      <p className="mt-1 text-xs text-muted-foreground">
                        {visitor.country || 'Brasil'}
                        {visitor.dietaryRestriction
                          ? ` · ${visitor.dietaryRestriction}`
                          : ''}
                      </p>
                    </div>
                  </div>
                  {canWrite ? (
                    <div className="mt-3 flex gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        className="flex-1"
                        onClick={() => void openEdit(visitor)}
                      >
                        Editar
                      </Button>
                      <Button
                        size="sm"
                        variant="destructive"
                        className="flex-1"
                        onClick={() => deleteDialog.requestDelete({ id: visitor.id, name: visitor.name })}
                      >
                        Excluir
                      </Button>
                    </div>
                  ) : null}
                </div>
              ))}
            </div>
            <div className="hidden overflow-x-auto md:block">
              <table className="min-w-full text-sm">
                <thead className="border-b bg-muted/40 text-left text-muted-foreground">
                  <tr>
                    <th className="px-4 py-3 font-medium">Nome</th>
                    <th className="px-4 py-3 font-medium">Empresa</th>
                    <th className="px-4 py-3 font-medium">Cargo</th>
                    <th className="px-4 py-3 font-medium">País</th>
                    <th className="px-4 py-3 font-medium">Peso</th>
                    <th className="px-4 py-3 font-medium">Nº calçado</th>
                    <th className="px-4 py-3 font-medium">Restrição alimentar</th>
                    <th className="px-4 py-3 font-medium">Brindes</th>
                    {visitFilter !== 'todos' ? <th className="px-4 py-3 font-medium">Inscrição</th> : null}
                    {canWrite ? (
                      <th className="px-4 py-3 font-medium">Ações</th>
                    ) : null}
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((visitor) => (
                    <tr key={visitor.id} className="border-b last:border-0">
                      <td className="px-4 py-3 font-medium">{visitor.name}</td>
                      <td className="px-4 py-3">{visitor.company || '—'}</td>
                      <td className="px-4 py-3">{visitor.role || '—'}</td>
                      <td className="px-4 py-3">{visitor.country || 'Brasil'}</td>
                      <td className="px-4 py-3">
                        {visitor.weightKg != null ? `${formatWeightKgNumber(visitor.weightKg)} kg` : '—'}
                      </td>
                      <td className="px-4 py-3">{visitor.shoeSize ?? '—'}</td>
                      <td className="px-4 py-3">
                        {visitor.dietaryRestriction || 'Nenhuma'}
                      </td>
                      <td className="px-4 py-3">
                        {(visitor.gifts?.length ?? 0) > 0
                          ? visitor.gifts!.map(describeGift).join('; ')
                          : '—'}
                      </td>
                      {visitFilter !== 'todos' ? (
                        <td className="px-4 py-3">
                          {(() => {
                            const status = visitRegistrationByVisitorId[visitor.id]?.registrationStatus
                            if (!status) return '—'
                            return status === 'pending_review'
                              ? 'Aguardando análise'
                              : status === 'approved_pending_confirmation'
                                ? 'Aprovado · aguardando confirmação'
                                : status === 'confirmed'
                                  ? 'Presença confirmada'
                                  : 'Recusado'
                          })()}
                        </td>
                      ) : null}
                      {canWrite ? (
                        <td className="px-4 py-3">
                          <div className="flex gap-2">
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => void openEdit(visitor)}
                            >
                              Editar
                            </Button>
                            <Button
                              size="sm"
                              variant="destructive"
                              onClick={() => deleteDialog.requestDelete({ id: visitor.id, name: visitor.name })}
                            >
                              Excluir
                            </Button>
                          </div>
                        </td>
                      ) : null}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            </>
          )}
        </CardContent>
      </Card>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>
              {editing ? 'Editar visitante' : 'Novo visitante'}
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={(e) => void onSubmit(e)} className="space-y-4">
            <div className="space-y-2">
              <Label>{t('formProfile', 'pt')}</Label>
              <Select
                value={formVariant}
                onValueChange={(value) =>
                  setFormVariant(value as VisitorFormVariant)
                }
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="vip">{t('profileVip', 'pt')}</SelectItem>
                  <SelectItem value="comunidade">
                    {t('profileComunidade', 'pt')}
                  </SelectItem>
                  <SelectItem value="geral">{t('profileGeral', 'pt')}</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <VisitorProfileFields
              values={profile}
              onChange={(patch) => setProfile((prev) => mergeProfilePatch(prev, patch))}
              variant={formVariant}
              locale="pt"
              showCountry
              showCostCenter={isValeOrg}
              errors={fieldErrors}
              existingVisitors={editing ? undefined : visitors}
              onPickExisting={editing ? undefined : handlePickExisting}
            />

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label>Brindes</Label>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    setGifts((prev) => [
                      ...prev,
                      {
                        name: '',
                        quantity: '',
                        notes: '',
                        visitId: visitFilter !== 'todos' ? visitFilter : '',
                        givenAt: new Date().toISOString().slice(0, 10),
                      },
                    ])
                  }
                >
                  Adicionar
                </Button>
              </div>
              {editing ? <GiftHistoryList gifts={editing.gifts} /> : null}
              {gifts.length === 0 ? (
                <p className="text-xs text-muted-foreground">Nenhum brinde cadastrado.</p>
              ) : (
                <div className="space-y-2">
                  {gifts.map((gift, index) => {
                    const repeated = findSameGift(
                      gifts
                        .filter((_, i) => i !== index)
                        .map((g) => ({
                          name: g.name,
                          visitId: g.visitId || undefined,
                          visitTitle: visits.find((v) => v.id === g.visitId)?.title,
                          givenAt: g.givenAt || undefined,
                        })),
                      gift.name,
                      gift.visitId || undefined,
                    )
                    return (
                    <div key={index} className="grid gap-2 rounded-lg border p-2 sm:grid-cols-3">
                      <div className="grid gap-2 sm:col-span-3 sm:grid-cols-[1fr_10rem]">
                        <AppSelect
                          value={gift.visitId || 'none'}
                          onValueChange={(value) =>
                            setGifts((prev) =>
                              prev.map((g, i) =>
                                i === index
                                  ? { ...g, visitId: value === 'none' ? '' : value }
                                  : g,
                              ),
                            )
                          }
                          searchable
                          searchPlaceholder="Buscar visita ou evento…"
                          placeholder="Visita/evento da entrega"
                          leadingOption={{ value: 'none', label: 'Sem visita vinculada' }}
                          options={visits.map((v) => ({
                            value: v.id,
                            label: v.title,
                            searchLabel: v.title,
                          }))}
                        />
                        <Input
                          type="date"
                          aria-label="Data da entrega"
                          value={gift.givenAt}
                          onChange={(e) =>
                            setGifts((prev) =>
                              prev.map((g, i) =>
                                i === index ? { ...g, givenAt: e.target.value } : g,
                              ),
                            )
                          }
                        />
                      </div>
                      {repeated.length > 0 ? (
                        <p className="text-xs text-amber-700 dark:text-amber-400 sm:col-span-3">
                          Já recebeu este brinde: {describeGifts(repeated)}
                        </p>
                      ) : null}
                      <Input
                        placeholder="Nome"
                        value={gift.name}
                        onChange={(e) =>
                          setGifts((prev) =>
                            prev.map((g, i) =>
                              i === index ? { ...g, name: e.target.value } : g,
                            ),
                          )
                        }
                      />
                      <Input
                        placeholder="Qtd"
                        value={gift.quantity}
                        onChange={(e) =>
                          setGifts((prev) =>
                            prev.map((g, i) =>
                              i === index ? { ...g, quantity: e.target.value } : g,
                            ),
                          )
                        }
                      />
                      <div className="flex gap-2">
                        <Input
                          placeholder="Obs"
                          value={gift.notes}
                          onChange={(e) =>
                            setGifts((prev) =>
                              prev.map((g, i) =>
                                i === index ? { ...g, notes: e.target.value } : g,
                              ),
                            )
                          }
                        />
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => setGifts((prev) => prev.filter((_, i) => i !== index))}
                        >
                          Remover
                        </Button>
                      </div>
                    </div>
                    )
                  })}
                </div>
              )}
            </div>
            {editing && visitHistory.length > 0 ? (
              <div className="space-y-2">
                <Label>Histórico de visitas</Label>
                <ul className="space-y-1 rounded-lg border p-3 text-sm">
                  {visitHistory.map((visit) => (
                    <li key={visit.id}>
                      <Link to={`/experiencias/${visit.id}`} className="text-primary hover:underline">
                        {visit.title}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
            {editing?.lgpdConsent ? (
              <div className="space-y-1 rounded-lg border bg-muted/30 px-3 py-2 text-sm">
                <p className="font-medium">Aceite LGPD registrado</p>
                <p className="text-muted-foreground">
                  {editing.lgpdConsentAt
                    ? `Data/hora do aceite: ${formatDateTime(editing.lgpdConsentAt)}`
                    : 'Consentimento confirmado (sem horário no registro).'}
                </p>
              </div>
            ) : null}
            <div className="flex justify-end gap-2">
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

      <ConfirmDeleteDialog
        open={deleteDialog.open}
        onOpenChange={deleteDialog.handleOpenChange}
        itemName={deleteDialog.target?.name}
        loading={deleteDialog.loading}
        onConfirm={handleDeleteConfirm}
      />

      <ConfirmDeleteDialog
        open={Boolean(pendingExisting)}
        onOpenChange={(value) => {
          if (!value) setPendingExisting(null)
        }}
        title="Abrir cadastro existente?"
        description={`Os dados digitados neste novo cadastro serão descartados e o cadastro de ${pendingExisting?.name ?? ''} será aberto.`}
        confirmLabel="Abrir cadastro"
        onConfirm={() => {
          if (pendingExisting) openExisting(pendingExisting)
        }}
      />
    </div>
  )
}
