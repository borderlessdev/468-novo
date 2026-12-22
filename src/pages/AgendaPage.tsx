import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { toast } from 'sonner'
import { toastMovedToTrash } from '@/lib/toast'
import { addDays, format } from 'date-fns'
import {
  Calendar,
  CalendarDays,
  CalendarRange,
  ChevronLeft,
  ChevronRight,
  List,
  MapPin,
  Plus,
  Search,
  Sparkles,
  Upload,
} from 'lucide-react'
import * as XLSX from 'xlsx'
import { PageHeader, EmptyState } from '@/components/shared/PageHeader'
import {
  WeeklyAgenda,
  activityDateKey,
  getWeekStart,
  getWeekStartForDate,
  isDateInWeek,
} from '@/components/agenda/WeeklyAgenda'
import { ConfirmDeleteDialog, useConfirmDelete } from '@/components/shared/ConfirmDeleteDialog'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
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
import { NameChipInput } from '@/components/shared/NameChipInput'
import { useAuth } from '@/contexts/AuthContext'
import { useOrg } from '@/contexts/OrgContext'
import { canEditVisitModule } from '@/lib/access'
import { usesValeDashboard } from '@/lib/orgDashboard'
import { planScheduleCascade } from '@/lib/activitySchedule'
import { activitySchema, type ActivityInput } from '@/lib/validations'
import { visitEventLabel } from '@/lib/visitEvent'
import { activitiesOverlap, cn, formatDate } from '@/lib/utils'
import { useEnforcedExperienceKind } from '@/lib/orgModules'
import { parseProgrammingWorkbook, workbookToCsvForAi, type ImportedActivity } from '@/lib/programmingImport'
import { mapProgrammingImportWithAi } from '@/services/ai'
import { uploadProgrammingSource } from '@/services/documents'
import { listOrganizationMembers } from '@/services/organizations'
import { getUsersByIds } from '@/services/users'
import { listVisits } from '@/services/visits'
import { getVisitorsByIds, listVisitors } from '@/services/visitors'
import { listVisitVisitors } from '@/services/visitVisitors'
import {
  createActivity,
  deleteActivity,
  listActivities,
  replaceVisitActivities,
  updateActivity,
  updateActivityTimes,
} from '@/services/activities'
import {
  deleteGoogleEvent,
  getCalendarStatus,
  syncActivityToGoogle,
  syncVisitToGoogle,
} from '@/services/calendar'
import { notifyAssignees } from '@/services/notifications'
import type { Activity, OrganizationMember, UserProfile, Visit, Visitor } from '@/types'

type ExperienceKindFilter = 'visitas' | 'eventos'

const LAST_VISIT_KEY = 'agenda-last-visita-id'
const LAST_EVENT_KEY = 'agenda-last-evento-id'

function lastSelectedKey(kind: ExperienceKindFilter) {
  return kind === 'eventos' ? LAST_EVENT_KEY : LAST_VISIT_KEY
}

function readLastSelected(kind: ExperienceKindFilter): string {
  return localStorage.getItem(lastSelectedKey(kind)) ?? ''
}

function writeLastSelected(kind: ExperienceKindFilter, id: string) {
  if (!id) {
    localStorage.removeItem(lastSelectedKey(kind))
    return
  }
  localStorage.setItem(lastSelectedKey(kind), id)
}

function matchesExperienceKind(visit: Visit, kind: ExperienceKindFilter): boolean {
  return kind === 'eventos' ? visit.eventKind === 'evento' : visit.eventKind !== 'evento'
}

function kindFromVisit(visit: Pick<Visit, 'eventKind'>): ExperienceKindFilter {
  return visit.eventKind === 'evento' ? 'eventos' : 'visitas'
}

