import { useCallback, useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import {
  CalendarDays,
  ChevronDown,
  ChevronUp,
  ClipboardList,
  Clock,
  FileText,
  LayoutGrid,
  List,
  ListTodo,
  MapPin,
  MoreVertical,
  Pencil,
  Plus,
  Table2,
  Trash2,
  X,
} from 'lucide-react'
import { PageHeader, EmptyState } from '@/components/shared/PageHeader'
import { ConfirmDeleteDialog, useConfirmDelete } from '@/components/shared/ConfirmDeleteDialog'
import { AppSelect } from '@/components/shared/AppSelect'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Popover, PopoverAnchor, PopoverContent } from '@/components/ui/popover'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { Textarea } from '@/components/ui/textarea'
import { useAuth } from '@/contexts/AuthContext'
import { useOrg } from '@/contexts/OrgContext'
import {
  DOCUMENT_CATEGORIES,
  PLAYBOOK_ITEM_KINDS,
  PLAYBOOK_PHASES,
} from '@/lib/constants'
import {
  VISIT_EVENT_KINDS,
  playbookVisitTypeLabel,
  visitEventKindLabel,
} from '@/lib/visitEvent'
import { playbookSchema } from '@/lib/validations'
import { listOrganizationMembers } from '@/services/organizations'
import {
  createPlaybook,
  deletePlaybook,
  listPlaybooks,
  updatePlaybook,
} from '@/services/playbooks'
import { getUsersByIds } from '@/services/users'
import type {
  DocumentCategory,
  Playbook,
  PlaybookItem,
  PlaybookItemKind,
  PlaybookPhase,
  UserProfile,
} from '@/types'

type PlaybookDraft = {
  name: string
  visitType: string
  description: string
  items: PlaybookItem[]
}

type PlaybookViewMode = 'cards' | 'list' | 'table'

const PLAYBOOK_VIEW_MODE_KEY = 'playbooks-view-mode'

function readPlaybookViewMode(): PlaybookViewMode {
  try {
    const stored = localStorage.getItem(PLAYBOOK_VIEW_MODE_KEY)
    if (stored === 'cards' || stored === 'list' || stored === 'table') return stored
  } catch {
    /* ignore */
  }
  return 'cards'
}

const emptyDraft = (): PlaybookDraft => ({
  name: '',
  visitType: '',
  description: '',
  items: [],
})

function newItem(order: number): PlaybookItem {
  return {
    id: crypto.randomUUID(),
    kind: 'task',
    phase: 'preparacao',
    title: '',
    offsetDays: 0,
    order,
  }
}

function kindLabel(kind: PlaybookItemKind) {
  return PLAYBOOK_ITEM_KINDS.find((item) => item.value === kind)?.label ?? kind
}

function phaseLabel(phase: PlaybookPhase) {
  return PLAYBOOK_PHASES.find((item) => item.value === phase)?.label ?? phase
}

function formatOffset(days: number) {
  if (days === 0) return 'No dia da visita'
  if (days > 0) return `${days} dia${days === 1 ? '' : 's'} depois`
  const abs = Math.abs(days)
  return `${abs} dia${abs === 1 ? '' : 's'} antes`
}

function formatStartTime(startTime?: string) {
  if (!startTime) return null
  const match = startTime.match(/^(\d{1,2}):(\d{2})/)
  if (!match) return startTime
  return `${match[1].padStart(2, '0')}:${match[2]}`
}

function formatDuration(minutes?: number) {
  if (!minutes || minutes <= 0) return null
  if (minutes < 60) return `${minutes} min`
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  if (rest === 0) return `${hours} h`
  return `${hours} h ${rest} min`
}

function itemHasFilledInputs(item: PlaybookItem) {
  return Boolean(
    item.title.trim() ||
      item.description?.trim() ||
      item.assigneeName?.trim() ||
      item.assigneeId ||
      item.location?.trim() ||
      item.startTime ||
      item.durationMinutes != null ||
      item.offsetDays !== 0 ||
      item.documentCategory ||
      item.kind !== 'task' ||
      item.phase !== 'preparacao',
  )
}

function memberInitials(name: string) {
  return name
    .split(' ')
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase()
}

function AssigneeOptionLabel({
  name,
  photoURL,
}: {
  name: string
  photoURL?: string | null
}) {
  return (
    <span className="flex min-w-0 items-center gap-2">
      <Avatar className="h-7 w-7 shrink-0 ring-1 ring-border/50">
        {photoURL ? <AvatarImage src={photoURL} alt={`Foto de ${name}`} /> : null}
        <AvatarFallback className="bg-primary/10 text-[10px] font-semibold text-primary">
          {memberInitials(name) || '?'}
        </AvatarFallback>
      </Avatar>
      <span className="min-w-0 truncate">{name}</span>
    </span>
  )
}

function draftHasFilledInputs(draft: PlaybookDraft) {
  return Boolean(
    draft.name.trim() ||
      draft.visitType.trim() ||
      draft.description.trim() ||
      draft.items.length > 0,
  )
}

