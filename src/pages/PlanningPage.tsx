import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  closestCorners,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from '@dnd-kit/core'
import {
  SortableContext,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { toast } from 'sonner'
import { toastMovedToTrash } from '@/lib/toast'
import {
  AlertTriangle,
  Archive,
  ArchiveRestore,
  CalendarRange,
  CheckCircle2,
  CheckSquare,
  Circle,
  Clock,
  ListTodo,
  MapPin,
  MoreVertical,
  Pencil,
  Plus,
  Search,
  Trash2,
  User,
  Users,
  X,
} from 'lucide-react'
import { EmptyState, PageHeader } from '@/components/shared/PageHeader'
import { ConfirmDeleteDialog, useConfirmDelete } from '@/components/shared/ConfirmDeleteDialog'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Checkbox } from '@/components/ui/checkbox'
import { DatePicker } from '@/components/ui/date-picker'
import { Label } from '@/components/ui/label'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { AppSelect } from '@/components/shared/AppSelect'
import { UserAvatar } from '@/components/shared/UserAvatar'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useAuth } from '@/contexts/AuthContext'
import { useOrg } from '@/contexts/OrgContext'
import { canEditVisitModule } from '@/lib/access'
import { taskSchema, type TaskInput } from '@/lib/validations'
import { calculateVisitProgress, cn, formatDateShort } from '@/lib/utils'
import { useEnforcedExperienceKind } from '@/lib/orgModules'
import { listVisits, syncVisitProgress } from '@/services/visits'
import { createTask, deleteTask, listTasks, updateTask } from '@/services/tasks'
import { notifyAssignees, notifyVisitStakeholders } from '@/services/notifications'
import { listOrganizationMembers } from '@/services/organizations'
import { ensureClientVisitLinks } from '@/services/budgets'
import { getUsersByIds } from '@/services/users'
import type { Task, TaskChecklistItem, TaskStatus, UserProfile, Visit } from '@/types'

const TASK_STATUS_LABELS: Record<TaskStatus, string> = {
  backlog: 'Pendente',
  in_progress: 'Em andamento',
  completed: 'Concluída',
}

const COLUMNS: { id: TaskStatus; label: string }[] = [
  { id: 'backlog', label: 'Backlog' },
  { id: 'in_progress', label: 'Em andamento' },
  { id: 'completed', label: 'Concluídas' },
]

type DueFilter = 'todas' | 'atrasadas' | 'hoje' | 'sem_prazo'

const PLANNING_WIP_KEY = 'planning-wip-limit'