export function AgendaPage() {
  const { user, isAdmin, role, canWrite: canWriteOrg, profile } = useAuth()
  const { activeOrgId, activeOrg, isOrgAdmin } = useOrg()
  const [searchParams, setSearchParams] = useSearchParams()
  const [visits, setVisits] = useState<Visit[]>([])
  const [activities, setActivities] = useState<Activity[]>([])
  const [loading, setLoading] = useState(true)
  const [loadingActivities, setLoadingActivities] = useState(false)
  const [dayFilter, setDayFilter] = useState('')
  const [eventSearch, setEventSearch] = useState('')
  const isValeOrg = usesValeDashboard(activeOrg)
  const [viewMode, setViewMode] = useState<'list' | 'week'>(isValeOrg ? 'list' : 'week')
  const [experienceKind, setExperienceKind] = useState<ExperienceKindFilter>(() => {
    const saved = localStorage.getItem('agenda-experience-kind')
    return saved === 'eventos' ? 'eventos' : 'visitas'
  })
  const orgModules = useEnforcedExperienceKind(experienceKind, setExperienceKind)
  const lastByKindRef = useRef<Record<ExperienceKindFilter, string>>({
    visitas: readLastSelected('visitas'),
    eventos: readLastSelected('eventos'),
  })
  const skippingKindSyncRef = useRef(false)
  const activitiesRequestRef = useRef(0)
  const viewModeTouchedRef = useRef(false)

  // Vale organiza a programação em lista por padrão (a org pode carregar depois da página).
  useEffect(() => {
    if (isValeOrg && !viewModeTouchedRef.current) setViewMode('list')
  }, [isValeOrg])
  const [weekStart, setWeekStart] = useState(() => getWeekStart())
  const weekSyncedVisitRef = useRef<string | null>(null)
  const weekSyncedWithActivitiesRef = useRef(false)
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState<Activity | null>(null)
  const [saving, setSaving] = useState(false)
  const [importing, setImporting] = useState(false)
  const [savingImport, setSavingImport] = useState(false)
  const [importOpen, setImportOpen] = useState(false)
  const [importFileName, setImportFileName] = useState('')
  const [importPreview, setImportPreview] = useState<ImportedActivity[]>([])
  const [importWarnings, setImportWarnings] = useState<string[]>([])
  const [importAiBusy, setImportAiBusy] = useState(false)
  const [lastImportWorkbook, setLastImportWorkbook] = useState<XLSX.WorkBook | null>(null)
  const [lastImportFile, setLastImportFile] = useState<File | null>(null)
  const importInputRef = useRef<HTMLInputElement>(null)
  const deleteDialog = useConfirmDelete<{ id: string; name: string }>()
  const [googleConnected, setGoogleConnected] = useState(false)
  const [syncingVisit, setSyncingVisit] = useState(false)
  const [responsibleChips, setResponsibleChips] = useState<string[]>([])
  const [visitorChips, setVisitorChips] = useState<string[]>([])
  const [orgMembers, setOrgMembers] = useState<OrganizationMember[]>([])
  const [memberProfiles, setMemberProfiles] = useState<UserProfile[]>([])
  const [visitVisitorOptions, setVisitVisitorOptions] = useState<Visitor[]>([])

  const visitId = searchParams.get('visita') ?? ''
  const selectedVisit = visits.find((v) => v.id === visitId)

  const filteredVisits = useMemo(
    () => visits.filter((visit) => matchesExperienceKind(visit, experienceKind)),
    [visits, experienceKind],
  )

  const rememberSelection = (kind: ExperienceKindFilter, id: string) => {
    lastByKindRef.current[kind] = id
    writeLastSelected(kind, id)
  }

  // Lembra a seleção e só alinha o toggle em navegação direta (não no clique do toggle).
  useEffect(() => {
    const skipSync = skippingKindSyncRef.current
    skippingKindSyncRef.current = false
    if (!selectedVisit) return
    const nextKind = kindFromVisit(selectedVisit)
    rememberSelection(nextKind, selectedVisit.id)
    if (skipSync) return
    if (nextKind !== experienceKind) {
      setExperienceKind(nextKind)
      localStorage.setItem('agenda-experience-kind', nextKind)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- só reagir à troca de experiência
  }, [selectedVisit?.id])

  // Se a lista carregar depois do toggle, reaplica a última seleção do tipo atual.
  useEffect(() => {
    if (visitId || visits.length === 0) return
    const remembered = lastByKindRef.current[experienceKind] || readLastSelected(experienceKind)
    if (!remembered) return
    const match = visits.find(
      (visit) => visit.id === remembered && matchesExperienceKind(visit, experienceKind),
    )
    if (!match) return
    skippingKindSyncRef.current = true
    setSearchParams({ visita: match.id })
  }, [visits, experienceKind, visitId, setSearchParams])

  const changeExperienceKind = (kind: ExperienceKindFilter) => {
    if (kind === experienceKind) return

    // Guarda a seleção atual no tipo de origem (visita ou evento).
    if (visitId) {
      const sourceKind = selectedVisit ? kindFromVisit(selectedVisit) : experienceKind
      rememberSelection(sourceKind, visitId)
    }

    skippingKindSyncRef.current = true
    setExperienceKind(kind)
    localStorage.setItem('agenda-experience-kind', kind)
    setEventSearch('')
    setDayFilter('')
    // Limpa calendário imediatamente para não misturar programação do outro tipo.
    setActivities([])
    weekSyncedVisitRef.current = null
    weekSyncedWithActivitiesRef.current = false

    const remembered = lastByKindRef.current[kind] || readLastSelected(kind)
    const match = remembered
      ? visits.find((visit) => visit.id === remembered && matchesExperienceKind(visit, kind))
      : undefined

    if (match) {
      rememberSelection(kind, match.id)
      setSearchParams({ visita: match.id })
      return
    }

    // Não apaga o histórico se a lista ainda não carregou — só limpa a URL.
    setSearchParams({})
  }

  useEffect(() => {
    if (!activeOrgId) {
      setOrgMembers([])
      setMemberProfiles([])
      return
    }
    let cancelled = false
    void listOrganizationMembers(activeOrgId)
      .then(async (members) => {
        if (cancelled) return
        setOrgMembers(members)
        const profiles = await getUsersByIds(members.map((member) => member.uid))
        if (!cancelled) setMemberProfiles(profiles)
      })
      .catch((error) => {
        console.error(error)
        if (!cancelled) {
          setOrgMembers([])
          setMemberProfiles([])
        }
      })
    return () => {
      cancelled = true
    }
  }, [activeOrgId])

  useEffect(() => {
    if (!selectedVisit || !activeOrgId) {
      setVisitVisitorOptions([])
      return
    }
    let cancelled = false
    void (async () => {
      try {
        const [links, all] = await Promise.all([
          listVisitVisitors(selectedVisit.id, selectedVisit.ownerId, isAdmin),
          listVisitors(activeOrgId),
        ])
        const linked = await getVisitorsByIds(links.map((link) => link.visitorId))
        const byId = new Map<string, Visitor>()
        for (const visitor of [...linked, ...all]) {
          byId.set(visitor.id, visitor)
        }
        if (!cancelled) {
          setVisitVisitorOptions(
            [...byId.values()].sort((a, b) =>
              a.name.localeCompare(b.name, 'pt-BR', { sensitivity: 'base' }),
            ),
          )
        }
      } catch (error) {
        console.error(error)
        if (!cancelled) setVisitVisitorOptions([])
      }
    })()
    return () => {
      cancelled = true
    }
  }, [selectedVisit, activeOrgId, isAdmin])

  const photoByUid = useMemo(
    () => new Map(memberProfiles.map((profile) => [profile.uid, profile.photoURL])),
    [memberProfiles],
  )

  const responsibleOptions = useMemo(
    () =>
      orgMembers.map((member) => ({
        id: member.uid,
        label: member.name,
        secondary: member.email,
        photoURL: photoByUid.get(member.uid) ?? null,
      })),
    [orgMembers, photoByUid],
  )

  const visitorOptions = useMemo(
    () =>
      visitVisitorOptions.map((visitor) => ({
        id: visitor.id,
        label: visitor.name,
        secondary: [visitor.document, visitor.company].filter(Boolean).join(' · ') || undefined,
      })),
    [visitVisitorOptions],
  )
  const canWrite = Boolean(
    selectedVisit &&
      user &&
      canEditVisitModule(
        selectedVisit,
        'agenda',
        user.uid,
        role,
        isAdmin,
        isOrgAdmin,
      ),
  )

  const form = useForm<ActivityInput>({
    resolver: zodResolver(activitySchema),
    defaultValues: {
      title: '',
      description: '',
      location: '',
      date: '',
      startTime: '',
      endTime: '',
      responsibleNames: '',
      visitorNames: '',
    },
  })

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

  useEffect(() => {
    if (!user || !canWriteOrg) {
      setGoogleConnected(false)
      return
    }
    void getCalendarStatus().then((status) => setGoogleConnected(status.connected))
  }, [user, canWriteOrg])

  /**
   * Sync com o Google é sempre fire-and-forget: uma falha lá não desfaz o que já
   * foi salvo no Firestore.
   */
  const syncToGoogle = useCallback(
    (activityId: string) => {
      if (!canWrite || !googleConnected) return
      void syncActivityToGoogle(activityId).then((result) => {
        if (result.needsReauth) {
          setGoogleConnected(false)
          return
        }
        if (!result.ok) {
          toast.error(result.error ?? 'Não foi possível sincronizar com o Google Calendar')
          return
        }
        if (result.conflict) {
          toast.warning('Conflito no Google Calendar: já existe compromisso neste horário')
        }
      })
    },
    [canWrite, googleConnected],
  )

  const removeFromGoogle = useCallback(
    (activityId: string) => {
      if (!canWrite || !googleConnected) return
      void deleteGoogleEvent(activityId).then((result) => {
        if (result.needsReauth) {
          setGoogleConnected(false)
          return
        }
        if (!result.ok) {
          toast.error(result.error ?? 'Não foi possível remover o evento do Google Calendar')
        }
      })
    },
    [canWrite, googleConnected],
  )

  const handleSyncVisitToGoogle = async () => {
    if (!visitId) return
    setSyncingVisit(true)
    try {
      const result = await syncVisitToGoogle(visitId)
      if (result.needsReauth) {
        setGoogleConnected(false)
        return
      }
      if (!result.ok) {
        toast.error(result.error ?? 'Não foi possível enviar a programação ao Google')
        return
      }
      toast.success(`${result.synced} de ${result.total} atividade(s) enviada(s) ao Google`)
      if (result.conflicts > 0) {
        toast.warning(`${result.conflicts} atividade(s) com conflito no Google Calendar`)
      }
      if (result.failed > 0) {
        toast.error(`${result.failed} atividade(s) não puderam ser enviadas`)
      }
    } finally {
      setSyncingVisit(false)
    }
  }

  const loadActivities = useCallback(async () => {
    if (!visitId || !user) {
      setActivities([])
      setLoadingActivities(false)
      return
    }
    const requestId = ++activitiesRequestRef.current
    const ownerIdForQuery =
      visits.find((v) => v.id === visitId)?.ownerId ?? user.uid
    setLoadingActivities(true)
    try {
      const items = await listActivities(visitId, ownerIdForQuery, isAdmin)
      if (activitiesRequestRef.current !== requestId) return
      setActivities(items)
      // Garante que a semana do calendário acompanhe a experiência restaurada.
      weekSyncedVisitRef.current = null
      weekSyncedWithActivitiesRef.current = false
    } catch (error) {
      if (activitiesRequestRef.current !== requestId) return
      console.error(error)
      toast.error('Erro ao carregar programação')
      setActivities([])
    } finally {
      if (activitiesRequestRef.current === requestId) {
        setLoadingActivities(false)
      }
    }
  }, [visitId, user, isAdmin, visits])

  useEffect(() => {
    void loadActivities()
  }, [loadActivities])

  const searchedActivities = useMemo(() => {
    const normalizeSearch = (value: string) =>
      value
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLocaleLowerCase('pt-BR')
    const search = normalizeSearch(eventSearch.trim())
    if (!search) return activities
    return activities.filter((activity) =>
      normalizeSearch(activity.title).includes(search),
    )
  }, [activities, eventSearch])

  // Ao abrir/trocar visita (e quando as atividades chegam), posiciona a semana na programação.
  useEffect(() => {
    if (!visitId || loadingActivities) return
    const anchorFromActivities =
      activities.length > 0
        ? [...activities].sort(
            (a, b) =>
              activityDateKey(a).localeCompare(activityDateKey(b)) ||
              a.startTime.localeCompare(b.startTime),
          )[0]
        : null
    const anchorDate = anchorFromActivities
      ? activityDateKey(anchorFromActivities)
      : selectedVisit?.startDate
    if (!anchorDate) return

    if (weekSyncedVisitRef.current !== visitId) {
      setWeekStart(getWeekStartForDate(anchorDate))
      weekSyncedVisitRef.current = visitId
      weekSyncedWithActivitiesRef.current = Boolean(anchorFromActivities)
      return
    }

    // Atividades chegaram depois do 1º posicionamento (ex.: só tínhamos a data da visita).
    if (!weekSyncedWithActivitiesRef.current && anchorFromActivities) {
      setWeekStart(getWeekStartForDate(anchorDate))
      weekSyncedWithActivitiesRef.current = true
    }
  }, [visitId, activities, loadingActivities, selectedVisit?.startDate])

  useEffect(() => {
    if (!visitId) {
      weekSyncedVisitRef.current = null
      weekSyncedWithActivitiesRef.current = false
    }
  }, [visitId])

  useEffect(() => {
    if (!eventSearch.trim() || searchedActivities.length === 0) return
    setWeekStart(getWeekStartForDate(searchedActivities[0].date))
  }, [eventSearch, searchedActivities])

  const filtered = useMemo(() => {
    if (!dayFilter) return searchedActivities
    return searchedActivities.filter((activity) => activityDateKey(activity) === dayFilter)
  }, [searchedActivities, dayFilter])

  const activitiesInWeek = useMemo(
    () =>
      searchedActivities.filter((activity) =>
        isDateInWeek(activityDateKey(activity), weekStart),
      ),
    [searchedActivities, weekStart],
  )

  const jumpToProgrammingWeek = () => {
    const anchor =
      searchedActivities.length > 0
        ? activityDateKey(
            [...searchedActivities].sort(
              (a, b) =>
                activityDateKey(a).localeCompare(activityDateKey(b)) ||
                a.startTime.localeCompare(b.startTime),
            )[0],
          )
        : selectedVisit?.startDate
    if (!anchor) return
    setWeekStart(getWeekStartForDate(anchor))
  }

  const openCreate = () => {
    setEditing(null)
    setResponsibleChips([])
    setVisitorChips([])
    form.reset({
      title: '',
      description: '',
      location: '',
      date: '',
      startTime: '',
      endTime: '',
      responsibleNames: '',
      visitorNames: '',
    })
    setOpen(true)
  }

  const openEdit = (activity: Activity) => {
    setEditing(activity)
    setResponsibleChips([...activity.responsibleNames])
    setVisitorChips([...activity.visitorNames])
    form.reset({
      title: activity.title,
      description: activity.description ?? '',
      location: activity.location ?? '',
      date: activity.date,
      startTime: activity.startTime.slice(11, 16) || activity.startTime,
      endTime: activity.endTime.slice(11, 16) || activity.endTime,
      responsibleNames: activity.responsibleNames.join(', '),
      visitorNames: activity.visitorNames.join(', '),
    })
    setOpen(true)
  }

  const checkConflict = (candidate: ActivityInput, excludeId?: string) => {
    const startTime = `${candidate.date}T${candidate.startTime}:00`
    const endTime = `${candidate.date}T${candidate.endTime}:00`
    const conflict = activities.find(
      (a) =>
        a.id !== excludeId &&
        activitiesOverlap(
          { date: candidate.date, startTime, endTime },
          { date: a.date, startTime: a.startTime, endTime: a.endTime },
        ),
    )
    if (conflict) {
      toast.warning(`Conflito de horário com "${conflict.title}"`)
      return true
    }
    return false
  }

  const resolveResponsibleUids = (names: string[]) => {
    const byName = new Map(
      orgMembers.map((member) => [member.name.trim().toLowerCase(), member.uid]),
    )
    return [
      ...new Set(
        names
          .map((name) => byName.get(name.trim().toLowerCase()))
          .filter((uid): uid is string => Boolean(uid)),
      ),
    ]
  }

  const notifyNewResponsibles = async (
    activityId: string,
    activityTitle: string,
    nextNames: string[],
    previousNames: string[] = [],
  ) => {
    const previous = new Set(previousNames.map((name) => name.trim().toLowerCase()))
    const addedNames = nextNames.filter(
      (name) => !previous.has(name.trim().toLowerCase()),
    )
    const recipientIds = resolveResponsibleUids(addedNames)
    if (recipientIds.length === 0) return

    const experienceTitle = selectedVisit?.title ?? 'experiência'
    try {
      await notifyAssignees({
        recipientIds,
        type: 'activity_assigned',
        title: 'Você foi atribuído como responsável',
        body: `"${activityTitle}" em ${experienceTitle}`,
        visitId,
        entityId: activityId,
        href: `/programacao?visita=${visitId}`,
        actorId: user?.uid,
        actorName: profile?.name,
        dedupeKeyPrefix: `activity-assigned:${activityId}:${Date.now()}`,
      })
    } catch (error) {
      console.warn('Failed to notify activity assignees', error)
    }
  }

  const onSubmit = form.handleSubmit(async (values) => {
    if (!user || !visitId) return
    if (values.endTime <= values.startTime) {
      toast.error('Horário fim deve ser após o início')
      return
    }

    setSaving(true)
    const payload = {
      title: values.title,
      description: values.description,
      location: values.location,
      date: values.date,
      startTime: `${values.date}T${values.startTime}:00`,
      endTime: `${values.date}T${values.endTime}:00`,
      responsibleNames: responsibleChips.map((name) => name.trim()).filter(Boolean),
      visitorNames: visitorChips.map((name) => name.trim()).filter(Boolean),
    }
    try {
      if (editing) {
        const cascade = planScheduleCascade(activities, editing.id, {
          date: values.date,
          startTime: payload.startTime,
          endTime: payload.endTime,
        })
        const cascadingIds = new Set(cascade.map((item) => item.id))
        // Conflito só com itens que não serão deslocados junto (ex.: outro dia / fora da cadeia).
        const conflict = activities.find(
          (activity) =>
            !cascadingIds.has(activity.id) &&
            activitiesOverlap(
              {
                date: payload.date,
                startTime: payload.startTime,
                endTime: payload.endTime,
              },
              {
                date: activity.date,
                startTime: activity.startTime,
                endTime: activity.endTime,
              },
            ),
        )
        if (conflict) {
          toast.warning(`Conflito de horário com "${conflict.title}"`)
          return
        }

        const previousNames = editing.responsibleNames ?? []
        await updateActivity(editing.id, payload)
        const following = cascade.filter((item) => item.id !== editing.id)
        if (following.length > 0) {
          await updateActivityTimes(following)
        }
        await notifyNewResponsibles(
          editing.id,
          payload.title,
          payload.responsibleNames,
          previousNames,
        )
        const shifted = following.length
        toast.success(
          shifted > 0
            ? `Atividade atualizada · ${shifted} horário(s) seguinte(s) ajustado(s)`
            : 'Atividade atualizada',
        )
        for (const item of cascade) syncToGoogle(item.id)
      } else {
        if (checkConflict(values)) return
        const createdId = await createActivity(user.uid, { visitId, ...payload })
        await notifyNewResponsibles(createdId, payload.title, payload.responsibleNames)
        toast.success('Atividade criada')
        syncToGoogle(createdId)
      }
      setOpen(false)
      setEditing(null)
      form.reset()
      await loadActivities()
    } catch (error) {
      console.error(error)
      toast.error('Não foi possível salvar a atividade')
    } finally {
      setSaving(false)
    }
  })

  const handleMoveActivity = async (
    activity: Activity,
    next: { date: string; startTime: string; endTime: string },
  ) => {
    const cascade = planScheduleCascade(activities, activity.id, next)
    const cascadingIds = new Set(cascade.map((item) => item.id))
    const conflict = activities.find(
      (item) =>
        !cascadingIds.has(item.id) &&
        activitiesOverlap(
          { date: next.date, startTime: next.startTime, endTime: next.endTime },
          { date: item.date, startTime: item.startTime, endTime: item.endTime },
        ),
    )
    if (conflict) {
      toast.warning(`Conflito de horário com "${conflict.title}"`)
      return
    }
    try {
      await updateActivityTimes(cascade)
      const shifted = cascade.length - 1
      toast.success(
        shifted > 0
          ? `Atividade movida · ${shifted} horário(s) seguinte(s) ajustado(s)`
          : 'Atividade movida',
      )
      for (const item of cascade) syncToGoogle(item.id)
      await loadActivities()
    } catch (error) {
      console.error(error)
      toast.error('Não foi possível mover a atividade')
    }
  }

  const runAiImport = async (workbook: XLSX.WorkBook) => {
    if (!user || !visitId) return
    setImportAiBusy(true)
    try {
      const fallbackYear = Number(selectedVisit?.startDate.slice(0, 4)) || new Date().getFullYear()
      const { sheetCsv, headers } = workbookToCsvForAi(workbook)
      const result = await mapProgrammingImportWithAi({
        sheetCsv,
        headers,
        fallbackYear,
        existingActivities: activities.map((a) => ({
          title: a.title,
          date: a.date,
          startTime: a.startTime,
          endTime: a.endTime,
        })),
      })
      setImportPreview(result.activities)
      setImportWarnings(result.warnings)
      setImportOpen(true)
      if (result.activities.length === 0) {
        toast.error('A IA não encontrou atividades válidas no arquivo')
      } else {
        toast.success(`${result.activities.length} atividade(s) interpretada(s) com IA`)
      }
    } catch (error) {
      console.error(error)
      toast.error(error instanceof Error ? error.message : 'Falha ao interpretar com IA')
    } finally {
      setImportAiBusy(false)
    }
  }

  const handleImport = async (file: File) => {
    if (!user || !visitId) return
    setImporting(true)
    try {
      const workbook = XLSX.read(await file.arrayBuffer(), { type: 'array', cellDates: true })
      setLastImportWorkbook(workbook)
      setLastImportFile(file)
      setImportFileName(file.name)
      setImportWarnings([])
      const fallbackYear = Number(selectedVisit?.startDate.slice(0, 4)) || new Date().getFullYear()
      try {
        const parsed = parseProgrammingWorkbook(workbook, fallbackYear)
        setImportPreview(parsed)
        setImportOpen(true)
        toast.success(`${parsed.length} atividade(s) extraída(s) para conferência`)
      } catch (parseError) {
        console.warn(parseError)
        toast.message('Parser local não reconheceu o layout. Tentando com IA…')
        await runAiImport(workbook)
      }
    } catch (error) {
      console.error(error)
      toast.error(error instanceof Error ? error.message : 'Não foi possível importar o arquivo')
    } finally {
      setImporting(false)
      if (importInputRef.current) importInputRef.current.value = ''
    }
  }

  const saveImportedActivities = async () => {
    if (!user || !visitId || importPreview.length === 0) return
    setSavingImport(true)
    try {
      const ownerIdForQuery = selectedVisit?.ownerId ?? user.uid
      // Remove a programação atual antes de gravar a nova (substituição, não acumulação).
      const existing = await listActivities(visitId, ownerIdForQuery, isAdmin)
      if (googleConnected) {
        await Promise.all(
          existing
            .filter((activity) => activity.googleEventId)
            .map((activity) => deleteGoogleEvent(activity.id)),
        )
      }
      const { created } = await replaceVisitActivities(
        user.uid,
        visitId,
        importPreview,
        user.uid,
        isAdmin,
        existing,
      )
      let storedFile = false
      if (lastImportFile) {
        try {
          await uploadProgrammingSource(user.uid, visitId, lastImportFile)
          storedFile = true
        } catch (error) {
          console.error(error)
          toast.warning(
            error instanceof Error
              ? `Programação substituída (${created} atividade(s)), mas o arquivo não foi armazenado: ${error.message}`
              : `Programação substituída (${created} atividade(s)), mas o arquivo não foi armazenado.`,
          )
        }
      }
      if (storedFile) {
        toast.success(`Programação substituída: ${created} atividade(s) e arquivo armazenado`)
      } else if (!lastImportFile) {
        toast.success(`Programação substituída: ${created} atividade(s)`)
      }
      const importAnchor = [...importPreview].sort(
        (a, b) =>
          a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime),
      )[0]?.date
      setImportOpen(false)
      setImportPreview([])
      setImportWarnings([])
      setImportFileName('')
      setLastImportWorkbook(null)
      setLastImportFile(null)
      if (importAnchor) {
        setWeekStart(getWeekStartForDate(importAnchor))
        weekSyncedWithActivitiesRef.current = true
      }
      await loadActivities()
      // A criação em lote não devolve os ids: reenviamos a programação inteira da visita.
      if (googleConnected) await handleSyncVisitToGoogle()
    } catch (error) {
      console.error(error)
      toast.error('Não foi possível substituir a programação')
    } finally {
      setSavingImport(false)
    }
  }

  const weekLabel = `${format(weekStart, 'dd/MM/yyyy')} – ${format(addDays(weekStart, 6), 'dd/MM/yyyy')}`

  return (
    <div className="animate-fade-in space-y-5">
      <PageHeader
        title="Programação"
        description={
          selectedVisit
            ? `${searchedActivities.length} atividade${searchedActivities.length === 1 ? '' : 's'} · ${selectedVisit.title}`
            : 'Organize a agenda por experiência — semana ou lista.'
        }
        actions={
          canWriteOrg ? (
            <Button disabled={!visitId || !canWrite || importing} onClick={openCreate}>
              <Plus className="h-4 w-4" />
              Nova atividade
            </Button>
          ) : undefined
        }
      />

      <Card className="w-full">
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <CardTitle className="text-base font-semibold">Experiência e visualização</CardTitle>
            <div className="flex flex-wrap items-center gap-2">
              <div
                className="flex h-10 shrink-0 items-center gap-1 rounded-lg border border-border/70 bg-muted/25 p-1"
                role="tablist"
                aria-label="Tipo de experiência"
                hidden={!orgModules.both}
              >
                <Button
                  type="button"
                  role="tab"
                  size="sm"
                  variant={experienceKind === 'visitas' ? 'secondary' : 'ghost'}
                  className="h-8 gap-2"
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
                  className="h-8 gap-2"
                  aria-selected={experienceKind === 'eventos'}
                  onClick={() => changeExperienceKind('eventos')}
                >
                  <CalendarRange className="h-4 w-4" />
                  Eventos
                </Button>
              </div>
              <div
                className="flex h-10 shrink-0 items-center gap-1 rounded-lg border border-border/70 bg-muted/25 p-1"
                aria-label="Modo de visualização"
              >
                <Button
                  type="button"
                  size="sm"
                  variant={viewMode === 'week' ? 'secondary' : 'ghost'}
                  className="h-8 gap-2"
                  aria-pressed={viewMode === 'week'}
                  onClick={() => {
                    viewModeTouchedRef.current = true
                    setViewMode('week')
                  }}
                >
                  <CalendarDays className="h-4 w-4" />
                  <span className="hidden sm:inline">Semana</span>
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={viewMode === 'list' ? 'secondary' : 'ghost'}
                  className="h-8 gap-2"
                  aria-pressed={viewMode === 'list'}
                  onClick={() => {
                    viewModeTouchedRef.current = true
                    setViewMode('list')
                  }}
                >
                  <List className="h-4 w-4" />
                  <span className="hidden sm:inline">Lista</span>
                </Button>
              </div>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-4 pt-0">
          <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-end">
            <div className="space-y-1.5">
              <Label className="text-xs text-muted-foreground">
                {experienceKind === 'eventos' ? 'Evento' : 'Visita'}
              </Label>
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
                searchPlaceholder={
                  experienceKind === 'eventos' ? 'Buscar evento…' : 'Buscar visita…'
                }
                placeholder={
                  experienceKind === 'eventos'
                    ? 'Selecione um evento'
                    : 'Selecione uma visita'
                }
                emptyMessage={
                  experienceKind === 'eventos'
                    ? 'Nenhum evento cadastrado ainda.'
                    : 'Nenhuma visita cadastrada ainda.'
                }
                aria-label={
                  experienceKind === 'eventos'
                    ? 'Evento para visualizar a programação'
                    : 'Visita para visualizar a programação'
                }
                triggerClassName="w-full"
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
            </div>
            <div className="flex flex-wrap items-end gap-2">
              {viewMode === 'week' ? (
                <div className="flex h-10 items-center gap-1 rounded-lg border border-border/70 bg-muted/15 p-1">
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="h-8 px-2"
                    aria-label="Semana anterior"
                    onClick={() => setWeekStart((d) => addDays(d, -7))}
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="h-8 px-3 text-xs font-medium tabular-nums"
                    onClick={() => setWeekStart(getWeekStart())}
                  >
                    Hoje
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="h-8 px-2"
                    aria-label="Próxima semana"
                    onClick={() => setWeekStart((d) => addDays(d, 7))}
                  >
                    <ChevronRight className="h-4 w-4" />
                  </Button>
                </div>
              ) : (
                <div className="space-y-1.5">
                  <Label htmlFor="agenda-day-filter" className="text-xs text-muted-foreground">
                    Filtrar por dia
                  </Label>
                  <Input
                    id="agenda-day-filter"
                    type="date"
                    value={dayFilter}
                    onChange={(e) => setDayFilter(e.target.value)}
                    aria-label="Filtrar por dia (opcional)"
                    className="w-full sm:w-44"
                  />
                </div>
              )}
              <input
                ref={importInputRef}
                type="file"
                accept=".xlsx,.xls,.csv"
                className="hidden"
                onChange={(event) => {
                  const file = event.target.files?.[0]
                  if (file) void handleImport(file)
                }}
              />
              <Button
                type="button"
                variant="outline"
                disabled={!visitId || !canWrite || importing}
                onClick={() => importInputRef.current?.click()}
              >
                <Upload className="h-4 w-4" />
                {importing ? 'Importando...' : 'Importar'}
              </Button>
              {visitId && canWrite && googleConnected ? (
                <Button
                  type="button"
                  variant="outline"
                  disabled={syncingVisit}
                  onClick={() => void handleSyncVisitToGoogle()}
                  title="Enviar programação desta experiência ao Google Calendar"
                >
                  <Calendar className="h-4 w-4" />
                  {syncingVisit ? 'Enviando...' : 'Google Calendar'}
                </Button>
              ) : null}
            </div>
          </div>

          {visitId ? (
            <div className="relative max-w-lg">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                type="search"
                value={eventSearch}
                onChange={(event) => setEventSearch(event.target.value)}
                placeholder="Pesquisar atividade pelo título..."
                aria-label="Pesquisar atividade pelo título"
                className="pl-9"
              />
            </div>
          ) : null}
        </CardContent>
      </Card>

      {selectedVisit ? (
        <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          <Badge variant="secondary" className="font-normal">
            {visitEventLabel(selectedVisit)}
          </Badge>
          {selectedVisit.pvNumber ? (
            <span className="font-mono text-xs">PV {selectedVisit.pvNumber}</span>
          ) : null}
          <span className="inline-flex items-center gap-1.5">
            <CalendarDays className="h-3.5 w-3.5 opacity-70" />
            {formatDate(selectedVisit.startDate)} — {formatDate(selectedVisit.endDate)}
          </span>
          {[selectedVisit.city, selectedVisit.state].filter(Boolean).length > 0 ? (
            <span className="inline-flex items-center gap-1.5">
              <MapPin className="h-3.5 w-3.5 opacity-70" />
              {[selectedVisit.city, selectedVisit.state].filter(Boolean).join(' · ')}
            </span>
          ) : null}
          {viewMode === 'week' ? (
            <span className="ml-auto tabular-nums text-xs sm:text-sm">Semana · {weekLabel}</span>
          ) : null}
          {viewMode === 'week' &&
          searchedActivities.length > 0 &&
          activitiesInWeek.length === 0 ? (
            <Button type="button" size="sm" variant="secondary" onClick={jumpToProgrammingWeek}>
              Ir à programação
            </Button>
          ) : null}
        </div>
      ) : null}

      {loading ? (
        <Skeleton className="h-64 w-full rounded-xl" />
      ) : !visitId ? (
        <EmptyState
          icon={Calendar}
          title="Selecione uma experiência"
          description="Escolha uma experiência acima para ver e editar a programação de atividades."
        />
      ) : loadingActivities ? (
        <div className="space-y-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} className="h-28 w-full rounded-xl" />
          ))}
        </div>
      ) : viewMode === 'week' ? (
        <div className="space-y-3">
          {searchedActivities.length === 0 ? (
            <EmptyState
              icon={Calendar}
              title={eventSearch ? 'Nenhuma atividade encontrada' : 'Nenhuma atividade nesta experiência'}
              description={
                eventSearch
                  ? 'Tente pesquisar por outro título.'
                  : 'Crie a primeira atividade ou importe um arquivo de programação.'
              }
              action={
                canWrite ? (
                  <Button onClick={openCreate}>
                    <Plus className="h-4 w-4" />
                    Nova atividade
                  </Button>
                ) : undefined
              }
            />
          ) : activitiesInWeek.length === 0 ? (
            <EmptyState
              icon={Calendar}
              title="Nenhuma atividade nesta semana"
              description={`Há ${searchedActivities.length} atividade(s) nesta experiência fora do período exibido.`}
              action={<Button onClick={jumpToProgrammingWeek}>Ir à programação</Button>}
            />
          ) : (
            <Card className="overflow-hidden">
              <CardContent className="p-3 sm:p-4">
                <WeeklyAgenda
                  weekStart={weekStart}
                  activities={searchedActivities}
                  canWrite={canWrite}
                  onActivityClick={openEdit}
                  onMoveActivity={(activity, next) => void handleMoveActivity(activity, next)}
                />
              </CardContent>
            </Card>
          )}
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={Calendar}
          title="Nenhuma atividade"
          description={
            eventSearch || dayFilter
              ? 'Nada corresponde aos filtros atuais.'
              : 'Crie a primeira atividade para esta experiência.'
          }
          action={
            canWrite && !eventSearch && !dayFilter ? (
              <Button onClick={openCreate}>
                <Plus className="h-4 w-4" />
                Nova atividade
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="space-y-2.5">
          <p className="text-sm text-muted-foreground">
            {filtered.length} atividade{filtered.length === 1 ? '' : 's'}
            {dayFilter ? ` em ${formatDate(dayFilter)}` : ''}
          </p>
          {filtered.map((activity) => {
            const start = activity.startTime.slice(11, 16) || activity.startTime
            const end = activity.endTime.slice(11, 16) || activity.endTime
            return (
              <Card
                key={activity.id}
                className={cn(
                  'border-border/70 transition-colors',
                  canWrite && 'hover:border-border hover:bg-muted/15',
                )}
              >
                <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-start sm:justify-between sm:gap-4 sm:p-5">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                      <span className="font-medium tabular-nums text-foreground">
                        {start} – {end}
                      </span>
                      <span className="tabular-nums">{formatDate(activity.date)}</span>
                      {activity.location ? (
                        <span className="inline-flex min-w-0 items-center gap-1">
                          <MapPin className="h-3.5 w-3.5 shrink-0 opacity-70" />
                          <span className="truncate">{activity.location}</span>
                        </span>
                      ) : null}
                    </div>
                    <h3 className="mt-1.5 truncate text-base font-semibold" title={activity.title}>
                      {activity.title}
                    </h3>
                    {activity.description ? (
                      <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">
                        {activity.description}
                      </p>
                    ) : null}
                    {activity.responsibleNames.length > 0 || activity.visitorNames.length > 0 ? (
                      <div className="mt-3 flex flex-wrap gap-1.5">
                        {activity.responsibleNames.map((name) => (
                          <Badge key={`r-${name}`} variant="secondary" className="font-normal">
                            Responsável · {name}
                          </Badge>
                        ))}
                        {activity.visitorNames.map((name) => (
                          <Badge key={`v-${name}`} variant="outline" className="font-normal">
                            Visitante · {name}
                          </Badge>
                        ))}
                      </div>
                    ) : null}
                  </div>
                  {canWrite ? (
                    <div className="flex shrink-0 gap-2">
                      <Button size="sm" variant="outline" onClick={() => openEdit(activity)}>
                        Editar
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                        onClick={() =>
                          deleteDialog.requestDelete({ id: activity.id, name: activity.title })
                        }
                      >
                        Excluir
                      </Button>
                    </div>
                  ) : null}
                </CardContent>
              </Card>
            )
          })}
        </div>
      )}

      <Dialog open={importOpen} onOpenChange={setImportOpen}>
        <DialogContent className="sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>Conferir programação extraída</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="rounded-lg bg-muted/60 px-4 py-3 text-sm">
              <p className="font-medium">{importFileName}</p>
              <p className="text-muted-foreground">
                {importPreview.length} atividade(s) encontrada(s). Ao confirmar, a programação
                atual desta experiência será substituída por esta, e o arquivo original fica salvo
                nos documentos da experiência.
              </p>
            </div>

            {importWarnings.length > 0 ? (
              <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm">
                <p className="mb-1 font-medium">Avisos</p>
                <ul className="list-disc space-y-1 pl-4 text-muted-foreground">
                  {importWarnings.map((warning) => (
                    <li key={warning}>{warning}</li>
                  ))}
                </ul>
              </div>
            ) : null}

            <div className="max-h-[50vh] space-y-2 overflow-y-auto pr-1">
              {importPreview.map((activity, index) => (
                <Card key={`${activity.date}-${activity.startTime}-${index}`}>
                  <CardContent className="p-4">
                    <div className="flex flex-col gap-1 sm:flex-row sm:items-start sm:justify-between">
                      <div>
                        <p className="font-semibold">{activity.title}</p>
                        <p className="text-sm text-muted-foreground">
                          {formatDate(activity.date)} · {activity.startTime.slice(11, 16)}–{activity.endTime.slice(11, 16)}
                        </p>
                      </div>
                      {activity.location ? (
                        <span className="text-sm text-muted-foreground">{activity.location}</span>
                      ) : null}
                    </div>
                    {activity.description ? (
                      <p className="mt-2 text-sm text-muted-foreground">{activity.description}</p>
                    ) : null}
                    {activity.responsibleNames.length > 0 ? (
                      <p className="mt-2 text-xs text-muted-foreground">
                        Responsáveis: {activity.responsibleNames.join(', ')}
                      </p>
                    ) : null}
                    {activity.visitorNames.length > 0 ? (
                      <p className="mt-1 text-xs text-muted-foreground">
                        Visitantes: {activity.visitorNames.join(', ')}
                      </p>
                    ) : null}
                  </CardContent>
                </Card>
              ))}
            </div>

            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button
                type="button"
                variant="outline"
                disabled={importing || savingImport || importAiBusy}
                onClick={() => importInputRef.current?.click()}
              >
                <Upload className="h-4 w-4" />
                {importing ? 'Lendo arquivo...' : 'Escolher outro arquivo'}
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={
                  !lastImportWorkbook || importing || savingImport || importAiBusy
                }
                onClick={() => {
                  if (lastImportWorkbook) void runAiImport(lastImportWorkbook)
                }}
              >
                <Sparkles className="h-4 w-4" />
                {importAiBusy ? 'Interpretando…' : 'Interpretar com IA'}
              </Button>
              <Button
                type="button"
                disabled={savingImport || importing || importAiBusy || importPreview.length === 0}
                onClick={() => void saveImportedActivities()}
              >
                {savingImport ? 'Substituindo...' : 'Substituir programação'}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog
        open={open}
        onOpenChange={(value) => {
          setOpen(value)
          if (!value) {
            setEditing(null)
            setResponsibleChips([])
            setVisitorChips([])
          }
        }}
      >
        <DialogContent
          onPointerDownOutside={(event) => {
            const target = event.target
            if (
              target instanceof Element &&
              target.closest('[data-radix-popper-content-wrapper], [data-radix-popover-content]')
            ) {
              event.preventDefault()
            }
          }}
          onInteractOutside={(event) => {
            const target = event.target
            if (
              target instanceof Element &&
              target.closest('[data-radix-popper-content-wrapper], [data-radix-popover-content]')
            ) {
              event.preventDefault()
            }
          }}
        >
          <DialogHeader>
            <DialogTitle>{editing ? 'Editar atividade' : 'Nova atividade'}</DialogTitle>
          </DialogHeader>
          <form onSubmit={onSubmit} className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-2 sm:col-span-2">
              <Label>Título *</Label>
              <Input {...form.register('title')} />
            </div>
            <div className="space-y-2 sm:col-span-2">
              <Label>Descrição</Label>
              <Input {...form.register('description')} />
            </div>
            <div className="space-y-2 sm:col-span-2">
              <Label>Local</Label>
              <Input {...form.register('location')} />
            </div>
            <div className="grid gap-3 sm:col-span-2 sm:grid-cols-3">
              <div className="space-y-2">
                <Label>Data *</Label>
                <Input type="date" {...form.register('date')} />
              </div>
              <div className="space-y-2">
                <Label>Início *</Label>
                <Input type="time" {...form.register('startTime')} />
              </div>
              <div className="space-y-2">
                <Label>Fim *</Label>
                <Input type="time" {...form.register('endTime')} />
              </div>
            </div>
            <div className="space-y-2 sm:col-span-2">
              <Label>Responsáveis</Label>
              <NameChipInput
                value={responsibleChips}
                onChange={setResponsibleChips}
                options={responsibleOptions}
                placeholder="Pesquisar responsável…"
                emptyMessage="Nenhum membro encontrado"
              />
            </div>
            <div className="space-y-2 sm:col-span-2">
              <Label>Visitantes</Label>
              <NameChipInput
                value={visitorChips}
                onChange={setVisitorChips}
                options={visitorOptions}
                placeholder="Pesquisar visitante…"
                emptyMessage="Nenhum visitante encontrado"
              />
            </div>
            <div className="flex flex-col-reverse gap-2 sm:col-span-2 sm:flex-row sm:items-center sm:justify-between">
              <div>
                {editing && canWrite ? (
                  <Button
                    type="button"
                    variant="destructive"
                    onClick={() => {
                      const activity = editing
                      setOpen(false)
                      setEditing(null)
                      deleteDialog.requestDelete({ id: activity.id, name: activity.title })
                    }}
                  >
                    Mover para lixeira
                  </Button>
                ) : null}
              </div>
              <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                Cancelar
              </Button>
              <Button type="submit" disabled={saving}>
                {saving ? 'Salvando...' : 'Salvar'}
              </Button>
              </div>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDeleteDialog
        open={deleteDialog.open}
        onOpenChange={deleteDialog.handleOpenChange}
        itemName={deleteDialog.target?.name}
        loading={deleteDialog.loading}
        onConfirm={() => {
          void deleteDialog.confirm(async (item) => {
            if (!user) return
            await deleteActivity(item.id, user.uid)
            toastMovedToTrash('Atividade movida para a lixeira')
            removeFromGoogle(item.id)
            await loadActivities()
          })
        }}
      />
    </div>
  )
}