export function PlaybooksPage() {
  const { user, canWrite, isClient } = useAuth()
  const { activeOrgId } = useOrg()
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [playbooks, setPlaybooks] = useState<Playbook[]>([])
  const [editorOpen, setEditorOpen] = useState(false)
  const [editing, setEditing] = useState<Playbook | null>(null)
  const [draft, setDraft] = useState<PlaybookDraft>(emptyDraft)
  const [formError, setFormError] = useState<string | null>(null)
  const [confirmRemoveItemId, setConfirmRemoveItemId] = useState<string | null>(null)
  const [confirmCloseEditor, setConfirmCloseEditor] = useState(false)
  const [teamMembers, setTeamMembers] = useState<UserProfile[]>([])
  const [viewMode, setViewMode] = useState<PlaybookViewMode>(() => readPlaybookViewMode())
  const deleteDialog = useConfirmDelete<Playbook>()

  const changeViewMode = (mode: PlaybookViewMode) => {
    setViewMode(mode)
    try {
      localStorage.setItem(PLAYBOOK_VIEW_MODE_KEY, mode)
    } catch {
      /* ignore */
    }
  }

  const phaseBadges = (playbook: Playbook) =>
    PLAYBOOK_PHASES.map((phase) => {
      const count = playbook.items.filter((item) => item.phase === phase.value).length
      if (!count) return null
      return (
        <Badge key={phase.value} variant="outline">
          {phase.label}: {count}
        </Badge>
      )
    })

  const kindSummary = (playbook: Playbook) =>
    PLAYBOOK_ITEM_KINDS.map((kind) => {
      const count = playbook.items.filter((item) => item.kind === kind.value).length
      return count > 0 ? `${count} ${kind.label.toLowerCase()}${count === 1 ? '' : 's'}` : null
    })
      .filter(Boolean)
      .join(' · ')

  const playbookActionsMenu = (playbook: Playbook) => {
    if (!canWrite || isClient) return null
    return (
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-8 w-8 shrink-0 text-muted-foreground hover:text-foreground"
            aria-label={`Ações de ${playbook.name}`}
          >
            <MoreVertical className="h-4 w-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onClick={() => openEdit(playbook)}>
            <Pencil className="mr-2 h-3.5 w-3.5" />
            Editar
          </DropdownMenuItem>
          <DropdownMenuItem
            className="text-destructive focus:text-destructive"
            onClick={() => deleteDialog.requestDelete(playbook)}
          >
            <Trash2 className="mr-2 h-3.5 w-3.5" />
            Excluir
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    )
  }

  const kindCounts = (playbook: Playbook) =>
    PLAYBOOK_ITEM_KINDS.map((kind) => ({
      ...kind,
      count: playbook.items.filter((item) => item.kind === kind.value).length,
    }))

  const removeDraftItem = (itemId: string) => {
    setDraft((prev) => ({
      ...prev,
      items: prev.items
        .filter((current) => current.id !== itemId)
        .map((current, order) => ({ ...current, order })),
    }))
    setConfirmRemoveItemId(null)
  }

  const closeEditor = () => {
    setEditorOpen(false)
    setConfirmCloseEditor(false)
    setConfirmRemoveItemId(null)
    setFormError(null)
  }

  const requestCloseEditor = () => {
    if (!draftHasFilledInputs(draft)) {
      closeEditor()
      return
    }
    setConfirmCloseEditor(true)
  }

  const load = useCallback(async () => {
    if (!user || !activeOrgId) return
    setLoading(true)
    try {
      setPlaybooks(await listPlaybooks(activeOrgId))
    } catch (error) {
      console.error(error)
      toast.error('Erro ao carregar playbooks')
    } finally {
      setLoading(false)
    }
  }, [user, activeOrgId])

  useEffect(() => {
    void load()
  }, [load])

  useEffect(() => {
    if (!activeOrgId) {
      setTeamMembers([])
      return
    }
    let cancelled = false
    void listOrganizationMembers(activeOrgId)
      .then(async (members) => {
        if (cancelled) return
        const nonClientMembers = members.filter((member) => member.orgRole !== 'client')
        const profiles = await getUsersByIds(nonClientMembers.map((member) => member.uid))
        if (cancelled) return
        const profileByUid = new Map(profiles.map((profile) => [profile.uid, profile]))
        const companyUsers: UserProfile[] = nonClientMembers
          .filter((member) => profileByUid.get(member.uid)?.role !== 'admin')
          .map((member) => {
            const profile = profileByUid.get(member.uid)
            return (
              profile ?? {
                uid: member.uid,
                name: member.name,
                email: member.email,
                role: 'user' as const,
              }
            )
          })
          .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))
        setTeamMembers(companyUsers)
      })
      .catch((error) => {
        console.error(error)
        if (!cancelled) setTeamMembers([])
      })
    return () => {
      cancelled = true
    }
  }, [activeOrgId])

  const assigneeOptions = useMemo(
    () =>
      teamMembers.map((member) => ({
        value: member.uid,
        searchLabel: `${member.name} ${member.email ?? ''}`,
        label: (
          <AssigneeOptionLabel name={member.name} photoURL={member.photoURL} />
        ),
      })),
    [teamMembers],
  )

  const openCreate = () => {
    setEditing(null)
    setDraft(emptyDraft())
    setFormError(null)
    setConfirmCloseEditor(false)
    setConfirmRemoveItemId(null)
    setEditorOpen(true)
  }

  const openEdit = (playbook: Playbook) => {
    setEditing(playbook)
    setDraft({
      name: playbook.name,
      visitType: playbook.visitType,
      description: playbook.description ?? '',
      items: playbook.items.map((item, index) => ({ ...item, order: index })),
    })
    setFormError(null)
    setConfirmCloseEditor(false)
    setConfirmRemoveItemId(null)
    setEditorOpen(true)
  }

  const updateItem = (id: string, patch: Partial<PlaybookItem>) => {
    setDraft((prev) => ({
      ...prev,
      items: prev.items.map((item) => (item.id === id ? { ...item, ...patch } : item)),
    }))
  }

  const moveItem = (index: number, direction: -1 | 1) => {
    setDraft((prev) => {
      const next = [...prev.items]
      const target = index + direction
      if (target < 0 || target >= next.length) return prev
      const [removed] = next.splice(index, 1)
      next.splice(target, 0, removed)
      return { ...prev, items: next.map((item, order) => ({ ...item, order })) }
    })
  }

  const handleSave = async () => {
    if (!user) return
    setFormError(null)
    const parsed = playbookSchema.safeParse({
      name: draft.name.trim(),
      visitType: draft.visitType.trim(),
      description: draft.description.trim() || undefined,
      items: draft.items.map((item, order) => ({
        ...item,
        title: item.title.trim(),
        description: item.description?.trim() || undefined,
        assigneeName: item.assigneeName?.trim() || undefined,
        assigneeId: item.assigneeId || undefined,
        location: item.kind === 'activity' ? item.location?.trim() || undefined : undefined,
        startTime: item.kind === 'activity' ? item.startTime || undefined : undefined,
        durationMinutes:
          item.kind === 'activity' && item.durationMinutes
            ? item.durationMinutes
            : undefined,
        documentCategory: item.kind === 'document' ? item.documentCategory ?? 'outro' : undefined,
        order,
      })),
    })
    if (!parsed.success) {
      setFormError(parsed.error.issues[0]?.message ?? 'Revise os campos do playbook')
      return
    }

    if (!user || !activeOrgId) return

    setSaving(true)
    try {
      const payload = {
        name: parsed.data.name,
        visitType: parsed.data.visitType,
        description: parsed.data.description,
        items: parsed.data.items.map((item, order) => ({
          ...item,
          order,
        })),
      }
      if (editing) {
        await updatePlaybook(editing.id, payload)
        toast.success('Playbook atualizado')
      } else {
        await createPlaybook(user.uid, activeOrgId, payload)
        toast.success('Playbook criado')
      }
      closeEditor()
      setEditing(null)
      await load()
    } catch (error) {
      console.error(error)
      toast.error('Não foi possível salvar o playbook')
    } finally {
      setSaving(false)
    }
  }

  const handleDeleteConfirm = () => {
    void deleteDialog.confirm(async (item) => {
      try {
        await deletePlaybook(item.id)
        toast.success('Playbook excluído')
        await load()
      } catch (error) {
        console.error(error)
        toast.error('Não foi possível excluir o playbook')
        throw error
      }
    })
  }

  return (
    <div className="animate-fade-in">
      <PageHeader
        title="Playbooks"
        description="Modelos operacionais por tipo de visita. A aplicação na visita entra no dia 2."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {!loading && playbooks.length > 0 ? (
              <div
                className="flex items-center gap-1 rounded-lg border bg-muted/30 p-1"
                aria-label="Modo de visualização"
              >
                {(
                  [
                    { value: 'cards', label: 'Cards', icon: LayoutGrid },
                    { value: 'list', label: 'Lista', icon: List },
                    { value: 'table', label: 'Tabela', icon: Table2 },
                  ] as const
                ).map(({ value, label, icon: Icon }) => (
                  <Button
                    key={value}
                    type="button"
                    variant={viewMode === value ? 'secondary' : 'ghost'}
                    size="sm"
                    className="gap-2"
                    onClick={() => changeViewMode(value)}
                    aria-pressed={viewMode === value}
                  >
                    <Icon className="h-4 w-4" />
                    <span className="hidden sm:inline">{label}</span>
                  </Button>
                ))}
              </div>
            ) : null}
            {canWrite && !isClient ? (
              <Button onClick={openCreate}>
                <Plus className="h-4 w-4" />
                Novo playbook
              </Button>
            ) : null}
          </div>
        }
      />

      {loading ? (
        <div
          className={
            viewMode === 'cards' ? 'grid gap-4 md:grid-cols-2' : 'space-y-3'
          }
        >
          {Array.from({ length: viewMode === 'cards' ? 4 : 3 }).map((_, index) => (
            <Skeleton
              key={index}
              className={
                viewMode === 'table' ? 'h-48 w-full rounded-xl' : 'h-36 w-full rounded-xl'
              }
            />
          ))}
        </div>
      ) : playbooks.length === 0 ? (
        <EmptyState
          icon={ClipboardList}
          title="Nenhum playbook"
          description="Crie um modelo operacional com tarefas, atividades e documentos para reutilizar nas visitas."
          action={
            canWrite && !isClient ? (
              <Button onClick={openCreate}>
                <Plus className="h-4 w-4" />
                Novo playbook
              </Button>
            ) : undefined
          }
        />
      ) : viewMode === 'cards' ? (
        <div className="grid gap-4 md:grid-cols-2">
          {playbooks.map((playbook) => {
            const kinds = kindCounts(playbook)
            const totalItems = playbook.items.length
            const previewItems = [...playbook.items]
              .sort((a, b) => a.order - b.order)
              .slice(0, 4)
            const remaining = Math.max(0, totalItems - previewItems.length)
            const assignees = Array.from(
              new Map(
                playbook.items
                  .filter((item) => item.assigneeName || item.assigneeId)
                  .map((item) => {
                    const profile = item.assigneeId
                      ? teamMembers.find((member) => member.uid === item.assigneeId)
                      : undefined
                    const name = profile?.name || item.assigneeName || 'Responsável'
                    const key = item.assigneeId || name
                    return [key, { id: key, name, photoURL: profile?.photoURL }] as const
                  }),
              ).values(),
            ).slice(0, 4)

            return (
              <Card
                key={playbook.id}
                className="group overflow-hidden border-border/80 transition-shadow hover:shadow-md"
              >
                <div className="h-1.5 bg-gradient-to-r from-primary via-brand to-primary/60" />
                <CardContent className="space-y-4 p-5">
                  <div className="flex items-start gap-3">
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary ring-1 ring-primary/15">
                      <ClipboardList className="h-5 w-5" />
                    </div>
                    <div className="min-w-0 flex-1 space-y-1.5 pr-1">
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="truncate text-base font-semibold leading-tight">
                          {playbook.name}
                        </h3>
                        {playbookActionsMenu(playbook)}
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant="outline" className="font-normal">
                          {playbookVisitTypeLabel(playbook.visitType)}
                        </Badge>
                        <span className="text-xs text-muted-foreground">
                          {totalItems} {totalItems === 1 ? 'item' : 'itens'}
                        </span>
                      </div>
                    </div>
                  </div>

                  {playbook.description ? (
                    <p className="line-clamp-2 text-sm leading-relaxed text-muted-foreground">
                      {playbook.description}
                    </p>
                  ) : null}

                  <div className="grid grid-cols-3 gap-2">
                    {kinds.map((kind) => {
                      const Icon =
                        kind.value === 'task'
                          ? ListTodo
                          : kind.value === 'activity'
                            ? CalendarDays
                            : FileText
                      return (
                        <div
                          key={kind.value}
                          className="rounded-lg border border-border/70 bg-muted/25 px-2.5 py-2 text-center"
                        >
                          <div className="mx-auto mb-1 flex h-7 w-7 items-center justify-center rounded-full bg-background text-muted-foreground ring-1 ring-border/60">
                            <Icon className="h-3.5 w-3.5" />
                          </div>
                          <p className="text-sm font-semibold tabular-nums">{kind.count}</p>
                          <p className="truncate text-[11px] text-muted-foreground">
                            {kind.label}
                          </p>
                        </div>
                      )
                    })}
                  </div>

                  {assignees.length > 0 ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                        Responsáveis
                      </span>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {assignees.map((assignee) => (
                          <span
                            key={assignee.id}
                            className="inline-flex max-w-[10rem] items-center gap-1.5 rounded-full border border-border/70 bg-background px-2 py-0.5 text-xs"
                            title={assignee.name}
                          >
                            <Avatar className="h-4 w-4 shrink-0 ring-1 ring-border/50">
                              {assignee.photoURL ? (
                                <AvatarImage src={assignee.photoURL} alt="" />
                              ) : null}
                              <AvatarFallback className="bg-primary/10 text-[8px] font-semibold text-primary">
                                {memberInitials(assignee.name) || '?'}
                              </AvatarFallback>
                            </Avatar>
                            <span className="truncate">{assignee.name}</span>
                          </span>
                        ))}
                      </div>
                    </div>
                  ) : null}

                  {totalItems > 0 ? (
                    <div className="space-y-2 border-t border-border/60 pt-3">
                      <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                        Itens essenciais
                      </p>
                      <ul className="space-y-2">
                        {previewItems.map((item) => {
                          const time = formatStartTime(item.startTime)
                          const duration = formatDuration(item.durationMinutes)
                          const assigneeProfile = item.assigneeId
                            ? teamMembers.find((member) => member.uid === item.assigneeId)
                            : undefined
                          const assigneeName =
                            assigneeProfile?.name || item.assigneeName || null
                          return (
                            <li
                              key={item.id}
                              className="rounded-lg border border-border/60 bg-muted/15 px-3 py-2.5"
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0 space-y-1">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <Badge variant="secondary" className="font-normal">
                                      {kindLabel(item.kind)}
                                    </Badge>
                                    <Badge variant="outline" className="font-normal">
                                      {phaseLabel(item.phase)}
                                    </Badge>
                                  </div>
                                  <p className="truncate text-sm font-medium">
                                    {item.title.trim() || 'Sem título'}
                                  </p>
                                </div>
                              </div>
                              <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
                                <span className="inline-flex items-center gap-1">
                                  <CalendarDays className="h-3.5 w-3.5 shrink-0" />
                                  {formatOffset(item.offsetDays)}
                                </span>
                                {time ? (
                                  <span className="inline-flex items-center gap-1">
                                    <Clock className="h-3.5 w-3.5 shrink-0" />
                                    {time}
                                    {duration ? ` · ${duration}` : ''}
                                  </span>
                                ) : null}
                                {assigneeName ? (
                                  <span className="inline-flex min-w-0 items-center gap-1.5">
                                    <Avatar className="h-4 w-4 shrink-0 ring-1 ring-border/50">
                                      {assigneeProfile?.photoURL ? (
                                        <AvatarImage src={assigneeProfile.photoURL} alt="" />
                                      ) : null}
                                      <AvatarFallback className="bg-primary/10 text-[8px] font-semibold text-primary">
                                        {memberInitials(assigneeName) || '?'}
                                      </AvatarFallback>
                                    </Avatar>
                                    <span className="truncate">{assigneeName}</span>
                                  </span>
                                ) : null}
                                {item.location?.trim() ? (
                                  <span className="inline-flex min-w-0 items-center gap-1">
                                    <MapPin className="h-3.5 w-3.5 shrink-0" />
                                    <span className="truncate">{item.location.trim()}</span>
                                  </span>
                                ) : null}
                              </div>
                            </li>
                          )
                        })}
                      </ul>
                      {remaining > 0 ? (
                        <p className="text-xs text-muted-foreground">
                          +{remaining} {remaining === 1 ? 'item' : 'itens'}
                        </p>
                      ) : null}
                    </div>
                  ) : (
                    <p className="border-t border-border/60 pt-3 text-xs text-muted-foreground">
                      Sem itens ainda
                    </p>
                  )}

                  {totalItems > 0 ? (
                    <div className="flex flex-wrap gap-1.5">{phaseBadges(playbook)}</div>
                  ) : null}
                </CardContent>
              </Card>
            )
          })}
        </div>
      ) : viewMode === 'list' ? (
        <div className="overflow-hidden rounded-xl border">
          <ul className="divide-y">
            {playbooks.map((playbook) => {
              const kinds = kindCounts(playbook)
              const totalItems = playbook.items.length
              const leadItem = [...playbook.items].sort((a, b) => a.order - b.order)[0]
              const leadTime = leadItem ? formatStartTime(leadItem.startTime) : null
              const leadDuration = leadItem
                ? formatDuration(leadItem.durationMinutes)
                : null
              const leadAssigneeProfile = leadItem?.assigneeId
                ? teamMembers.find((member) => member.uid === leadItem.assigneeId)
                : undefined
              const leadAssigneeName =
                leadAssigneeProfile?.name || leadItem?.assigneeName || null
              const assignees = Array.from(
                new Map(
                  playbook.items
                    .filter((item) => item.assigneeName || item.assigneeId)
                    .map((item) => {
                      const profile = item.assigneeId
                        ? teamMembers.find((member) => member.uid === item.assigneeId)
                        : undefined
                      const name = profile?.name || item.assigneeName || 'Responsável'
                      const key = item.assigneeId || name
                      return [key, { id: key, name, photoURL: profile?.photoURL }] as const
                    }),
                ).values(),
              ).slice(0, 5)

              return (
                <li
                  key={playbook.id}
                  className="group relative px-4 py-4 transition-colors hover:bg-muted/25"
                >
                  <div className="absolute inset-y-0 left-0 w-1 bg-gradient-to-b from-primary via-brand to-primary/50 opacity-80" />
                  <div className="flex flex-col gap-3 pl-2 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
                    <div className="flex min-w-0 flex-1 gap-3">
                      <div className="mt-0.5 flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary ring-1 ring-primary/15">
                        <ClipboardList className="h-5 w-5" />
                      </div>
                      <div className="min-w-0 flex-1 space-y-2.5">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="truncate text-base font-semibold">{playbook.name}</p>
                            <Badge variant="outline" className="font-normal">
                              {playbookVisitTypeLabel(playbook.visitType)}
                            </Badge>
                            <Badge variant="secondary" className="font-normal">
                              {totalItems} {totalItems === 1 ? 'item' : 'itens'}
                            </Badge>
                          </div>
                          {playbook.description ? (
                            <p className="line-clamp-1 text-sm text-muted-foreground">
                              {playbook.description}
                            </p>
                          ) : null}
                        </div>

                        <div className="flex flex-wrap gap-1.5">
                          {kinds.map((kind) => {
                            const Icon =
                              kind.value === 'task'
                                ? ListTodo
                                : kind.value === 'activity'
                                  ? CalendarDays
                                  : FileText
                            return (
                              <span
                                key={kind.value}
                                className="inline-flex items-center gap-1.5 rounded-md border border-border/70 bg-background px-2 py-1 text-xs text-muted-foreground"
                              >
                                <Icon className="h-3.5 w-3.5" />
                                <span className="font-semibold tabular-nums text-foreground">
                                  {kind.count}
                                </span>
                                {kind.label}
                              </span>
                            )
                          })}
                        </div>

                        {assignees.length > 0 ? (
                          <div className="flex flex-wrap items-center gap-2">
                            <div className="flex -space-x-1.5">
                              {assignees.map((assignee) => (
                                <Avatar
                                  key={assignee.id}
                                  className="h-6 w-6 ring-2 ring-background"
                                  title={assignee.name}
                                >
                                  {assignee.photoURL ? (
                                    <AvatarImage src={assignee.photoURL} alt="" />
                                  ) : null}
                                  <AvatarFallback className="bg-primary/10 text-[9px] font-semibold text-primary">
                                    {memberInitials(assignee.name) || '?'}
                                  </AvatarFallback>
                                </Avatar>
                              ))}
                            </div>
                            <p className="truncate text-xs text-muted-foreground">
                              {assignees.map((assignee) => assignee.name).join(', ')}
                            </p>
                          </div>
                        ) : null}

                        {leadItem ? (
                          <div className="rounded-lg border border-border/60 bg-muted/20 px-3 py-2">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                                Próximo
                              </span>
                              <Badge variant="secondary" className="font-normal">
                                {kindLabel(leadItem.kind)}
                              </Badge>
                              <p className="truncate text-sm font-medium">
                                {leadItem.title.trim() || 'Sem título'}
                              </p>
                            </div>
                            <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
                              <span className="inline-flex items-center gap-1">
                                <CalendarDays className="h-3.5 w-3.5 shrink-0" />
                                {formatOffset(leadItem.offsetDays)}
                              </span>
                              {leadTime ? (
                                <span className="inline-flex items-center gap-1">
                                  <Clock className="h-3.5 w-3.5 shrink-0" />
                                  {leadTime}
                                  {leadDuration ? ` · ${leadDuration}` : ''}
                                </span>
                              ) : null}
                              {leadAssigneeName ? (
                                <span className="inline-flex min-w-0 items-center gap-1.5">
                                  <Avatar className="h-4 w-4 shrink-0 ring-1 ring-border/50">
                                    {leadAssigneeProfile?.photoURL ? (
                                      <AvatarImage
                                        src={leadAssigneeProfile.photoURL}
                                        alt=""
                                      />
                                    ) : null}
                                    <AvatarFallback className="bg-primary/10 text-[8px] font-semibold text-primary">
                                      {memberInitials(leadAssigneeName) || '?'}
                                    </AvatarFallback>
                                  </Avatar>
                                  <span className="truncate">{leadAssigneeName}</span>
                                </span>
                              ) : null}
                              {leadItem.location?.trim() ? (
                                <span className="inline-flex min-w-0 items-center gap-1">
                                  <MapPin className="h-3.5 w-3.5 shrink-0" />
                                  <span className="truncate">{leadItem.location.trim()}</span>
                                </span>
                              ) : null}
                            </div>
                          </div>
                        ) : null}

                        <div className="flex flex-wrap gap-1.5">
                          {totalItems > 0 ? phaseBadges(playbook) : null}
                        </div>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-start justify-end sm:pt-0.5">
                      {playbookActionsMenu(playbook)}
                    </div>
                  </div>
                </li>
              )
            })}
          </ul>
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead className="border-b bg-muted/40 text-left">
                <tr>
                  <th className="px-4 py-3 font-medium">Nome</th>
                  <th className="px-4 py-3 font-medium">Tipo de visita</th>
                  <th className="px-4 py-3 font-medium">Itens</th>
                  <th className="px-4 py-3 font-medium">Fases</th>
                  <th className="px-4 py-3 font-medium">Composição</th>
                  {canWrite && !isClient ? (
                    <th className="px-4 py-3 text-center font-medium">Ações</th>
                  ) : null}
                </tr>
              </thead>
              <tbody>
                {playbooks.map((playbook) => (
                  <tr key={playbook.id} className="border-b last:border-0 hover:bg-muted/30">
                    <td className="px-4 py-3">
                      <div className="min-w-0 space-y-0.5">
                        <p className="font-medium">{playbook.name}</p>
                        {playbook.description ? (
                          <p className="line-clamp-1 text-xs text-muted-foreground">
                            {playbook.description}
                          </p>
                        ) : null}
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-muted-foreground">
                      {playbookVisitTypeLabel(playbook.visitType)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">
                      <Badge variant="secondary">{playbook.items.length}</Badge>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-1.5">{phaseBadges(playbook)}</div>
                    </td>
                    <td className="px-4 py-3 text-muted-foreground">
                      {kindSummary(playbook) || '—'}
                    </td>
                    {canWrite && !isClient ? (
                      <td className="px-4 py-3">
                        <div className="flex justify-center">{playbookActionsMenu(playbook)}</div>
                      </td>
                    ) : null}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Dialog
        open={editorOpen}
        onOpenChange={(open) => {
          if (!open) {
            requestCloseEditor()
            return
          }
          setEditorOpen(true)
        }}
      >
        <DialogContent className="max-w-3xl" closeClassName="hidden">
          <Popover
            open={confirmCloseEditor}
            onOpenChange={(open) => {
              if (!open) setConfirmCloseEditor(false)
            }}
          >
            <PopoverAnchor asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="absolute right-4 top-4 z-10 h-7 w-7 opacity-70 hover:opacity-100"
                onClick={requestCloseEditor}
                aria-label="Fechar"
              >
                <X className="h-4 w-4" />
              </Button>
            </PopoverAnchor>
            <PopoverContent align="end" side="bottom" className="w-64 space-y-3 p-3">
              <div className="space-y-1">
                <p className="text-sm font-medium">Descartar este playbook?</p>
                <p className="text-xs text-muted-foreground">
                  Os dados preenchidos serão perdidos.
                </p>
              </div>
              <div className="flex justify-end gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setConfirmCloseEditor(false)}
                >
                  Cancelar
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="destructive"
                  onClick={closeEditor}
                >
                  Descartar
                </Button>
              </div>
            </PopoverContent>
          </Popover>

          <DialogHeader>
            <DialogTitle>{editing ? 'Editar playbook' : 'Novo playbook'}</DialogTitle>
            <DialogDescription>
              Defina o tipo de visita e os itens com prazo relativo à data de início.
            </DialogDescription>
          </DialogHeader>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="playbook-name">Nome</Label>
              <Input
                id="playbook-name"
                value={draft.name}
                onChange={(event) => setDraft((prev) => ({ ...prev, name: event.target.value }))}
                placeholder="Visita institucional"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="playbook-type">Tipo de visita</Label>
              <Select
                value={draft.visitType || undefined}
                onValueChange={(value) =>
                  setDraft((prev) => ({ ...prev, visitType: value }))
                }
              >
                <SelectTrigger id="playbook-type">
                  <SelectValue placeholder="Selecione o tipo" />
                </SelectTrigger>
                <SelectContent>
                  {VISIT_EVENT_KINDS.map((kind) => (
                    <SelectItem key={kind} value={kind}>
                      {visitEventKindLabel(kind)}
                    </SelectItem>
                  ))}
                  {draft.visitType &&
                  !(VISIT_EVENT_KINDS as string[]).includes(draft.visitType) ? (
                    <SelectItem value={draft.visitType}>
                      {draft.visitType}
                    </SelectItem>
                  ) : null}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2 sm:col-span-2">
              <Label htmlFor="playbook-description">Descrição</Label>
              <Textarea
                id="playbook-description"
                value={draft.description}
                onChange={(event) =>
                  setDraft((prev) => ({ ...prev, description: event.target.value }))
                }
                placeholder="Quando usar este modelo operacional"
              />
            </div>
          </div>

          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <Label>Itens</Label>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() =>
                  setDraft((prev) => ({
                    ...prev,
                    items: [...prev.items, newItem(prev.items.length)],
                  }))
                }
              >
                <Plus className="h-3.5 w-3.5" />
                Adicionar item
              </Button>
            </div>

            {draft.items.length === 0 ? (
              <p className="rounded-lg border border-dashed px-3 py-6 text-center text-sm text-muted-foreground">
                Nenhum item. Adicione tarefas, atividades ou documentos.
              </p>
            ) : (
              <div className="space-y-3">
                {draft.items.map((item, index) => (
                  <div key={item.id} className="space-y-3 rounded-xl border p-3">
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-sm font-medium">
                        {item.title.trim() || `Item ${index + 1}`}
                        <span className="ml-2 font-normal text-muted-foreground">
                          {kindLabel(item.kind)} · {phaseLabel(item.phase)} ·{' '}
                          {formatOffset(item.offsetDays)}
                        </span>
                      </p>
                      <div className="flex shrink-0 gap-1">
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          className="h-8 w-8"
                          disabled={index === 0}
                          onClick={() => moveItem(index, -1)}
                          aria-label="Mover para cima"
                        >
                          <ChevronUp className="h-4 w-4" />
                        </Button>
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          className="h-8 w-8"
                          disabled={index === draft.items.length - 1}
                          onClick={() => moveItem(index, 1)}
                          aria-label="Mover para baixo"
                        >
                          <ChevronDown className="h-4 w-4" />
                        </Button>
                        <Popover
                          open={confirmRemoveItemId === item.id}
                          onOpenChange={(open) => {
                            if (!open) setConfirmRemoveItemId(null)
                          }}
                        >
                          <PopoverAnchor asChild>
                            <Button
                              type="button"
                              size="icon"
                              variant="ghost"
                              className="h-8 w-8 text-destructive hover:bg-destructive/10 hover:text-destructive"
                              onClick={() => {
                                if (!itemHasFilledInputs(item)) {
                                  removeDraftItem(item.id)
                                  return
                                }
                                setConfirmRemoveItemId(item.id)
                              }}
                              aria-label="Remover item"
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </PopoverAnchor>
                          <PopoverContent
                            align="end"
                            side="top"
                            className="w-64 space-y-3 p-3"
                          >
                            <div className="space-y-1">
                              <p className="text-sm font-medium">Remover este item?</p>
                              <p className="text-xs text-muted-foreground">
                                Os dados preenchidos serão perdidos.
                              </p>
                            </div>
                            <div className="flex justify-end gap-2">
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={() => setConfirmRemoveItemId(null)}
                              >
                                Cancelar
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="destructive"
                                onClick={() => removeDraftItem(item.id)}
                              >
                                Remover
                              </Button>
                            </div>
                          </PopoverContent>
                        </Popover>
                      </div>
                    </div>

                    <div className="grid gap-3 sm:grid-cols-2">
                      <div className="space-y-2 sm:col-span-2">
                        <Label htmlFor={`item-title-${item.id}`}>Título</Label>
                        <Input
                          id={`item-title-${item.id}`}
                          value={item.title}
                          onChange={(event) => updateItem(item.id, { title: event.target.value })}
                        />
                      </div>
                      <div className="space-y-2">
                        <Label>Tipo</Label>
                        <Select
                          value={item.kind}
                          onValueChange={(value) =>
                            updateItem(item.id, { kind: value as PlaybookItemKind })
                          }
                        >
                          <SelectTrigger>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {PLAYBOOK_ITEM_KINDS.map((kind) => (
                              <SelectItem key={kind.value} value={kind.value}>
                                {kind.label}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="space-y-2">
                        <Label>Fase</Label>
                        <Select
                          value={item.phase}
                          onValueChange={(value) =>
                            updateItem(item.id, { phase: value as PlaybookPhase })
                          }
                        >
                          <SelectTrigger>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {PLAYBOOK_PHASES.map((phase) => (
                              <SelectItem key={phase.value} value={phase.value}>
                                {phase.label}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor={`item-offset-${item.id}`}>Prazo relativo (dias)</Label>
                        <Input
                          id={`item-offset-${item.id}`}
                          type="number"
                          step={1}
                          value={item.offsetDays}
                          onChange={(event) =>
                            updateItem(item.id, {
                              offsetDays: Number(event.target.value || 0),
                            })
                          }
                        />
                        <p className="text-xs text-muted-foreground">
                          Negativo = antes da visita. Ex.: -7 é uma semana antes.
                        </p>
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor={`item-assignee-${item.id}`}>Responsável</Label>
                        <AppSelect
                          id={`item-assignee-${item.id}`}
                          searchable
                          searchPlaceholder="Buscar funcionário…"
                          placeholder="Selecionar responsável"
                          emptyMessage="Nenhum funcionário na empresa."
                          value={
                            item.assigneeId ||
                            teamMembers.find((member) => member.name === item.assigneeName)
                              ?.uid ||
                            (item.assigneeName ? `_legacy:${item.assigneeName}` : '_none')
                          }
                          onValueChange={(value) => {
                            if (value === '_none') {
                              updateItem(item.id, {
                                assigneeId: undefined,
                                assigneeName: undefined,
                              })
                              return
                            }
                            if (value.startsWith('_legacy:')) {
                              updateItem(item.id, {
                                assigneeId: undefined,
                                assigneeName: value.slice('_legacy:'.length),
                              })
                              return
                            }
                            const member = teamMembers.find((entry) => entry.uid === value)
                            updateItem(item.id, {
                              assigneeId: value,
                              assigneeName: member?.name ?? value,
                            })
                          }}
                          leadingOption={{
                            value: '_none',
                            label: 'Sem responsável',
                            searchLabel: 'Sem responsável',
                          }}
                          options={[
                            ...(item.assigneeName &&
                            !item.assigneeId &&
                            !teamMembers.some((member) => member.name === item.assigneeName)
                              ? [
                                  {
                                    value: `_legacy:${item.assigneeName}`,
                                    searchLabel: item.assigneeName,
                                    label: (
                                      <AssigneeOptionLabel name={item.assigneeName} />
                                    ),
                                  },
                                ]
                              : []),
                            ...assigneeOptions,
                          ]}
                        />
                      </div>
                      {item.kind === 'activity' ? (
                        <>
                          <div className="space-y-2">
                            <Label htmlFor={`item-time-${item.id}`}>Horário (HH:mm)</Label>
                            <Input
                              id={`item-time-${item.id}`}
                              type="time"
                              value={item.startTime ?? ''}
                              onChange={(event) =>
                                updateItem(item.id, { startTime: event.target.value })
                              }
                            />
                          </div>
                          <div className="space-y-2">
                            <Label htmlFor={`item-duration-${item.id}`}>Duração (minutos)</Label>
                            <Input
                              id={`item-duration-${item.id}`}
                              type="number"
                              min={1}
                              value={item.durationMinutes ?? ''}
                              onChange={(event) =>
                                updateItem(item.id, {
                                  durationMinutes: event.target.value
                                    ? Number(event.target.value)
                                    : undefined,
                                })
                              }
                            />
                          </div>
                          <div className="space-y-2 sm:col-span-2">
                            <Label htmlFor={`item-location-${item.id}`}>Local</Label>
                            <Input
                              id={`item-location-${item.id}`}
                              value={item.location ?? ''}
                              onChange={(event) =>
                                updateItem(item.id, { location: event.target.value })
                              }
                            />
                          </div>
                        </>
                      ) : null}
                      {item.kind === 'document' ? (
                        <div className="space-y-2">
                          <Label>Categoria do documento</Label>
                          <Select
                            value={item.documentCategory ?? 'outro'}
                            onValueChange={(value) =>
                              updateItem(item.id, {
                                documentCategory: value as DocumentCategory,
                              })
                            }
                          >
                            <SelectTrigger>
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              {DOCUMENT_CATEGORIES.map((category) => (
                                <SelectItem key={category.value} value={category.value}>
                                  {category.label}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                      ) : null}
                      <div className="space-y-2 sm:col-span-2">
                        <Label htmlFor={`item-description-${item.id}`}>Observação</Label>
                        <Textarea
                          id={`item-description-${item.id}`}
                          value={item.description ?? ''}
                          onChange={(event) =>
                            updateItem(item.id, { description: event.target.value })
                          }
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {formError ? <p className="text-sm text-destructive">{formError}</p> : null}

          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={requestCloseEditor}>
              Cancelar
            </Button>
            <Button type="button" onClick={() => void handleSave()} disabled={saving}>
              {saving ? 'Salvando...' : 'Salvar playbook'}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <ConfirmDeleteDialog
        open={deleteDialog.open}
        onOpenChange={deleteDialog.handleOpenChange}
        itemName={deleteDialog.target?.name}
        description={
          deleteDialog.target
            ? `O playbook "${deleteDialog.target.name}" será excluído permanentemente. Isso não apaga visitas já criadas.`
            : undefined
        }
        loading={deleteDialog.loading}
        onConfirm={handleDeleteConfirm}
      />
    </div>
  )
}