function todayIsoDate(): string {
  const now = new Date()
  const y = now.getFullYear()
  const m = String(now.getMonth() + 1).padStart(2, '0')
  const d = String(now.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

function isTaskOverdue(task: Task, todayIso: string): boolean {
  return task.status !== 'completed' && Boolean(task.dueDate) && task.dueDate! < todayIso
}

function readWipLimit(): number | null {
  const saved = localStorage.getItem(PLANNING_WIP_KEY)
  if (saved === 'none') return null
  const parsed = Number(saved)
  return Number.isInteger(parsed) && parsed > 0 ? parsed : 3
}

function SortableTaskCard({
  task,
  todayIso,
  onOpen,
  onEdit,
  onDelete,
  onToggleComplete,
  onArchive,
  canWrite,
  assigneePhotoURL,
}: {
  task: Task
  todayIso: string
  onOpen: (task: Task) => void
  onEdit: (task: Task) => void
  onDelete: (task: Task) => void
  onToggleComplete: (task: Task) => void
  onArchive: (task: Task) => void
  canWrite: boolean
  assigneePhotoURL?: string
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
    useSortable({ id: task.id, data: { type: 'task', status: task.status } })
  const overdue = isTaskOverdue(task, todayIso)
  const isCompleted = task.status === 'completed'
  const checklistTotal = task.checklist?.length ?? 0
  const checklistDone = task.checklist?.filter((item) => item.done).length ?? 0
  const checklistAllDone = checklistTotal > 0 && checklistDone === checklistTotal

  return (
    <div
      ref={setNodeRef}
      style={{
        transform: CSS.Transform.toString(transform),
        transition,
      }}
      onClick={() => {
        if (!isDragging) onOpen(task)
      }}
      className={cn(
        'group relative rounded-xl border border-border/80 bg-card p-3.5 shadow-sm transition-all',
        'cursor-pointer hover:border-border hover:shadow-md',
        canWrite && 'active:cursor-grabbing',
        overdue && 'border-destructive/50 hover:border-destructive/70',
        isDragging && 'opacity-40',
      )}
      {...(canWrite ? attributes : {})}
      {...(canWrite ? listeners : {})}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 flex-1 items-start gap-2">
          {canWrite ? (
            <button
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation()
                onToggleComplete(task)
              }}
              aria-label={isCompleted ? 'Reabrir tarefa' : 'Marcar como concluída'}
              title={isCompleted ? 'Reabrir tarefa' : 'Marcar como concluída'}
              className={cn(
                'mt-0.5 shrink-0 rounded-full transition-colors',
                isCompleted
                  ? 'text-emerald-600 hover:text-emerald-500 dark:text-emerald-400'
                  : 'text-muted-foreground/60 hover:text-emerald-600 dark:hover:text-emerald-400',
              )}
            >
              {isCompleted ? (
                <CheckCircle2 className="h-4 w-4" />
              ) : (
                <Circle className="h-4 w-4" />
              )}
            </button>
          ) : null}
          <p
            className={cn(
              'text-sm font-semibold leading-snug text-foreground',
              isCompleted && 'text-muted-foreground line-through',
            )}
          >
            {task.title}
          </p>
        </div>
        {canWrite ? (
          <div
            className="-mr-1.5 -mt-1 shrink-0"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
          >
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7 text-muted-foreground opacity-70 transition-opacity hover:text-foreground group-hover:opacity-100"
                  aria-label="Ações da tarefa"
                >
                  <MoreVertical className="h-4 w-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onClick={() => onEdit(task)}>
                  <Pencil className="mr-2 h-3.5 w-3.5" />
                  Editar
                </DropdownMenuItem>
                {isCompleted ? (
                  <DropdownMenuItem onClick={() => onArchive(task)}>
                    <Archive className="mr-2 h-3.5 w-3.5" />
                    Arquivar
                  </DropdownMenuItem>
                ) : null}
                <DropdownMenuItem
                  className="text-destructive focus:text-destructive"
                  onClick={() => onDelete(task)}
                >
                  <Trash2 className="mr-2 h-3.5 w-3.5" />
                  Excluir
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        ) : null}
      </div>

      {task.description ? (
        <p className="mt-1.5 line-clamp-2 whitespace-pre-line text-xs leading-relaxed text-muted-foreground">
          {task.description}
        </p>
      ) : null}

      {task.assigneeName || task.dueDate || checklistTotal > 0 ? (
        <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
          {task.assigneeName ? (
            <span className="inline-flex items-center gap-1.5 rounded-md border border-primary/20 bg-primary/10 py-0.5 pl-0.5 pr-2 font-medium text-primary">
              <UserAvatar name={task.assigneeName} photoURL={assigneePhotoURL} size="xs" />
              <span className="max-w-[120px] truncate">{task.assigneeName}</span>
            </span>
          ) : null}
          {task.dueDate ? (
            <span
              className={cn(
                'inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-medium tabular-nums',
                overdue
                  ? 'border-destructive/25 bg-destructive/15 text-destructive'
                  : task.status !== 'completed' && task.dueDate === todayIso
                    ? 'border-amber-500/25 bg-amber-500/15 text-amber-700 dark:text-amber-400'
                    : 'border-sky-500/20 bg-sky-500/12 text-sky-700 dark:text-sky-300',
              )}
            >
              <Clock className="h-3 w-3 shrink-0" />
              {formatDateShort(task.dueDate)}
              {overdue ? ' · atrasada' : ''}
            </span>
          ) : null}
          {checklistTotal > 0 ? (
            <span
              className={cn(
                'inline-flex items-center gap-1 rounded-md px-2 py-0.5 tabular-nums',
                checklistAllDone
                  ? 'bg-emerald-500/15 font-medium text-emerald-700 dark:text-emerald-400'
                  : 'bg-muted/60 text-muted-foreground',
              )}
            >
              <CheckSquare className="h-3 w-3 shrink-0" />
              {checklistDone}/{checklistTotal}
            </span>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}

function KanbanColumn({
  id,
  label,
  tasks,
  totalInColumn,
  wipLimit,
  todayIso,
  onOpen,
  onEdit,
  onDelete,
  onToggleComplete,
  onArchive,
  canWrite,
  photosByUid,
}: {
  id: TaskStatus
  label: string
  tasks: Task[]
  totalInColumn: number
  wipLimit?: number | null
  todayIso: string
  onOpen: (task: Task) => void
  onEdit: (task: Task) => void
  onDelete: (task: Task) => void
  onToggleComplete: (task: Task) => void
  onArchive: (task: Task) => void
  canWrite: boolean
  photosByUid: Record<string, string>
}) {
  const { setNodeRef, isOver } = useDroppable({ id })
  const hasWip = wipLimit != null && wipLimit > 0
  const wipExceeded = hasWip && totalInColumn > wipLimit
  const wipAtLimit = hasWip && totalInColumn === wipLimit

  return (
    <Card className={cn('min-h-[320px] transition-colors', wipExceeded && 'border-destructive/60')}>
      <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0 pb-3">
        <div className="flex min-w-0 items-center gap-2">
          <CardTitle className="text-sm font-semibold">{label}</CardTitle>
          {wipExceeded ? (
            <span className="inline-flex items-center gap-1 text-xs font-medium text-destructive">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
              WIP excedido
            </span>
          ) : null}
        </div>
        <Badge
          variant={wipExceeded ? 'destructive' : 'secondary'}
          className={cn(
            'tabular-nums',
            wipAtLimit && 'bg-amber-500/15 text-amber-700 dark:text-amber-400',
          )}
        >
          {hasWip ? `${totalInColumn} / ${wipLimit}` : tasks.length}
        </Badge>
      </CardHeader>
      <CardContent>
        <SortableContext items={tasks.map((t) => t.id)} strategy={verticalListSortingStrategy}>
          <div
            ref={setNodeRef}
            className={`min-h-[240px] space-y-2.5 rounded-lg p-2 transition-colors ${
              isOver ? 'bg-primary/5' : 'bg-muted/30'
            }`}
          >
            {tasks.length === 0 ? (
              <p className="px-2 py-8 text-center text-xs text-muted-foreground">
                Nenhuma tarefa neste status.
              </p>
            ) : (
              tasks.map((task) => (
                <SortableTaskCard
                  key={task.id}
                  task={task}
                  todayIso={todayIso}
                  onOpen={onOpen}
                  onEdit={onEdit}
                  onDelete={onDelete}
                  onToggleComplete={onToggleComplete}
                  onArchive={onArchive}
                  canWrite={canWrite}
                  assigneePhotoURL={task.assigneeId ? photosByUid[task.assigneeId] : undefined}
                />
              ))
            )}
          </div>
        </SortableContext>
      </CardContent>
    </Card>
  )
}

type ExperienceKindFilter = 'visitas' | 'eventos'

const PLANNING_KIND_KEY = 'planning-experience-kind'
const PLANNING_LAST_VISIT_KEY = 'planning-last-visita-id'
const PLANNING_LAST_EVENT_KEY = 'planning-last-evento-id'

function planningLastSelectedKey(kind: ExperienceKindFilter) {
  return kind === 'eventos' ? PLANNING_LAST_EVENT_KEY : PLANNING_LAST_VISIT_KEY
}

function readPlanningLastSelected(kind: ExperienceKindFilter): string {
  return localStorage.getItem(planningLastSelectedKey(kind)) ?? ''
}

function writePlanningLastSelected(kind: ExperienceKindFilter, id: string) {
  if (!id) {
    localStorage.removeItem(planningLastSelectedKey(kind))
    return
  }
  localStorage.setItem(planningLastSelectedKey(kind), id)
}

function matchesPlanningExperienceKind(visit: Visit, kind: ExperienceKindFilter): boolean {
  return kind === 'eventos' ? visit.eventKind === 'evento' : visit.eventKind !== 'evento'
}

function planningKindFromVisit(visit: Pick<Visit, 'eventKind'>): ExperienceKindFilter {
  return visit.eventKind === 'evento' ? 'eventos' : 'visitas'
}

export function PlanningPage() {
  const { user, isAdmin, role, profile } = useAuth()
  const { activeOrgId, isOrgAdmin } = useOrg()
  const [searchParams, setSearchParams] = useSearchParams()
  const [visits, setVisits] = useState<Visit[]>([])
  const [tasks, setTasks] = useState<Task[]>([])
  const [loading, setLoading] = useState(true)
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState<Task | null>(null)
  const [viewingTaskId, setViewingTaskId] = useState<string | null>(null)
  const [viewingChecklist, setViewingChecklist] = useState<TaskChecklistItem[]>([])
  const [checklist, setChecklist] = useState<TaskChecklistItem[]>([])
  const [newChecklistText, setNewChecklistText] = useState('')
  const [saving, setSaving] = useState(false)
  const deleteDialog = useConfirmDelete<{ id: string; name: string }>()
  const [activeTask, setActiveTask] = useState<Task | null>(null)
  const [assigneeFilter, setAssigneeFilter] = useState('todos')
  const [taskSearch, setTaskSearch] = useState('')
  const [dueFilter, setDueFilter] = useState<DueFilter>('todas')
  const [showArchived, setShowArchived] = useState(false)
  const [wipLimit, setWipLimit] = useState<number | null>(() => readWipLimit())
  const [teamMembers, setTeamMembers] = useState<UserProfile[]>([])
  const photosByUid = useMemo(
    () =>
      Object.fromEntries(
        teamMembers
          .filter((member) => member.photoURL)
          .map((member) => [member.uid, String(member.photoURL)]),
      ),
    [teamMembers],
  )
  const todayIso = useMemo(() => todayIsoDate(), [])

  const changeWipLimit = (value: string) => {
    if (value === 'none') {
      setWipLimit(null)
      localStorage.setItem(PLANNING_WIP_KEY, 'none')
      return
    }
    const parsed = Number(value)
    if (Number.isInteger(parsed) && parsed > 0) {
      setWipLimit(parsed)
      localStorage.setItem(PLANNING_WIP_KEY, String(parsed))
    }
  }
  const [experienceKind, setExperienceKind] = useState<ExperienceKindFilter>(() => {
    const saved = localStorage.getItem(PLANNING_KIND_KEY)
    return saved === 'eventos' ? 'eventos' : 'visitas'
  })
  const orgModules = useEnforcedExperienceKind(experienceKind, setExperienceKind)
  const lastByKindRef = useRef<Record<ExperienceKindFilter, string>>({
    visitas: readPlanningLastSelected('visitas'),
    eventos: readPlanningLastSelected('eventos'),
  })
  const skippingKindSyncRef = useRef(false)

  const visitId = searchParams.get('visita') ?? ''
  const selectedVisit = visits.find((v) => v.id === visitId)
  const filteredVisits = useMemo(
    () => visits.filter((visit) => matchesPlanningExperienceKind(visit, experienceKind)),
    [visits, experienceKind],
  )

  const rememberSelection = (kind: ExperienceKindFilter, id: string) => {
    lastByKindRef.current[kind] = id
    writePlanningLastSelected(kind, id)
  }

  // Lembra a seleção e alinha o toggle em navegação direta (?visita=...).
  useEffect(() => {
    const skipSync = skippingKindSyncRef.current
    skippingKindSyncRef.current = false
    if (!selectedVisit) return
    const nextKind = planningKindFromVisit(selectedVisit)
    rememberSelection(nextKind, selectedVisit.id)
    if (skipSync) return
    if (nextKind !== experienceKind) {
      setExperienceKind(nextKind)
      localStorage.setItem(PLANNING_KIND_KEY, nextKind)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- só reagir à troca de experiência
  }, [selectedVisit?.id])

  // Se a lista carregar depois, reaplica a última seleção do tipo atual.
  useEffect(() => {
    if (visitId || visits.length === 0) return
    const remembered =
      lastByKindRef.current[experienceKind] || readPlanningLastSelected(experienceKind)
    if (!remembered) return
    const match = visits.find(
      (visit) => visit.id === remembered && matchesPlanningExperienceKind(visit, experienceKind),
    )
    if (!match) return
    skippingKindSyncRef.current = true
    setSearchParams({ visita: match.id })
  }, [visits, experienceKind, visitId, setSearchParams])

  const changeExperienceKind = (kind: ExperienceKindFilter) => {
    if (kind === experienceKind) return

    if (visitId) {
      const sourceKind = selectedVisit ? planningKindFromVisit(selectedVisit) : experienceKind
      rememberSelection(sourceKind, visitId)
    }

    skippingKindSyncRef.current = true
    setExperienceKind(kind)
    localStorage.setItem(PLANNING_KIND_KEY, kind)
    setAssigneeFilter('todos')
    setTaskSearch('')
    setDueFilter('todas')
    setShowArchived(false)
    setTasks([])

    const remembered = lastByKindRef.current[kind] || readPlanningLastSelected(kind)
    const match = remembered
      ? visits.find((visit) => visit.id === remembered && matchesPlanningExperienceKind(visit, kind))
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
        'planning',
        user.uid,
        role,
        isAdmin,
        isOrgAdmin,
      ),
  )

  const form = useForm<TaskInput>({
    resolver: zodResolver(taskSchema),
    defaultValues: {
      title: '',
      description: '',
      dueDate: '',
      assigneeName: '',
      assigneeId: '',
      status: 'backlog',
    },
  })

  const refreshProgress = useCallback(
    async (sourceTasks?: Task[]) => {
      if (!visitId || !user) return
      const all =
        sourceTasks ??
        (await listTasks(visitId, selectedVisit?.ownerId ?? user.uid, isAdmin))
      await syncVisitProgress(visitId, calculateVisitProgress(all))
    },
    [visitId, user, isAdmin, selectedVisit?.ownerId],
  )

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
  )

  useEffect(() => {
    if (!user || !activeOrgId) return
    void (async () => {
      setLoading(true)
      try {
        if (role === 'client') {
          await ensureClientVisitLinks()
        }
        setVisits(await listVisits(activeOrgId, user.uid, isAdmin, role))
      } catch (error) {
        console.error(error)
        toast.error('Não foi possível carregar as visitas')
      } finally {
        setLoading(false)
      }
    })()
  }, [user, activeOrgId, isAdmin, role])

  const loadTasks = useCallback(async () => {
    if (!visitId || !user) {
      setTasks([])
      return
    }
    if (role === 'client' && !selectedVisit) {
      setTasks([])
      return
    }
    const ownerIdForQuery = selectedVisit?.ownerId ?? user.uid
    try {
      setTasks(await listTasks(visitId, ownerIdForQuery, isAdmin))
    } catch (error) {
      console.error(error)
      toast.error('Erro ao carregar tarefas')
    }
  }, [visitId, user, isAdmin, role, selectedVisit])

  useEffect(() => {
    void loadTasks()
  }, [loadTasks])

  useEffect(() => {
    if (!activeOrgId || role === 'client') {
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
        const profileByUid = new Map(profiles.map((p) => [p.uid, p]))
        const companyUsers: UserProfile[] = nonClientMembers
          .filter((member) => profileByUid.get(member.uid)?.role !== 'admin')
          .map((member) => {
            const prof = profileByUid.get(member.uid)
            return (
              prof ?? {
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
  }, [activeOrgId, role])

  const hasActiveFilters =
    assigneeFilter !== 'todos' || taskSearch.trim().length > 0 || dueFilter !== 'todas'

  const clearFilters = () => {
    setAssigneeFilter('todos')
    setTaskSearch('')
    setDueFilter('todas')
  }

  const activeTasks = useMemo(() => tasks.filter((t) => !t.archived), [tasks])
  const archivedTasks = useMemo(() => tasks.filter((t) => t.archived === true), [tasks])

  const filteredTasks = useMemo(() => {
    const term = taskSearch.trim().toLowerCase()
    const source = showArchived ? archivedTasks : activeTasks
    return source.filter((t) => {
      if (assigneeFilter === '_none') {
        if (t.assigneeId || t.assigneeName) return false
      } else if (assigneeFilter !== 'todos') {
        if (t.assigneeId !== assigneeFilter && t.assigneeName !== assigneeFilter) return false
      }
      if (dueFilter === 'atrasadas' && !isTaskOverdue(t, todayIso)) return false
      if (dueFilter === 'hoje' && (t.status === 'completed' || t.dueDate !== todayIso)) {
        return false
      }
      if (dueFilter === 'sem_prazo' && Boolean(t.dueDate)) return false
      if (term) {
        const matchTitle = t.title.toLowerCase().includes(term)
        const matchDescription = (t.description ?? '').toLowerCase().includes(term)
        const matchAssignee = (t.assigneeName ?? '').toLowerCase().includes(term)
        if (!matchTitle && !matchDescription && !matchAssignee) return false
      }
      return true
    })
  }, [activeTasks, archivedTasks, showArchived, assigneeFilter, taskSearch, dueFilter, todayIso])

  const totalByStatus = useMemo(() => {
    const counts: Record<TaskStatus, number> = { backlog: 0, in_progress: 0, completed: 0 }
    activeTasks.forEach((t) => {
      counts[t.status] += 1
    })
    return counts
  }, [activeTasks])

  const assigneeOptions = useMemo(() => {
    const map = new Map<string, string>()
    for (const member of teamMembers) {
      map.set(member.uid, member.name)
    }
    return Array.from(map.entries()).map(([id, name]) => ({ id, name }))
  }, [teamMembers])

  const grouped = useMemo(() => {
    const map: Record<TaskStatus, Task[]> = {
      backlog: [],
      in_progress: [],
      completed: [],
    }
    filteredTasks.forEach((task) => map[task.status].push(task))
    return map
  }, [filteredTasks])

  const resolveStatus = (overId: string | number): TaskStatus | null => {
    if (COLUMNS.some((c) => c.id === overId)) return overId as TaskStatus
    const overTask = tasks.find((t) => t.id === overId)
    return overTask?.status ?? null
  }

  const onDragStart = (event: DragStartEvent) => {
    setActiveTask(tasks.find((t) => t.id === event.active.id) ?? null)
  }

  const onDragEnd = async (event: DragEndEvent) => {
    if (!canWrite) return
    setActiveTask(null)
    const { active, over } = event
    if (!over) return

    const task = tasks.find((t) => t.id === active.id)
    if (!task) return

    const newStatus = resolveStatus(over.id)
    if (!newStatus || newStatus === task.status) return

    const nextTasks = tasks.map((t) =>
      t.id === task.id ? { ...t, status: newStatus } : t,
    )
    if (newStatus === 'in_progress' && wipLimit != null) {
      const nextInProgress = nextTasks.filter((t) => t.status === 'in_progress').length
      if (nextInProgress > wipLimit) {
        toast.warning(
          `Limite WIP excedido (${nextInProgress}/${wipLimit} em andamento). Conclua uma tarefa antes de puxar outra.`,
        )
      }
    }
    setTasks(nextTasks)
    try {
      await updateTask(task.id, { status: newStatus })
    } catch (error) {
      console.error(error)
      toast.error('Falha ao mover tarefa')
      setTasks((prev) =>
        prev.map((t) => (t.id === task.id ? { ...t, status: task.status } : t)),
      )
      return
    }

    if (selectedVisit && user) {
      try {
        await notifyVisitStakeholders(selectedVisit, {
          type: 'task_status_changed',
          title: 'Tarefa atualizada',
          body: `"${task.title}" — ${TASK_STATUS_LABELS[newStatus]}`,
          visitId: selectedVisit.id,
          entityId: task.id,
          href: `/planejamento?visita=${selectedVisit.id}`,
          actorId: user.uid,
          actorName: profile?.name,
        })
      } catch (error) {
        console.warn('Failed to send task_status_changed notification', error)
      }
    }

    try {
      await refreshProgress(nextTasks)
    } catch (error) {
      // O status da tarefa já foi persistido; uma falha no progresso agregado
      // não deve desfazer o Kanban nem informar que a movimentação falhou.
      console.warn('Failed to sync visit progress after moving task', error)
    }
  }

  const addChecklistItem = () => {
    const text = newChecklistText.trim()
    if (!text) return
    setChecklist((prev) => [
      ...prev,
      { id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, text, done: false },
    ])
    setNewChecklistText('')
  }

  const toggleChecklistItem = (id: string) => {
    setChecklist((prev) =>
      prev.map((item) => (item.id === id ? { ...item, done: !item.done } : item)),
    )
  }

  const removeChecklistItem = (id: string) => {
    setChecklist((prev) => prev.filter((item) => item.id !== id))
  }

  const viewingTask = useMemo(
    () => (viewingTaskId ? tasks.find((t) => t.id === viewingTaskId) ?? null : null),
    [tasks, viewingTaskId],
  )

  const openViewingTask = (task: Task) => {
    setViewingTaskId(task.id)
    setViewingChecklist(task.checklist ? task.checklist.map((item) => ({ ...item })) : [])
  }

  const toggleViewingChecklistItem = async (itemId: string) => {
    if (!canWrite || !viewingTask) return
    const previous = viewingChecklist
    const nextChecklist = viewingChecklist.map((item) =>
      item.id === itemId ? { ...item, done: !item.done } : item,
    )
    setViewingChecklist(nextChecklist)
    setTasks((prev) =>
      prev.map((t) =>
        t.id === viewingTask.id
          ? { ...t, checklist: nextChecklist.length > 0 ? nextChecklist : undefined }
          : t,
      ),
    )
    try {
      await updateTask(viewingTask.id, { checklist: nextChecklist })
    } catch (error) {
      console.error(error)
      toast.error('Não foi possível atualizar o checklist')
      setViewingChecklist(previous)
      setTasks((prev) =>
        prev.map((t) => (t.id === viewingTask.id ? { ...t, checklist: previous } : t)),
      )
    }
  }

  const toggleTaskCompleted = async (task: Task) => {
    if (!canWrite) return
    const nextStatus: TaskStatus = task.status === 'completed' ? 'in_progress' : 'completed'
    const nextTasks = tasks.map((t) =>
      t.id === task.id ? { ...t, status: nextStatus } : t,
    )
    setTasks(nextTasks)
    try {
      await updateTask(task.id, { status: nextStatus })
      await refreshProgress(nextTasks)
      if (nextStatus === 'completed' && selectedVisit) {
        try {
          await notifyVisitStakeholders(selectedVisit, {
            type: 'task_status_changed',
            title: 'Tarefa concluída',
            body: `"${task.title}" foi marcada como concluída`,
            visitId: selectedVisit.id,
            entityId: task.id,
            href: `/planejamento?visita=${selectedVisit.id}`,
            actorId: user?.uid,
            actorName: profile?.name,
          })
        } catch (error) {
          console.warn('Failed to send task_completed notification', error)
        }
      }
    } catch (error) {
      console.error(error)
      toast.error('Não foi possível atualizar o status da tarefa')
      setTasks((prev) =>
        prev.map((t) => (t.id === task.id ? { ...t, status: task.status } : t)),
      )
    }
  }

  const archiveTask = async (task: Task, archived: boolean) => {
    if (!canWrite) return
    setTasks((prev) =>
      prev.map((t) => (t.id === task.id ? { ...t, archived } : t)),
    )
    try {
      await updateTask(task.id, { archived })
      toast.success(archived ? 'Tarefa arquivada' : 'Tarefa restaurada para o quadro')
    } catch (error) {
      console.error(error)
      toast.error('Não foi possível atualizar o arquivamento')
      setTasks((prev) =>
        prev.map((t) => (t.id === task.id ? { ...t, archived: task.archived } : t)),
      )
    }
  }

  const openCreate = () => {
    setEditing(null)
    setChecklist([])
    setNewChecklistText('')
    form.reset({
      title: '',
      description: '',
      dueDate: '',
      assigneeName: '',
      assigneeId: '',
      status: 'backlog',
    })
    setOpen(true)
  }

  const openEdit = (task: Task) => {
    setEditing(task)
    setChecklist(task.checklist ? task.checklist.map((item) => ({ ...item })) : [])
    setNewChecklistText('')
    form.reset({
      title: task.title,
      description: task.description ?? '',
      dueDate: task.dueDate ?? '',
      assigneeName: task.assigneeName ?? '',
      assigneeId: task.assigneeId ?? '',
      status: task.status,
    })
    setOpen(true)
  }

  const handleDeleteRequest = (task: Task) => {
    deleteDialog.requestDelete({ id: task.id, name: task.title })
  }

  const handleDeleteConfirm = () => {
    void deleteDialog.confirm(async (item) => {
      if (!user) return
      try {
        await deleteTask(item.id, user.uid)
        toastMovedToTrash('Tarefa movida para a lixeira')
        const nextTasks = tasks.filter((task) => task.id !== item.id)
        setTasks(nextTasks)
        await refreshProgress(nextTasks)
      } catch (error) {
        console.error(error)
        toast.error('Não foi possível excluir')
        throw error
      }
    })
  }

  const notifyTaskAssignee = async (
    taskId: string,
    taskTitle: string,
    assigneeId: string | undefined,
    previousAssigneeId?: string,
  ) => {
    if (!assigneeId || assigneeId === previousAssigneeId) return
    try {
      await notifyAssignees({
        recipientIds: [assigneeId],
        type: 'task_assigned',
        title: 'Você foi atribuído como responsável',
        body: `"${taskTitle}"${selectedVisit ? ` em ${selectedVisit.title}` : ''}`,
        visitId,
        entityId: taskId,
        href: `/planejamento?visita=${visitId}`,
        actorId: user?.uid,
        actorName: profile?.name,
        dedupeKeyPrefix: `task-assigned:${taskId}:${Date.now()}`,
      })
    } catch (error) {
      console.warn('Failed to notify task assignee', error)
    }
  }

  const onSubmit = form.handleSubmit(async (values) => {
    if (!user || !visitId) return
    setSaving(true)
    try {
      if (editing) {
        await updateTask(editing.id, {
          title: values.title,
          description: values.description?.trim() || '',
          checklist,
          dueDate: values.dueDate || undefined,
          assigneeId: values.assigneeId || undefined,
          assigneeName: values.assigneeName || undefined,
          status: values.status,
        })
        await notifyTaskAssignee(
          editing.id,
          values.title,
          values.assigneeId || undefined,
          editing.assigneeId,
        )
        toast.success('Tarefa atualizada')
      } else {
        const taskId = await createTask(user.uid, {
          visitId,
          title: values.title,
          description: values.description?.trim() || undefined,
          checklist: checklist.length > 0 ? checklist : undefined,
          status: values.status,
          order: grouped[values.status].length,
          dueDate: values.dueDate || undefined,
          assigneeId: values.assigneeId || undefined,
          assigneeName: values.assigneeName || undefined,
        })
        if (selectedVisit) {
          try {
            await notifyVisitStakeholders(selectedVisit, {
              type: 'task_created',
              title: 'Nova tarefa criada',
              body: `"${values.title}" foi adicionada ao planejamento`,
              visitId,
              entityId: taskId,
              href: `/planejamento?visita=${visitId}`,
              actorId: user.uid,
              actorName: profile?.name,
            })
          } catch (error) {
            console.warn('Failed to send task_created notification', error)
          }
        }
        await notifyTaskAssignee(taskId, values.title, values.assigneeId || undefined)
        toast.success('Tarefa criada')
      }
      setOpen(false)
      setEditing(null)
      form.reset({ title: '', dueDate: '', assigneeName: '', status: 'backlog' })
      const ownerIdForQuery = selectedVisit?.ownerId ?? user.uid
      const all = await listTasks(visitId, ownerIdForQuery, isAdmin)
      setTasks(all)
      await refreshProgress(all)
    } catch (error) {
      console.error(error)
      toast.error('Não foi possível salvar a tarefa')
    } finally {
      setSaving(false)
    }
  })

  const experienceNoun = experienceKind === 'eventos' ? 'evento' : 'visita'

  return (
    <div className="animate-fade-in space-y-5">
      <PageHeader
        title="Planejamento"
        description={
          selectedVisit
            ? `${tasks.length} tarefa${tasks.length === 1 ? '' : 's'} · ${selectedVisit.title}`
            : role === 'client'
              ? 'Acompanhe as tarefas das experiências vinculadas a você.'
              : 'Organize as tarefas por experiência no quadro Kanban.'
        }
        actions={
          canWrite ? (
            <Button disabled={!visitId} onClick={openCreate}>
              <Plus className="h-4 w-4" />
              Nova tarefa
            </Button>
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

      {visits.length > 0 || loading ? (
        <div className="space-y-3">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <AppSelect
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
              searchable
              searchPlaceholder={`Buscar ${experienceNoun}…`}
              placeholder={`Selecione ${experienceKind === 'eventos' ? 'um evento' : 'uma visita'}`}
              emptyMessage={
                experienceKind === 'eventos'
                  ? 'Nenhum evento cadastrado ainda.'
                  : 'Nenhuma visita cadastrada ainda.'
              }
              aria-label={
                experienceKind === 'eventos'
                  ? 'Evento em planejamento'
                  : 'Visita em planejamento'
              }
              triggerClassName="w-full sm:w-80"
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
              }))}
            />
            {selectedVisit ? (
              <div className="flex flex-wrap items-center gap-3">
                <div className="flex shrink-0 items-center gap-1.5 text-xs text-muted-foreground">
                  <Users className="h-3.5 w-3.5" />
                  <span>
                    {selectedVisit.teamMemberIds?.length
                      ? `${selectedVisit.teamMemberIds.length} pessoa${selectedVisit.teamMemberIds.length === 1 ? '' : 's'} na equipe`
                      : 'Sem equipe'}
                  </span>
                </div>
                <Select
                  value={wipLimit == null ? 'none' : String(wipLimit)}
                  onValueChange={changeWipLimit}
                >
                  <SelectTrigger className="h-9 w-40 text-xs" aria-label="Limite WIP em andamento">
                    <SelectValue placeholder="Limite WIP" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">WIP: Sem limite</SelectItem>
                    <SelectItem value="2">WIP: máx. 2</SelectItem>
                    <SelectItem value="3">WIP: máx. 3</SelectItem>
                    <SelectItem value="4">WIP: máx. 4</SelectItem>
                    <SelectItem value="5">WIP: máx. 5</SelectItem>
                    <SelectItem value="8">WIP: máx. 8</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            ) : null}
          </div>

          {visitId ? (
            <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
              <div className="relative min-w-[12rem] max-w-xs flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  className="pl-9"
                  placeholder="Buscar tarefa ou responsável"
                  value={taskSearch}
                  onChange={(e) => setTaskSearch(e.target.value)}
                  aria-label="Buscar tarefas"
                />
              </div>
              <Select value={assigneeFilter} onValueChange={setAssigneeFilter}>
                <SelectTrigger className="w-full sm:w-48">
                  <SelectValue placeholder="Responsável" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="todos">Todos responsáveis</SelectItem>
                  <SelectItem value="_none">Sem responsável</SelectItem>
                  {assigneeOptions.map((opt) => (
                    <SelectItem key={opt.id} value={opt.id}>
                      {opt.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select
                value={dueFilter}
                onValueChange={(value) => setDueFilter(value as DueFilter)}
              >
                <SelectTrigger className="w-full sm:w-44">
                  <SelectValue placeholder="Prazo" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="todas">Todos os prazos</SelectItem>
                  <SelectItem value="atrasadas">Atrasadas</SelectItem>
                  <SelectItem value="hoje">Vence hoje</SelectItem>
                  <SelectItem value="sem_prazo">Sem prazo</SelectItem>
                </SelectContent>
              </Select>
              {hasActiveFilters ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-10 gap-1.5 text-muted-foreground"
                  onClick={clearFilters}
                >
                  <X className="h-4 w-4" />
                  Limpar filtros
                </Button>
              ) : null}
              {archivedTasks.length > 0 || showArchived ? (
                <Button
                  type="button"
                  variant={showArchived ? 'secondary' : 'outline'}
                  size="sm"
                  className="h-10 gap-1.5 sm:ml-auto"
                  onClick={() => setShowArchived((prev) => !prev)}
                >
                  <Archive className="h-4 w-4" />
                  Arquivadas ({archivedTasks.length})
                </Button>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}

      {loading ? (
        <Skeleton className="h-80 w-full" />
      ) : visits.length === 0 ? (
        <EmptyState
          icon={ListTodo}
          title={role === 'client' ? 'Nenhuma experiência vinculada' : 'Nenhuma experiência em planejamento'}
          description={
            role === 'client'
              ? 'Quando a equipe vincular você a uma experiência (ou publicar um orçamento), o quadro aparece aqui.'
              : 'Cadastre uma experiência para montar o quadro de tarefas.'
          }
        />
      ) : !visitId ? (
        <Card>
          <CardContent className="p-10 text-center text-sm text-muted-foreground">
            {experienceKind === 'eventos'
              ? 'Selecione um evento para visualizar o Kanban de tarefas.'
              : 'Selecione uma visita para visualizar o Kanban de tarefas.'}
          </CardContent>
        </Card>
      ) : showArchived ? (
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-3">
            <CardTitle className="flex items-center gap-2 text-base font-semibold">
              <Archive className="h-4 w-4" />
              Tarefas arquivadas
            </CardTitle>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setShowArchived(false)}
            >
              Voltar ao quadro
            </Button>
          </CardHeader>
          <CardContent>
            {filteredTasks.length === 0 ? (
              <p className="py-8 text-center text-sm text-muted-foreground">
                Nenhuma tarefa arquivada.
              </p>
            ) : (
              <div className="space-y-2">
                {filteredTasks.map((task) => (
                  <div
                    key={task.id}
                    onClick={() => openViewingTask(task)}
                    className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-border/80 bg-card p-3.5 transition-colors hover:bg-muted/40"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-muted-foreground line-through">
                        {task.title}
                      </p>
                      <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs">
                        {task.assigneeName ? (
                          <span className="inline-flex items-center gap-1.5 rounded-md border border-primary/20 bg-primary/10 py-0.5 pl-0.5 pr-2 font-medium text-primary">
                            <UserAvatar
                              name={task.assigneeName}
                              photoURL={task.assigneeId ? photosByUid[task.assigneeId] : undefined}
                              size="xs"
                            />
                            {task.assigneeName}
                          </span>
                        ) : null}
                        {task.dueDate ? (
                          <span className="inline-flex items-center gap-1 rounded-md border border-sky-500/20 bg-sky-500/12 px-2 py-0.5 font-medium tabular-nums text-sky-700 dark:text-sky-300">
                            <Clock className="h-3 w-3" />
                            {formatDateShort(task.dueDate)}
                          </span>
                        ) : null}
                      </div>
                    </div>
                    {canWrite ? (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="shrink-0 gap-1.5"
                        onClick={(e) => {
                          e.stopPropagation()
                          void archiveTask(task, false)
                        }}
                      >
                        <ArchiveRestore className="h-3.5 w-3.5" />
                        Restaurar
                      </Button>
                    ) : null}
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      ) : (
        <>
          {activeTasks.length > 0 && filteredTasks.length === 0 ? (
            <p className="mb-3 text-sm text-muted-foreground">
              Nenhuma tarefa corresponde aos filtros aplicados.
            </p>
          ) : null}
          <DndContext
            sensors={sensors}
            collisionDetection={closestCorners}
            onDragStart={onDragStart}
            onDragEnd={(e) => void onDragEnd(e)}
          >
            <div className="-mx-4 flex gap-4 overflow-x-auto px-4 pb-2 lg:mx-0 lg:grid lg:grid-cols-3 lg:overflow-visible lg:px-0 lg:pb-0">
              {COLUMNS.map((column) => (
                <div key={column.id} className="min-w-[280px] shrink-0 lg:min-w-0">
                  <KanbanColumn
                    id={column.id}
                    label={column.label}
                    tasks={grouped[column.id]}
                    totalInColumn={totalByStatus[column.id]}
                    wipLimit={column.id === 'in_progress' ? wipLimit : null}
                    todayIso={todayIso}
                    onOpen={openViewingTask}
                    onEdit={openEdit}
                    onDelete={handleDeleteRequest}
                    onToggleComplete={(task) => void toggleTaskCompleted(task)}
                    onArchive={(task) => void archiveTask(task, true)}
                    canWrite={canWrite}
                    photosByUid={photosByUid}
                  />
                </div>
              ))}
            </div>
            <DragOverlay>
              {activeTask ? (
                <div className="rounded-lg border bg-card p-3 shadow-lg">
                  <p className="text-sm font-medium">{activeTask.title}</p>
                </div>
              ) : null}
            </DragOverlay>
          </DndContext>
        </>
      )}

      <Dialog
        open={open}
        onOpenChange={(value) => {
          setOpen(value)
          if (!value) setEditing(null)
        }}
      >
        <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editing ? 'Editar tarefa' : 'Nova tarefa'}</DialogTitle>
          </DialogHeader>
          <form onSubmit={onSubmit} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
              <div className="space-y-3">
                <div className="space-y-2">
                  <Label>Título *</Label>
                  <Input {...form.register('title')} />
                </div>
                <div className="space-y-2">
                  <Label>Descrição</Label>
                  <Textarea
                    rows={3}
                    placeholder="Descreva o que precisa ser feito..."
                    {...form.register('description')}
                  />
                </div>
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <Label>Checklist</Label>
                    {checklist.length > 0 ? (
                      <span className="text-xs tabular-nums text-muted-foreground">
                        {checklist.filter((item) => item.done).length}/{checklist.length}
                      </span>
                    ) : null}
                  </div>
                  {checklist.length > 0 ? (
                    <div className="space-y-1.5 rounded-lg border border-border/70 bg-muted/20 p-2">
                      {checklist.map((item) => (
                        <div
                          key={item.id}
                          className="flex items-center justify-between gap-2 rounded-md px-1.5 py-1 hover:bg-muted/50"
                        >
                          <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 text-sm">
                            <Checkbox
                              checked={item.done}
                              onCheckedChange={() => toggleChecklistItem(item.id)}
                            />
                            <span
                              className={cn(
                                'truncate',
                                item.done && 'text-muted-foreground line-through',
                              )}
                            >
                              {item.text}
                            </span>
                          </label>
                          <button
                            type="button"
                            onClick={() => removeChecklistItem(item.id)}
                            aria-label={`Remover ${item.text}`}
                            className="rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  ) : null}
                  <div className="flex gap-2">
                    <Input
                      value={newChecklistText}
                      onChange={(e) => setNewChecklistText(e.target.value)}
                      placeholder="Adicionar item do checklist..."
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault()
                          addChecklistItem()
                        }
                      }}
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      className="shrink-0"
                      aria-label="Adicionar item"
                      onClick={addChecklistItem}
                    >
                      <Plus className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              </div>

              <div className="space-y-3">
                <div className="space-y-2">
                  <Label>Responsável</Label>
                  <Select
                    value={form.watch('assigneeId') || '_none'}
                    onValueChange={(value) => {
                      if (value === '_none') {
                        form.setValue('assigneeId', '')
                        form.setValue('assigneeName', '')
                        return
                      }
                      const member = teamMembers.find((m) => m.uid === value)
                      form.setValue('assigneeId', value)
                      form.setValue('assigneeName', member?.name ?? value)
                    }}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Selecionar responsável" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="_none">Sem responsável</SelectItem>
                      {teamMembers.map((member) => (
                        <SelectItem key={member.uid} value={member.uid}>
                          <span className="flex min-w-0 items-center gap-2">
                            <UserAvatar name={member.name} photoURL={member.photoURL} size="xs" />
                            <span className="truncate">{member.name}</span>
                          </span>
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label>Prazo</Label>
                  <DatePicker
                    value={form.watch('dueDate')}
                    onChange={(val) => form.setValue('dueDate', val, { shouldDirty: true })}
                  />
                </div>
                <div className="space-y-2">
                  <Label>Status</Label>
                  <Select
                    value={form.watch('status')}
                    onValueChange={(value) => form.setValue('status', value as TaskStatus)}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="backlog">Backlog</SelectItem>
                      <SelectItem value="in_progress">Em andamento</SelectItem>
                      <SelectItem value="completed">Concluídas</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2 border-t border-border/70 pt-3">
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

      <Dialog
        open={Boolean(viewingTask)}
        onOpenChange={(isOpen) => {
          if (!isOpen) setViewingTaskId(null)
        }}
      >
        <DialogContent className="max-h-[90vh] max-w-md overflow-y-auto">
          {viewingTask ? (
            <>
              <DialogHeader className="space-y-2 pr-6">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="secondary">{TASK_STATUS_LABELS[viewingTask.status]}</Badge>
                  {viewingTask.archived ? <Badge variant="outline">Arquivada</Badge> : null}
                  {isTaskOverdue(viewingTask, todayIso) ? (
                    <Badge variant="destructive">Atrasada</Badge>
                  ) : null}
                </div>
                <div className="flex items-start gap-2.5">
                  {canWrite ? (
                    <button
                      type="button"
                      onClick={() => void toggleTaskCompleted(viewingTask)}
                      aria-label={
                        viewingTask.status === 'completed'
                          ? 'Reabrir tarefa'
                          : 'Marcar como concluída'
                      }
                      title={
                        viewingTask.status === 'completed'
                          ? 'Reabrir tarefa'
                          : 'Marcar como concluída'
                      }
                      className={cn(
                        'mt-0.5 shrink-0 rounded-full transition-colors',
                        viewingTask.status === 'completed'
                          ? 'text-emerald-600 hover:text-emerald-500 dark:text-emerald-400'
                          : 'text-muted-foreground/60 hover:text-emerald-600 dark:hover:text-emerald-400',
                      )}
                    >
                      {viewingTask.status === 'completed' ? (
                        <CheckCircle2 className="h-5 w-5" />
                      ) : (
                        <Circle className="h-5 w-5" />
                      )}
                    </button>
                  ) : null}
                  <DialogTitle
                    className={cn(
                      'text-lg leading-snug',
                      viewingTask.status === 'completed' && 'text-muted-foreground line-through',
                    )}
                  >
                    {viewingTask.title}
                  </DialogTitle>
                </div>
              </DialogHeader>

              <div className="space-y-4 pt-1">
                <div className="flex flex-wrap gap-2 text-xs">
                  <span
                    className={cn(
                      'inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 font-medium',
                      viewingTask.assigneeName
                        ? 'border-primary/20 bg-primary/10 text-primary'
                        : 'border-border/60 bg-muted/60 text-muted-foreground',
                    )}
                  >
                    {viewingTask.assigneeName ? (
                      <UserAvatar
                        name={viewingTask.assigneeName}
                        photoURL={
                          viewingTask.assigneeId ? photosByUid[viewingTask.assigneeId] : undefined
                        }
                        size="xs"
                      />
                    ) : (
                      <User className="h-3.5 w-3.5" />
                    )}
                    {viewingTask.assigneeName || 'Sem responsável'}
                  </span>
                  {viewingTask.dueDate ? (
                    <span
                      className={cn(
                        'inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 font-medium tabular-nums',
                        isTaskOverdue(viewingTask, todayIso)
                          ? 'border-destructive/25 bg-destructive/15 text-destructive'
                          : viewingTask.status !== 'completed' && viewingTask.dueDate === todayIso
                            ? 'border-amber-500/25 bg-amber-500/15 text-amber-700 dark:text-amber-400'
                            : 'border-sky-500/20 bg-sky-500/12 text-sky-700 dark:text-sky-300',
                      )}
                    >
                      <Clock className="h-3.5 w-3.5" />
                      Prazo: {formatDateShort(viewingTask.dueDate)}
                    </span>
                  ) : null}
                </div>

                {viewingTask.description ? (
                  <div className="space-y-1.5">
                    <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                      Descrição
                    </p>
                    <p className="whitespace-pre-line rounded-lg border border-border/70 bg-muted/20 p-3 text-sm leading-relaxed text-foreground">
                      {viewingTask.description}
                    </p>
                  </div>
                ) : null}

                {viewingChecklist.length > 0 ? (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                        Checklist
                      </p>
                      <span className="text-xs tabular-nums text-muted-foreground">
                        {viewingChecklist.filter((item) => item.done).length}/
                        {viewingChecklist.length}
                      </span>
                    </div>
                    <div className="space-y-1 rounded-lg border border-border/70 bg-muted/20 p-2">
                      {viewingChecklist.map((item) => (
                        <label
                          key={item.id}
                          className={cn(
                            'flex items-center gap-2.5 rounded-md px-2 py-1.5 text-sm',
                            canWrite ? 'cursor-pointer hover:bg-muted/60' : '',
                          )}
                        >
                          <Checkbox
                            checked={item.done}
                            disabled={!canWrite}
                            onCheckedChange={() => void toggleViewingChecklistItem(item.id)}
                          />
                          <span
                            className={cn(
                              'flex-1',
                              item.done && 'text-muted-foreground line-through',
                            )}
                          >
                            {item.text}
                          </span>
                        </label>
                      ))}
                    </div>
                  </div>
                ) : null}

                {canWrite && (viewingTask.archived || viewingTask.status === 'completed') ? (
                  <div className="flex justify-end border-t border-border/70 pt-3">
                    {viewingTask.archived ? (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="gap-1.5"
                        onClick={() => {
                          void archiveTask(viewingTask, false)
                          setViewingTaskId(null)
                        }}
                      >
                        <ArchiveRestore className="h-3.5 w-3.5" />
                        Restaurar
                      </Button>
                    ) : (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="gap-1.5"
                        onClick={() => {
                          void archiveTask(viewingTask, true)
                          setViewingTaskId(null)
                        }}
                      >
                        <Archive className="h-3.5 w-3.5" />
                        Arquivar
                      </Button>
                    )}
                  </div>
                ) : null}
              </div>
            </>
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
