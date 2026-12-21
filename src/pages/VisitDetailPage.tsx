import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { QRCodeSVG } from 'qrcode.react'
import { toast } from 'sonner'
import { toastMovedToTrash } from '@/lib/toast'
import {
  Ban,
  Calendar,
  ClipboardList,
  Copy,
  DollarSign,
  DownloadCloud,
  FileStack,
  FileText,
  Link2,
  Mail,
  MessageCircle,
  MoreHorizontal,
  RefreshCcw,
  Sparkles,
  Star,
  Trash2,
  Upload,
  UserPlus,
  Users,
  Wallet,
  X,
} from 'lucide-react'
import { PageHeader } from '@/components/shared/PageHeader'
import { UserAvatar } from '@/components/shared/UserAvatar'
import { useUserPhotos } from '@/hooks/useUserPhotos'
import { ConfirmDeleteDialog, useConfirmDelete } from '@/components/shared/ConfirmDeleteDialog'
import { VisitStatusBadge } from '@/components/shared/StatusBadge'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Progress } from '@/components/ui/progress'
import { Skeleton } from '@/components/ui/skeleton'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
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
  canDeleteVisit,
  canEditVisitAnyModule,
  canEditVisitModule,
  canInviteClients,
  canManageVisitAccess,
  isNavAllowed,
} from '@/lib/access'
import { VisitEditorsPanel } from '@/features/visits/VisitEditorsPanel'
import { ClientInviteCard } from '@/features/invites/ClientInviteCard'
import { BRAZILIAN_STATES } from '@/lib/constants'
import { usesValeDashboard } from '@/lib/orgDashboard'
import { VALE_AUDIENCES } from '@/lib/valeAudience'
import { VALE_VPS, valeVpLabel } from '@/lib/valeVp'
import { playbookVisitTypeLabel, visitEventLabel } from '@/lib/visitEvent'
import { visitEditSchema, type VisitEditInput } from '@/lib/validations'
import { VisitEventFields } from '@/features/visits/VisitEventFields'
import { usesCommunityRegistration, usesConfirmationLink, usesCrmIntake } from '@/features/visitors/visitorFormConfig'
import { datesBetween, pruneCommunityDailyCapacity } from '@/lib/date'
import {
  calculateVisitProgress,
  formatCurrency,
  formatDate,
  formatDateTime,
} from '@/lib/utils'
import { listFinanceItems } from '@/services/finance'
import { listTasks, updateTask } from '@/services/tasks'
import { listActivities } from '@/services/activities'
import {
  deleteDocument,
  getDocumentDownloadUrl,
  listDocuments,
  uploadDocument,
} from '@/services/documents'
import { createVisitor, listVisitors, getVisitorsByIds } from '@/services/visitors'
import { parseVisitorWorkbook } from '@/lib/visitorImport'
import {
  linkVisitorToVisit,
  listVisitVisitors,
  unlinkVisitVisitor,
} from '@/services/visitVisitors'
import {
  deleteVisit,
  getSuggestedPvNumber,
  getVisit,
  reserveNewPvNumber,
  syncVisitProgress,
  updateVisit,
} from '@/services/visits'
import { writeActivityLog, listActivityLogsForVisit } from '@/services/activityLogs'
import { duplicateVisit, saveVisitAsTemplate } from '@/services/visitClone'
import { applyPlaybookToVisit, saveVisitAsPlaybook } from '@/services/playbookApply'
import { listPlaybooks } from '@/services/playbooks'
import { listDocumentPlaceholders } from '@/services/documentPlaceholders'
import { unmatchedPlaceholders } from '@/lib/operations'
import { sendVisitSummaryEmail } from '@/services/email'
import { draftCommunication } from '@/services/ai'
import {
  applyVisitIntakeDrafts,
  applyVisitorDraft,
  buildGuestAgenda,
  buildCommunityConfirmationUrl,
  buildGuestPortalUrl,
  createGuestLink,
  createVisitIntakeLink,
  getGuestDrafts,
  getGuestLinkAvailability,
  hasPendingGuestDraft,
  isVisitIntakeLink,
  listLinksForVisit,
  refreshGuestLinkSnapshot,
  revokeLink,
  type GuestLinkSnapshot,
} from '@/services/visitGuestLinks'
import { reviewCommunityRegistration, sendCommunityConfirmationWhatsApp } from '@/services/communityRegistrations'
import {
  sendGuestInviteWhatsAppBulk,
  sendGuestInviteWhatsAppSingle,
} from '@/services/guestWhatsApp'
import { averageRating, listFeedbacksForVisit } from '@/services/visitFeedbacks'
import type {
  Activity,
  ActivityLog,
  DocumentCategory,
  DocumentPlaceholder,
  Playbook,
  PlaybookPhase,
  Task,
  Visit,
  VisitDocument,
  VisitFeedback,
  VisitGuestLink,
  VisitVisitor,
  Visitor,
} from '@/types'

const DOCUMENT_CATEGORIES: { value: DocumentCategory; label: string }[] = [
  { value: 'contrato', label: 'Contrato' },
  { value: 'boarding', label: 'Boarding pass' },
  { value: 'briefing', label: 'Briefing' },
  { value: 'comprovante', label: 'Comprovante' },
  { value: 'programacao', label: 'Programação' },
  { value: 'outro', label: 'Outro' },
]

function documentCategoryLabel(category: DocumentCategory) {
  return DOCUMENT_CATEGORIES.find((item) => item.value === category)?.label ?? category
}

function GuestStatusBadge({ link }: { link: VisitGuestLink }) {
  if (link.confirmationStatus === 'confirmed') {
    return <Badge variant="success">Confirmado</Badge>
  }
  if (link.confirmationStatus === 'declined') {
    return <Badge variant="warning">Recusado</Badge>
  }
  return <Badge variant="muted">Aguardando resposta</Badge>
}

type VisitDetailTab = 'resumo' | 'dados' | 'pessoas' | 'portal' | 'atividade'

const VISIT_DETAIL_TABS: { value: VisitDetailTab; label: string }[] = [
  { value: 'resumo', label: 'Resumo' },
  { value: 'dados', label: 'Dados' },
  { value: 'pessoas', label: 'Pessoas' },
  { value: 'portal', label: 'Portal' },
  { value: 'atividade', label: 'Atividade' },
]

function parseVisitDetailTab(value: string | null): VisitDetailTab {
  if (
    value === 'dados' ||
    value === 'pessoas' ||
    value === 'portal' ||
    value === 'atividade' ||
    value === 'resumo'
  ) {
    return value
  }
  return 'resumo'
}

export function VisitDetailPage() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const requestedTab = parseVisitDetailTab(searchParams.get('tab'))
  const setActiveTab = (tab: VisitDetailTab) => {
    const next = new URLSearchParams(searchParams)
    if (tab === 'resumo') next.delete('tab')
    else next.set('tab', tab)
    setSearchParams(next, { replace: true })
  }
  const { user, isAdmin, isPlatformAdmin, role, profile } = useAuth()
  const { activeOrgId, activeOrg, isOrgAdmin } = useOrg()
  const isValeOrg = usesValeDashboard(activeOrg)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [visit, setVisit] = useState<Visit | null>(null)
  const [linkedVisitors, setLinkedVisitors] = useState<Visitor[]>([])
  const [visitVisitorLinks, setVisitVisitorLinks] = useState<VisitVisitor[]>([])
  const [sendingWaLinkId, setSendingWaLinkId] = useState<string | null>(null)
  const [sendingWaBulk, setSendingWaBulk] = useState(false)
  const [allVisitors, setAllVisitors] = useState<Visitor[]>([])
  const [visitorsCatalogLoaded, setVisitorsCatalogLoaded] = useState(false)
  const [loadingVisitorsCatalog, setLoadingVisitorsCatalog] = useState(false)
  const [documents, setDocuments] = useState<VisitDocument[]>([])
  const [placeholders, setPlaceholders] = useState<DocumentPlaceholder[]>([])
  const [tasks, setTasks] = useState<Task[]>([])
  const [activities, setActivities] = useState<Activity[]>([])
  const [pendingTasks, setPendingTasks] = useState(0)
  const [taskCount, setTaskCount] = useState(0)
  const [togglingTaskId, setTogglingTaskId] = useState<string | null>(null)
  const [financeTotal, setFinanceTotal] = useState(0)
  const [uploading, setUploading] = useState(false)
  const [docCategory, setDocCategory] = useState<DocumentCategory>('outro')
  const [visitorSearch, setVisitorSearch] = useState('')
  const [emailOpen, setEmailOpen] = useState(false)
  const [emailTo, setEmailTo] = useState('')
  const [emailSubject, setEmailSubject] = useState('')
  const [emailBody, setEmailBody] = useState('')
  const [sendingEmail, setSendingEmail] = useState(false)
  const [draftingEmail, setDraftingEmail] = useState(false)
  const [guestInviteOpen, setGuestInviteOpen] = useState(false)
  const [guestInviteBody, setGuestInviteBody] = useState('')
  const [guestInviteLabel, setGuestInviteLabel] = useState('')
  const [draftingGuestInvite, setDraftingGuestInvite] = useState(false)
  const [guestInviteLoadingDots, setGuestInviteLoadingDots] = useState(3)
  const [activityLogs, setActivityLogs] = useState<ActivityLog[]>([])
  const peoplePhotos = useUserPhotos([
    ...tasks.map((task) => task.assigneeId),
    ...activityLogs.map((log) => log.actorId),
  ])
  const [guestLinks, setGuestLinks] = useState<VisitGuestLink[]>([])
  const [feedbacks, setFeedbacks] = useState<VisitFeedback[]>([])
  const [portalBusyId, setPortalBusyId] = useState<string | null>(null)
  const visitorImportRef = useRef<HTMLInputElement>(null)
  const [importingVisitors, setImportingVisitors] = useState(false)
  const [cloning, setCloning] = useState(false)
  const [playbooks, setPlaybooks] = useState<Playbook[]>([])
  const [playbookOpen, setPlaybookOpen] = useState(false)
  const [selectedPlaybookId, setSelectedPlaybookId] = useState('')
  const [applyingPlaybook, setApplyingPlaybook] = useState(false)
  const [duplicatePvOpen, setDuplicatePvOpen] = useState(false)
  const [duplicatePvSuggested, setDuplicatePvSuggested] = useState('')
  const deleteVisitDialog = useConfirmDelete<{ id: string; name: string }>()
  const deleteDocDialog = useConfirmDelete<VisitDocument>()

  const form = useForm<VisitEditInput>({
    resolver: zodResolver(visitEditSchema),
  })
  const { reset } = form

  const load = useCallback(async (options?: { silent?: boolean }) => {
    if (!id || !user) return
    if (!options?.silent) setLoading(true)
    try {
      const visitData = await getVisit(id)
      if (!visitData) {
        toast.error('Visita não encontrada')
        navigate('/experiencias')
        return
      }
      setVisit(visitData)
      reset({
        title: visitData.title,
        company: visitData.company ?? '',
        state: visitData.state ?? '',
        city: visitData.city ?? '',
        vp: visitData.vp ?? '',
        vipAudience: visitData.vipAudience ?? '',
        visitorCountry: visitData.visitorCountry ?? '',
        hasPlanting: visitData.hasPlanting === true,
        planterName: visitData.planterName ?? '',
        postVisitInfo: visitData.postVisitInfo ?? '',
        requesterContact: visitData.requesterContact ?? '',
        approverName: visitData.approverName ?? '',
        startDate: visitData.startDate,
        endDate: visitData.endDate,
        status: visitData.status,
        eventKind: visitData.eventKind,
        vipSubtype: visitData.vipSubtype,
        eventScope: visitData.eventScope,
        objective: visitData.objective ?? '',
        language: visitData.language ?? '',
        arrivalInstructions: visitData.arrivalInstructions ?? '',
        hasTicketSales: visitData.hasTicketSales === true,
        communityDailyCapacity: visitData.communityDailyCapacity ?? {},
      })

      const ownerIdForQuery = visitData.ownerId

      const results = await Promise.allSettled([
        listVisitVisitors(id, ownerIdForQuery, isAdmin),
        listTasks(id, ownerIdForQuery, isAdmin),
        listFinanceItems(id, ownerIdForQuery, isAdmin),
        listDocuments(id, ownerIdForQuery, isAdmin),
        listDocumentPlaceholders(id, ownerIdForQuery, isAdmin),
        listActivities(id, ownerIdForQuery, isAdmin),
        listActivityLogsForVisit(id),
        listLinksForVisit(id),
        listFeedbacksForVisit(id, ownerIdForQuery, isAdmin),
      ])

      const failed = results.filter((result) => result.status === 'rejected')
      if (failed.length > 0) {
        failed.forEach((result) => {
          if (result.status === 'rejected') console.error(result.reason)
        })
        toast.error('Alguns dados da visita não puderam ser carregados')
      }

      const links = results[0].status === 'fulfilled' ? results[0].value : []
      const tasksData = results[1].status === 'fulfilled' ? results[1].value : []
      const finance = results[2].status === 'fulfilled' ? results[2].value : []
      const docs = results[3].status === 'fulfilled' ? results[3].value : []
      const pendingDocs = results[4].status === 'fulfilled' ? results[4].value : []
      const activitiesData = results[5].status === 'fulfilled' ? results[5].value : []
      const logs = results[6].status === 'fulfilled' ? results[6].value : []
      const portalLinks = results[7].status === 'fulfilled' ? results[7].value : []
      const portalFeedbacks = results[8].status === 'fulfilled' ? results[8].value : []

      let linked: Visitor[]
      try {
        linked = await getVisitorsByIds(links.map((l) => l.visitorId))
      } catch (error) {
        console.error(error)
        linked = []
        toast.error('Não foi possível carregar visitantes vinculados')
      }

      setVisitVisitorLinks(links)
      setLinkedVisitors(linked)
      setDocuments(docs)
      setPlaceholders(pendingDocs)
      setTasks(tasksData)
      setActivities(activitiesData)
      setTaskCount(tasksData.length)
      setPendingTasks(tasksData.filter((t) => t.status !== 'completed').length)
      setFinanceTotal(
        finance.reduce((sum, item) => sum + (item.serviceValue ?? 0), 0),
      )
      setActivityLogs(logs)
      setGuestLinks(portalLinks)
      setFeedbacks(portalFeedbacks)

      const progress = calculateVisitProgress(tasksData)
      if (progress !== visitData.progress) {
        try {
          await syncVisitProgress(id, progress)
          setVisit((prev) => (prev ? { ...prev, progress } : prev))
        } catch (error) {
          console.error(error)
        }
      }
    } catch (error) {
      console.error(error)
      toast.error('Erro ao carregar visita')
    } finally {
      if (!options?.silent) setLoading(false)
    }
  }, [id, user, isAdmin, navigate, reset])

  const ensureVisitorsCatalog = useCallback(async () => {
    if (
      !user ||
      !activeOrgId ||
      !visit ||
      !canEditVisitModule(visit, 'visitors', user.uid, role, isAdmin, isOrgAdmin) ||
      visitorsCatalogLoaded ||
      loadingVisitorsCatalog
    ) {
      return
    }
    setLoadingVisitorsCatalog(true)
    try {
      setAllVisitors(await listVisitors(activeOrgId))
      setVisitorsCatalogLoaded(true)
    } catch (error) {
      console.error(error)
      toast.error('Não foi possível carregar o catálogo de visitantes')
    } finally {
      setLoadingVisitorsCatalog(false)
    }
  }, [
    user,
    activeOrgId,
    visit,
    role,
    isAdmin,
    isOrgAdmin,
    visitorsCatalogLoaded,
    loadingVisitorsCatalog,
  ])

  useEffect(() => {
    void load()
  }, [load])

  useEffect(() => {
    setVisitorsCatalogLoaded(false)
    setAllVisitors([])
  }, [id])

  const visitorResults = useMemo(() => {
    const term = visitorSearch.trim().toLowerCase()
    if (!term) return []
    const linkedIds = new Set(linkedVisitors.map((v) => v.id))
    return allVisitors
      .filter(
        (v) =>
          !linkedIds.has(v.id) &&
          (v.name.toLowerCase().includes(term) ||
            v.document.toLowerCase().includes(term)),
      )
      .slice(0, 5)
  }, [visitorSearch, allVisitors, linkedVisitors])

  const onSave = form.handleSubmit(async (values) => {
    if (!id || !visit || !user) return
    if (!canEditVisitAnyModule(visit, user.uid, role, isAdmin, isOrgAdmin)) {
      toast.error('Sem permissão para editar esta visita')
      return
    }
    setSaving(true)
    try {
      const communityDailyCapacity = usesCommunityRegistration(values.eventKind)
        ? pruneCommunityDailyCapacity(
            values.communityDailyCapacity ?? visit.communityDailyCapacity,
            values.startDate,
            values.endDate,
          )
        : undefined
      const payload: Parameters<typeof updateVisit>[1] = {
        title: values.title,
        company: values.company || undefined,
        state: values.state || undefined,
        city: values.city || undefined,
        vp: values.vp || undefined,
        vipAudience:
          values.eventKind === 'visita_vip' ? values.vipAudience || undefined : undefined,
        visitorCountry: values.visitorCountry || undefined,
        hasPlanting: values.hasPlanting === true,
        planterName: values.hasPlanting ? values.planterName || undefined : undefined,
        postVisitInfo: values.postVisitInfo || undefined,
        requesterContact: values.requesterContact || undefined,
        approverName: values.approverName || undefined,
        startDate: values.startDate,
        endDate: values.endDate,
        status: values.status,
        eventKind: values.eventKind,
        vipSubtype: values.vipSubtype,
        eventScope: values.eventScope,
        objective: values.objective || undefined,
        language: values.language || undefined,
        arrivalInstructions: values.arrivalInstructions || undefined,
        hasTicketSales: values.hasTicketSales === true,
        communityDailyCapacity: communityDailyCapacity ?? null,
      }
      await updateVisit(id, payload)
      form.setValue('communityDailyCapacity', communityDailyCapacity ?? {})
      try {
        await writeActivityLog({
          entityType: 'visit',
          entityId: id,
          visitId: id,
          action: 'updated',
          summary: `Visita "${values.title}" atualizada`,
          actorId: user.uid,
          actorName: undefined,
        })
      } catch (error) {
        console.warn(error)
      }
      toast.success('Visita atualizada')
      setVisit((prev) =>
        prev
          ? {
              ...prev,
              title: values.title,
              company: values.company || undefined,
              state: values.state || undefined,
              city: values.city || undefined,
              vp: values.vp || undefined,
              vipAudience:
                values.eventKind === 'visita_vip'
                  ? values.vipAudience || undefined
                  : undefined,
              visitorCountry: values.visitorCountry || undefined,
              hasPlanting: values.hasPlanting === true,
              planterName: values.hasPlanting
                ? values.planterName || undefined
                : undefined,
              postVisitInfo: values.postVisitInfo || undefined,
              requesterContact: values.requesterContact || undefined,
              approverName: values.approverName || undefined,
              startDate: values.startDate,
              endDate: values.endDate,
              status: values.status,
              eventKind: values.eventKind,
              vipSubtype: values.vipSubtype,
              eventScope: values.eventScope,
              objective: values.objective || undefined,
              language: values.language || undefined,
              arrivalInstructions: values.arrivalInstructions || undefined,
              hasTicketSales: values.hasTicketSales === true,
              communityDailyCapacity,
            }
          : prev,
      )
      setActivityLogs((prev) => [
        {
          id: `local-${Date.now()}`,
          entityType: 'visit',
          entityId: id,
          visitId: id,
          action: 'updated',
          summary: `Visita "${values.title}" atualizada`,
          actorId: user!.uid,
          createdAt: new Date().toISOString(),
        },
        ...prev,
      ])
    } catch (error) {
      console.error(error)
      toast.error('Não foi possível salvar')
    } finally {
      setSaving(false)
    }
  })

  const handleDuplicateWithPv = async (pvNumber: string | undefined, isNewPv: boolean) => {
    if (!user || !id || !visit) return
    setCloning(true)
    setDuplicatePvOpen(false)
    try {
      let finalPv = pvNumber
      if (isNewPv) {
        finalPv = await reserveNewPvNumber(visit.orgId, user.uid, pvNumber ?? '')
        if (pvNumber && finalPv !== pvNumber) {
          toast.info(`A PV ${pvNumber} acabou de ser usada. A cópia recebeu a PV ${finalPv}.`)
        }
      }
      const newId = await duplicateVisit(id, user.uid, { pvNumber: finalPv })
      toast.success('Visita duplicada')
      navigate(`/experiencias/${newId}`)
    } catch (error) {
      console.error(error)
      toast.error('Não foi possível duplicar')
    } finally {
      setCloning(false)
    }
  }

  const handleDeleteVisit = () => {
    if (!id || !visit || !user) return
    deleteVisitDialog.requestDelete({ id, name: visit.title })
  }

  const handleDeleteVisitConfirm = () => {
    void deleteVisitDialog.confirm(async (item) => {
      if (!user) return
      await deleteVisit(item.id, user.uid)
      toastMovedToTrash('Visita movida para a lixeira')
      navigate('/experiencias')
    })
  }

  const handleDeleteDocRequest = (doc: VisitDocument) => {
    deleteDocDialog.requestDelete(doc)
  }

  const handleDeleteDocConfirm = () => {
    void deleteDocDialog.confirm(async (doc) => {
      if (!user) return
      await deleteDocument(doc, user.uid)
      toastMovedToTrash('Documento movido para a lixeira')
      setDocuments((prev) => prev.filter((item) => item.id !== doc.id))
    })
  }

  const handleLinkVisitor = async (visitor: Visitor) => {
    if (!user || !id) return
    try {
      const linkId = await linkVisitorToVisit(user.uid, id, visitor.id)
      setVisitorSearch('')
      setVisitVisitorLinks((prev) =>
        prev.some((link) => link.visitorId === visitor.id)
          ? prev
          : [
              ...prev,
              {
                id: linkId,
                visitId: id,
                visitorId: visitor.id,
                ownerId: user.uid,
                rsvpStatus: 'pending',
              },
            ],
      )
      setLinkedVisitors((prev) =>
        prev.some((item) => item.id === visitor.id) ? prev : [...prev, visitor],
      )
      toast.success('Visitante vinculado')
    } catch (error) {
      console.error(error)
      toast.error('Não foi possível vincular')
    }
  }

  const handleImportVisitors = async (file: File) => {
    if (!user || !id || !activeOrgId || !canEditVisitorsModule) return
    setImportingVisitors(true)
    try {
      const rows = parseVisitorWorkbook(await file.arrayBuffer())
      if (rows.length === 0) {
        toast.error('Nenhum visitante válido encontrado na planilha')
        return
      }
      const catalog = visitorsCatalogLoaded
        ? [...allVisitors]
        : await listVisitors(activeOrgId)
      if (!visitorsCatalogLoaded) {
        setAllVisitors(catalog)
        setVisitorsCatalogLoaded(true)
      }
      const byDocument = new Map(
        catalog.map((item) => [item.document.trim().toLowerCase(), item]),
      )
      let created = 0
      let linked = 0
      for (const row of rows) {
        const key = row.document.trim().toLowerCase()
        let visitor = byDocument.get(key)
        if (!visitor) {
          const visitorId = await createVisitor(user.uid, activeOrgId, row)
          visitor = { ...row, id: visitorId, ownerId: user.uid, orgId: activeOrgId }
          byDocument.set(key, visitor)
          setAllVisitors((prev) => [...prev, visitor!])
          created += 1
        }
        const linkId = await linkVisitorToVisit(user.uid, id, visitor.id)
        setVisitVisitorLinks((prev) =>
          prev.some((item) => item.visitorId === visitor.id)
            ? prev
            : [
                ...prev,
                {
                  id: linkId,
                  visitId: id,
                  visitorId: visitor.id,
                  ownerId: user.uid,
                  rsvpStatus: 'pending',
                },
              ],
        )
        setLinkedVisitors((prev) =>
          prev.some((item) => item.id === visitor.id) ? prev : [...prev, visitor],
        )
        linked += 1
      }
      toast.success(
        `${linked} visitante(s) vinculados${created ? ` · ${created} novos no CRM` : ''}`,
      )
    } catch (error) {
      console.error(error)
      toast.error(
        error instanceof Error ? error.message : 'Não foi possível importar a planilha',
      )
    } finally {
      setImportingVisitors(false)
      if (visitorImportRef.current) visitorImportRef.current.value = ''
    }
  }

  const handleUnlinkVisitor = async (visitorId: string) => {
    if (!user || !id) return
    try {
      const link = visitVisitorLinks.find((item) => item.visitorId === visitorId)
      if (link) {
        await unlinkVisitVisitor(link.id)
        setVisitVisitorLinks((prev) => prev.filter((item) => item.id !== link.id))
        setLinkedVisitors((prev) => prev.filter((item) => item.id !== visitorId))
        toast.success('Visitante desvinculado')
      }
    } catch (error) {
      console.error(error)
      toast.error('Não foi possível desvincular')
    }
  }

  const visitVisitorLinkByVisitorId = useMemo(() => {
    const map = new Map<string, VisitVisitor>()
    visitVisitorLinks.forEach((link) => map.set(link.visitorId, link))
    return map
  }, [visitVisitorLinks])

  const handleSendVisitorWhatsApp = async (link: VisitVisitor) => {
    setSendingWaLinkId(link.id)
    try {
      const res = await sendGuestInviteWhatsAppSingle(link.id)
      if (res.status === 'sent') {
        toast.success('Convite enviado por WhatsApp')
      } else if (res.status === 'skipped_no_phone') {
        toast.warning('Visitante sem número de WhatsApp/telefone cadastrado')
      } else if (res.status === 'skipped_no_provider') {
        toast.warning(res.detail || 'WhatsApp Business (Meta) ainda não configurado')
      } else {
        toast.error(res.detail || 'Não foi possível enviar o WhatsApp')
      }
      await load()
    } catch (error) {
      console.error(error)
      toast.error(error instanceof Error ? error.message : 'Falha ao enviar WhatsApp')
    } finally {
      setSendingWaLinkId(null)
    }
  }

  const handleSendAllPendingWhatsApp = async () => {
    if (!id) return
    setSendingWaBulk(true)
    try {
      const res = await sendGuestInviteWhatsAppBulk(id, true)
      if (res.sent > 0) {
        toast.success(
          `${res.sent} convite${res.sent > 1 ? 's' : ''} enviado${res.sent > 1 ? 's' : ''} por WhatsApp${res.skippedNoPhone ? ` · ${res.skippedNoPhone} sem telefone` : ''}`,
        )
      } else if (res.skippedNoProvider > 0) {
        toast.warning('WhatsApp Business (Meta) ainda não configurado nas Functions')
      } else if (res.skippedNoPhone > 0) {
        toast.warning(`${res.skippedNoPhone} visitante(s) sem telefone/WhatsApp cadastrado`)
      } else {
        toast.info('Nenhum visitante pendente para envio')
      }
      await load()
    } catch (error) {
      console.error(error)
      toast.error(error instanceof Error ? error.message : 'Falha ao enviar convites WhatsApp')
    } finally {
      setSendingWaBulk(false)
    }
  }

  const activeLinkByVisitorId = useMemo(() => {
    const map = new Map<string, VisitGuestLink>()
    guestLinks.forEach((link) => {
      if (link.revoked || isVisitIntakeLink(link) || !link.visitorId) return
      const current = map.get(link.visitorId)
      if (!current || link.expiresAt > current.expiresAt) {
        map.set(link.visitorId, link)
      }
    })
    return map
  }, [guestLinks])

  const activeIntakeLink = useMemo(() => {
    const intake = guestLinks
      .filter((link) => isVisitIntakeLink(link) && !link.revoked)
      .sort((a, b) => b.expiresAt.localeCompare(a.expiresAt))
    return intake[0] ?? null
  }, [guestLinks])

  const communityRegistrationLinks = useMemo(
    () => guestLinks.filter((link) => link.purpose === 'community_registration'),
    [guestLinks],
  )

  const feedbackAverage = useMemo(() => averageRating(feedbacks), [feedbacks])

  const confirmationSummary = useMemo(() => {
    const total = linkedVisitors.length
    const rows = linkedVisitors.map((visitor) => {
      const link = activeLinkByVisitorId.get(visitor.id)
      const vvLink = visitVisitorLinkByVisitorId.get(visitor.id)
      const draftWhatsapp = link?.visitorDraft?.whatsapp?.trim()
      const lgpdConsent =
        link?.visitorDraft?.lgpdConsent === true || visitor.lgpdConsent === true
      const lgpdConsentAt =
        link?.visitorDraft?.lgpdConsentAt || visitor.lgpdConsentAt
      const status =
        vvLink?.rsvpStatus === 'confirmed' || vvLink?.rsvpStatus === 'declined'
          ? vvLink.rsvpStatus
          : (link?.confirmationStatus ?? ('pending' as const))
      return {
        visitor,
        link,
        status,
        whatsapp: draftWhatsapp || visitor.whatsapp?.trim() || '',
        lgpdConsent,
        lgpdConsentAt,
      }
    })
    const confirmed = rows.filter((row) => row.status === 'confirmed')
    const declined = rows.filter((row) => row.status === 'declined')
    const pending = rows.filter((row) => row.status === 'pending')
    return { total, confirmed, declined, pending, rows }
  }, [linkedVisitors, activeLinkByVisitorId, visitVisitorLinkByVisitorId])

  const buildSnapshot = useCallback(
    (visitor: Visitor): GuestLinkSnapshot | null => {
      if (!visit) return null
      return {
        visitTitle: visit.title,
        startDate: visit.startDate,
        endDate: visit.endDate,
        visitorName: visitor.name,
        company: visitor.company ?? visit.company,
        city: visit.city,
        arrivalInstructions: visit.arrivalInstructions,
        agenda: buildGuestAgenda(activities),
        orgName: activeOrg?.name,
        orgLogoUrl: activeOrg?.logoUrl,
        eventKind: visit.eventKind,
      }
    },
    [visit, activities, activeOrg?.name, activeOrg?.logoUrl],
  )

  const copyPortalUrl = async (token: string) => {
    const url = buildGuestPortalUrl(token)
    try {
      await navigator.clipboard.writeText(url)
      toast.success('Link do portal copiado')
    } catch {
      toast.error(`Copie manualmente: ${url}`)
    }
  }

  const copyCommunityConfirmationUrl = async (token: string) => {
    const url = buildCommunityConfirmationUrl(token)
    try {
      await navigator.clipboard.writeText(url)
      toast.success('Link de confirmação copiado')
    } catch {
      toast.error(`Copie manualmente: ${url}`)
    }
  }

  const handleGenerateGuestLink = async (visitor: Visitor) => {
    if (!user || !id || !visit) return
    const snapshot = buildSnapshot(visitor)
    if (!snapshot) return
    setPortalBusyId(visitor.id)
    try {
      const link = await createGuestLink({
        ...snapshot,
        visitId: id,
        visitorId: visitor.id,
        ownerId: user.uid,
        createdBy: user.uid,
      })
      setGuestLinks((prev) => [link, ...prev])
      await copyPortalUrl(link.token)
    } catch (error) {
      console.error(error)
      toast.error('Não foi possível gerar o link do portal')
    } finally {
      setPortalBusyId(null)
    }
  }

  const handleGenerateVisitIntakeLink = async () => {
    if (!user || !id || !visit || !activeOrgId) return
    setPortalBusyId('intake')
    try {
      const link = await createVisitIntakeLink({
        visitId: id,
        createdBy: user.uid,
        ownerId: user.uid,
        visitTitle: visit.title,
        startDate: visit.startDate,
        endDate: visit.endDate,
        visitorName: 'Pré-cadastro da visita',
        company: visit.company,
        city: visit.city,
        arrivalInstructions: visit.arrivalInstructions,
        agenda: buildGuestAgenda(activities),
        orgName: activeOrg?.name,
        orgLogoUrl: activeOrg?.logoUrl,
        eventKind: visit.eventKind,
      })
      setGuestLinks((prev) => [link, ...prev])
      await copyPortalUrl(link.token)
      toast.success('Link de cadastro da visita gerado')
    } catch (error) {
      console.error(error)
      toast.error('Não foi possível gerar o link de cadastro')
    } finally {
      setPortalBusyId(null)
    }
  }

  const handleCommunityReview = async (link: VisitGuestLink, decision: 'approve' | 'reject') => {
    try {
      await reviewCommunityRegistration(link.id, decision)
      toast.success(decision === 'approve' ? 'Inscrição aprovada' : 'Inscrição recusada e vaga liberada')
      await load({ silent: true })
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Não foi possível analisar a inscrição')
    }
  }

  const handleSendCommunityWhatsApp = async (link: VisitGuestLink) => {
    try {
      await sendCommunityConfirmationWhatsApp(link.id)
      toast.success('Link de confirmação enviado pelo WhatsApp')
      await load({ silent: true })
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'WhatsApp Business ainda não configurado')
    }
  }

  const handleCommunityCapacityUpdate = async (date: string, value: string) => {
    if (!visit || !value) return
    const capacity = Number(value)
    if (!Number.isInteger(capacity) || capacity < 1) {
      toast.error('Informe ao menos uma vaga para esta data')
      return
    }
    try {
      const startDate = form.getValues('startDate') || visit.startDate
      const endDate = form.getValues('endDate') || visit.endDate
      const next = pruneCommunityDailyCapacity(
        { ...(visit.communityDailyCapacity ?? {}), [date]: capacity },
        startDate,
        endDate,
      )
      await updateVisit(visit.id, { communityDailyCapacity: next ?? null })
      setVisit((current) =>
        current ? { ...current, communityDailyCapacity: next } : current,
      )
      form.setValue('communityDailyCapacity', next ?? {}, { shouldValidate: true })
      toast.success('Vagas atualizadas')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Não foi possível atualizar as vagas')
    }
  }

  const handleRefreshIntakeLink = async (link: VisitGuestLink) => {
    if (!visit) return
    setPortalBusyId(link.id)
    try {
      const snapshot: GuestLinkSnapshot = {
        visitTitle: visit.title,
        startDate: visit.startDate,
        endDate: visit.endDate,
        visitorName: link.visitorName || 'Pré-cadastro da visita',
        company: visit.company,
        city: visit.city,
        arrivalInstructions: visit.arrivalInstructions,
        agenda: buildGuestAgenda(activities),
        orgName: activeOrg?.name,
        orgLogoUrl: activeOrg?.logoUrl,
        eventKind: visit.eventKind,
      }
      await refreshGuestLinkSnapshot(link.id, snapshot)
      setGuestLinks((prev) =>
        prev.map((item) => (item.id === link.id ? { ...item, ...snapshot } : item)),
      )
      toast.success('Dados do portal atualizados')
    } catch (error) {
      console.error(error)
      toast.error('Não foi possível atualizar o portal')
    } finally {
      setPortalBusyId(null)
    }
  }

  const handleApplyIntakeDrafts = async (link: VisitGuestLink) => {
    if (!user || !activeOrgId || !id) return
    setPortalBusyId(link.id)
    try {
      const { visitorIds } = await applyVisitIntakeDrafts({
        linkId: link.id,
        ownerId: user.uid,
        orgId: activeOrgId,
        existingVisitorId: link.visitorId,
      })
      setGuestLinks((prev) =>
        prev.map((item) =>
          item.id === link.id
            ? { ...item, lastAppliedAt: new Date().toISOString() }
            : item,
        ),
      )
      await load({ silent: true })
      toast.success(
        `${visitorIds.length} visitante(s) aplicados e vinculados à visita`,
      )
    } catch (error) {
      console.error(error)
      toast.error(
        error instanceof Error ? error.message : 'Não foi possível aplicar os cadastros',
      )
    } finally {
      setPortalBusyId(null)
    }
  }

  const handleRefreshGuestLink = async (link: VisitGuestLink, visitor: Visitor) => {
    const snapshot = buildSnapshot(visitor)
    if (!snapshot) return
    setPortalBusyId(link.id)
    try {
      await refreshGuestLinkSnapshot(link.id, snapshot)
      setGuestLinks((prev) =>
        prev.map((item) => (item.id === link.id ? { ...item, ...snapshot } : item)),
      )
      toast.success('Dados do portal atualizados')
    } catch (error) {
      console.error(error)
      toast.error('Não foi possível atualizar o portal')
    } finally {
      setPortalBusyId(null)
    }
  }

  const handleRevokeGuestLink = async (link: VisitGuestLink) => {
    setPortalBusyId(link.id)
    try {
      await revokeLink(link.id)
      setGuestLinks((prev) =>
        prev.map((item) => (item.id === link.id ? { ...item, revoked: true } : item)),
      )
      toast.success('Link revogado')
    } catch (error) {
      console.error(error)
      toast.error('Não foi possível revogar o link')
    } finally {
      setPortalBusyId(null)
    }
  }

  const handleApplyGuestDraft = async (link: VisitGuestLink) => {
    if (!link.visitorId) {
      await handleApplyIntakeDrafts(link)
      return
    }
    setPortalBusyId(link.id)
    try {
      await applyVisitorDraft(link.id, link.visitorId)
      const draft = link.visitorDraft
      if (draft) {
        setLinkedVisitors((prev) =>
          prev.map((visitor) =>
            visitor.id === link.visitorId
              ? {
                  ...visitor,
                  name: draft.name ?? visitor.name,
                  document: draft.document ?? visitor.document,
                  cpf: draft.cpf ?? visitor.cpf,
                  company: draft.company ?? visitor.company,
                  role: draft.role ?? visitor.role,
                  nationality: draft.nationality ?? visitor.nationality,
                  sex: draft.sex ?? visitor.sex,
                  birthDate: draft.birthDate ?? visitor.birthDate,
                  phone: draft.phone ?? visitor.phone,
                  email: draft.email ?? visitor.email,
                  emergencyPhone: draft.emergencyPhone ?? visitor.emergencyPhone,
                  neighborhood: draft.neighborhood ?? visitor.neighborhood,
                  weightKg: draft.weightKg ?? visitor.weightKg,
                  shoeSize: draft.shoeSize ?? visitor.shoeSize,
                  shirtSize: draft.shirtSize ?? visitor.shirtSize,
                  dietaryHasRestriction:
                    draft.dietaryHasRestriction ?? visitor.dietaryHasRestriction,
                  dietaryRestriction:
                    draft.dietaryRestriction ?? visitor.dietaryRestriction,
                  language: draft.language ?? visitor.language,
                  notes: draft.notes ?? visitor.notes,
                  mobilityReduced: draft.mobilityReduced ?? visitor.mobilityReduced,
                  mobilityNotes: draft.mobilityNotes ?? visitor.mobilityNotes,
                  comorbidity: draft.comorbidity ?? visitor.comorbidity,
                  comorbidityNotes: draft.comorbidityNotes ?? visitor.comorbidityNotes,
                  specialAttention: draft.specialAttention ?? visitor.specialAttention,
                  specialAttentionNotes:
                    draft.specialAttentionNotes ?? visitor.specialAttentionNotes,
                  fliesByAir: draft.fliesByAir ?? visitor.fliesByAir,
                  hasFlightData: draft.hasFlightData ?? visitor.hasFlightData,
                  arrivalFlight: draft.arrivalFlight ?? visitor.arrivalFlight,
                  departureFlight: draft.departureFlight ?? visitor.departureFlight,
                  hotelName: draft.hotelName ?? visitor.hotelName,
                  whatsapp: draft.whatsapp ?? visitor.whatsapp,
                  lgpdConsent: draft.lgpdConsent ?? visitor.lgpdConsent,
                  lgpdConsentAt: draft.lgpdConsentAt ?? visitor.lgpdConsentAt,
                }
              : visitor,
          ),
        )
      }
      setGuestLinks((prev) =>
        prev.map((item) =>
          item.id === link.id
            ? { ...item, lastAppliedAt: new Date().toISOString() }
            : item,
        ),
      )
      toast.success('Dados do visitante atualizados')
    } catch (error) {
      console.error(error)
      toast.error(
        error instanceof Error ? error.message : 'Não foi possível aplicar os dados',
      )
    } finally {
      setPortalBusyId(null)
    }
  }

  const openPlaybookDialog = async () => {
    if (!user || !activeOrgId) return
    try {
      const items = await listPlaybooks(activeOrgId)
      setPlaybooks(items)
      setSelectedPlaybookId(items[0]?.id ?? '')
      setPlaybookOpen(true)
      if (items.length === 0) {
        toast.error('Crie um playbook em Configurações antes de aplicar')
      }
    } catch (error) {
      console.error(error)
      toast.error('Não foi possível carregar os playbooks')
    }
  }

  const handleApplyPlaybook = async () => {
    if (!user || !id || !visit || !selectedPlaybookId) return
    setApplyingPlaybook(true)
    try {
      const result = await applyPlaybookToVisit({
        playbookId: selectedPlaybookId,
        visitId: id,
        ownerId: user.uid,
        startDate: visit.startDate,
        isAdmin,
        actorId: user.uid,
        actorName: profile?.name,
      })
      toast.success(
        `Playbook aplicado: ${result.tasks} tarefa(s), ${result.activities} atividade(s), ${result.documents} documento(s)`,
      )
      setPlaybookOpen(false)
      await load({ silent: true })
    } catch (error) {
      console.error(error)
      toast.error('Não foi possível aplicar o playbook')
    } finally {
      setApplyingPlaybook(false)
    }
  }

  const handleSaveAsPlaybook = () => {
    if (!user || !id) return
    setCloning(true)
    void saveVisitAsPlaybook(id, user.uid, isAdmin)
      .then(() => toast.success('Playbook salvo em Configurações'))
      .catch((error) => {
        console.error(error)
        toast.error('Não foi possível salvar como playbook')
      })
      .finally(() => setCloning(false))
  }

  const handleToggleChecklistTask = async (task: Task) => {
    if (!canEditPlanningModule) return
    setTogglingTaskId(task.id)
    const nextStatus = task.status === 'completed' ? 'backlog' : 'completed'
    try {
      await updateTask(task.id, { status: nextStatus })
      setTasks((prev) =>
        prev.map((item) => (item.id === task.id ? { ...item, status: nextStatus } : item)),
      )
      setPendingTasks((prev) =>
        nextStatus === 'completed' ? Math.max(0, prev - 1) : prev + 1,
      )
      if (visit) {
        const nextTasks = tasks.map((item) =>
          item.id === task.id ? { ...item, status: nextStatus } : item,
        )
        const progress = calculateVisitProgress(nextTasks)
        setVisit((prev) => (prev ? { ...prev, progress } : prev))
        await syncVisitProgress(visit.id, progress).catch(console.error)
      }
    } catch (error) {
      console.error(error)
      toast.error('Não foi possível atualizar a tarefa')
    } finally {
      setTogglingTaskId(null)
    }
  }

  const tasksByPhase = useMemo(() => {
    const group = (phase: PlaybookPhase) =>
      tasks.filter((task) => (task.phase ?? 'durante') === phase)
    return {
      preparacao: group('preparacao'),
      encerramento: group('encerramento'),
    }
  }, [tasks])

  const activitiesByPhase = useMemo(() => {
    const group = (phase: PlaybookPhase) =>
      activities.filter((activity) => (activity.phase ?? 'durante') === phase)
    return {
      preparacao: group('preparacao'),
      encerramento: group('encerramento'),
    }
  }, [activities])

  const pendingPlaceholders = useMemo(
    () => unmatchedPlaceholders(placeholders, documents),
    [placeholders, documents],
  )

  const placeholdersByPhase = useMemo(() => {
    const group = (phase: PlaybookPhase) =>
      pendingPlaceholders.filter((item) => (item.phase ?? 'durante') === phase)
    return {
      preparacao: group('preparacao'),
      encerramento: group('encerramento'),
    }
  }, [pendingPlaceholders])

  const handleUpload = async (file: File) => {
    if (!user || !id) return
    setUploading(true)
    try {
      const docId = await uploadDocument(user.uid, id, file, docCategory)
      setDocuments((prev) => [
        {
          id: docId,
          visitId: id,
          name: file.name,
          category: docCategory,
          storagePath: `visits/${id}/${docId}/${file.name}`,
          contentType: file.type,
          size: file.size,
          ownerId: user.uid,
          createdAt: new Date().toISOString(),
        },
        ...prev,
      ])
      toast.success('Documento enviado')
    } catch (error) {
      console.error(error)
      toast.error(error instanceof Error ? error.message : 'Falha no upload')
    } finally {
      setUploading(false)
      if (fileInputRef.current) fileInputRef.current.value = ''
    }
  }

  const handleDownloadDoc = async (doc: VisitDocument) => {
    try {
      const url = await getDocumentDownloadUrl(doc.storagePath)
      window.open(url, '_blank', 'noopener,noreferrer')
    } catch (error) {
      console.error(error)
      toast.error('Não foi possível abrir o arquivo')
    }
  }

  const handleDeleteDoc = (doc: VisitDocument) => {
    handleDeleteDocRequest(doc)
  }

  const emailSummary = visit
    ? [
        `Visita: ${visit.title}`,
        visit.company ? `Empresa: ${visit.company}` : '',
        `Período: ${formatDate(visit.startDate)} — ${formatDate(visit.endDate)}`,
        `Status: ${visit.status}`,
        visit.objective ? `Objetivo: ${visit.objective}` : '',
        `Visitantes: ${linkedVisitors.length}`,
        `Tarefas pendentes: ${pendingTasks}`,
        `Total financeiro: ${formatCurrency(financeTotal)}`,
      ]
        .filter(Boolean)
        .join('\n')
    : ''

  const visitDraftContext = () => {
    if (!visit) return {}
    return {
      title: visit.title,
      company: visit.company,
      startDate: visit.startDate,
      endDate: visit.endDate,
      status: visit.status,
      objective: visit.objective,
      visitorCount: linkedVisitors.length,
      pendingTasks,
      financeTotal: formatCurrency(financeTotal),
    }
  }

  const openEmailDialog = () => {
    if (!visit) return
    setEmailSubject(`Resumo da visita: ${visit.title}`)
    setEmailBody(emailSummary)
    setEmailOpen(true)
  }

  const applySimpleEmailSummary = () => {
    if (!visit) return
    setEmailSubject(`Resumo da visita: ${visit.title}`)
    setEmailBody(emailSummary)
  }

  const generateEmailDraft = async (kind: 'visit_summary' | 'internal_briefing') => {
    if (!visit) return
    setDraftingEmail(true)
    try {
      const draft = await draftCommunication({
        kind,
        visitContext: visitDraftContext(),
      })
      if (draft.subject) setEmailSubject(draft.subject)
      setEmailBody(draft.body)
      toast.success(kind === 'internal_briefing' ? 'Briefing gerado' : 'Resumo gerado com IA')
    } catch (error) {
      console.error(error)
      toast.error(error instanceof Error ? error.message : 'Não foi possível gerar o rascunho')
    } finally {
      setDraftingEmail(false)
    }
  }

  const openGuestInviteDraft = async (visitorName: string, token: string) => {
    if (!visit) return
    setGuestInviteLabel(visitorName)
    setGuestInviteBody('')
    setGuestInviteOpen(true)
    setGuestInviteLoadingDots(3)
    setDraftingGuestInvite(true)
    try {
      const draft = await draftCommunication({
        kind: 'guest_invite',
        visitContext: {
          ...visitDraftContext(),
          visitorName,
          portalUrl: buildGuestPortalUrl(token),
        },
      })
      setGuestInviteBody(draft.body)
    } catch (error) {
      console.error(error)
      toast.error(error instanceof Error ? error.message : 'Não foi possível gerar a mensagem')
      setGuestInviteBody(
        `Olá${visitorName ? `, ${visitorName}` : ''}!\n\nSegue o link do portal da visita "${visit.title}":\n${buildGuestPortalUrl(token)}`,
      )
    } finally {
      setDraftingGuestInvite(false)
    }
  }

  useEffect(() => {
    if (!draftingGuestInvite) return

    const interval = window.setInterval(() => {
      setGuestInviteLoadingDots((dots) => (dots === 3 ? 2 : dots + 1))
    }, 450)

    return () => window.clearInterval(interval)
  }, [draftingGuestInvite])

  const handleSendEmail = async () => {
    if (!visit || !user) return
    setSendingEmail(true)
    try {
      await sendVisitSummaryEmail({
        to: emailTo,
        subject: emailSubject.trim() || `Resumo da visita: ${visit.title}`,
        body: emailBody.trim() || emailSummary,
        visitId: visit.id,
        createdBy: user.uid,
      })
      toast.success('Resumo enviado por e-mail')
      setEmailOpen(false)
    } catch (error) {
      console.error(error)
      toast.error(error instanceof Error ? error.message : 'Não foi possível enviar o resumo')
    } finally {
      setSendingEmail(false)
    }
  }

  const showDelete =
    visit && user && canDeleteVisit(role, isAdmin, visit, user.uid, isOrgAdmin)
  const canManageAccess = Boolean(
    visit &&
      user &&
      canManageVisitAccess(role, isAdmin, visit, user.uid, isOrgAdmin),
  )
  const canWrite = Boolean(
    visit &&
      user &&
      canEditVisitAnyModule(visit, user.uid, role, isAdmin, isOrgAdmin),
  )
  const canInviteClientUsers = Boolean(
    user && canInviteClients(isPlatformAdmin, isOrgAdmin, role) && canWrite,
  )
  const canEditVisitorsModule = Boolean(
    visit &&
      user &&
      canEditVisitModule(visit, 'visitors', user.uid, role, isAdmin, isOrgAdmin),
  )
  const canEditPlanningModule = Boolean(
    visit &&
      user &&
      canEditVisitModule(visit, 'planning', user.uid, role, isAdmin, isOrgAdmin),
  )

  if (loading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-48 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    )
  }

  if (!visit) return null

  const activeTab: VisitDetailTab =
    requestedTab === 'portal' && !canEditVisitorsModule ? 'resumo' : requestedTab
  const visibleTabs = VISIT_DETAIL_TABS.filter(
    (tab) => tab.value !== 'portal' || canEditVisitorsModule,
  )

  return (
    <div className="animate-fade-in space-y-6">
      <PageHeader
        title={visit.title}
        description={[
          visitEventLabel(visit),
          visit.company,
          visit.pvNumber ? `PV ${visit.pvNumber}` : null,
        ]
          .filter(Boolean)
          .join(' · ')}
        actions={
          <div className="flex w-full flex-wrap items-center justify-end gap-2 sm:w-auto">
            <Button variant="outline" size="sm" onClick={openEmailDialog}>
              <Mail className="h-4 w-4" />
              Enviar resumo
            </Button>
            {canWrite || showDelete ? (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="outline" size="sm">
                    <MoreHorizontal className="h-4 w-4" />
                    Mais
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-56">
                  {canWrite ? (
                    <>
                      <DropdownMenuItem
                        disabled={!user}
                        onClick={() => void openPlaybookDialog()}
                      >
                        <ClipboardList className="h-4 w-4" />
                        Aplicar playbook
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        disabled={cloning || !user}
                        onClick={() => {
                          if (!user || !id || !visit) return
                          if (!isValeOrg) {
                            void handleDuplicateWithPv(undefined, false)
                            return
                          }
                          void getSuggestedPvNumber(visit.orgId).then((suggested) => {
                            setDuplicatePvSuggested(suggested)
                            setDuplicatePvOpen(true)
                          })
                        }}
                      >
                        <Copy className="h-4 w-4" />
                        Duplicar
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        disabled={cloning || !user}
                        onClick={() => {
                          if (!user || !id) return
                          setCloning(true)
                          void saveVisitAsTemplate(id, user.uid)
                            .then(() => toast.success('Modelo salvo'))
                            .catch((error) => {
                              console.error(error)
                              toast.error('Não foi possível salvar modelo')
                            })
                            .finally(() => setCloning(false))
                        }}
                      >
                        <FileStack className="h-4 w-4" />
                        Salvar como modelo
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        disabled={cloning || !user}
                        onClick={handleSaveAsPlaybook}
                      >
                        <ClipboardList className="h-4 w-4" />
                        Salvar como playbook
                      </DropdownMenuItem>
                    </>
                  ) : null}
                  {showDelete ? (
                    <>
                      {canWrite ? <DropdownMenuSeparator /> : null}
                      <DropdownMenuItem
                        className="text-destructive focus:text-destructive"
                        onClick={handleDeleteVisit}
                      >
                        <Trash2 className="h-4 w-4" />
                        Excluir
                      </DropdownMenuItem>
                    </>
                  ) : null}
                </DropdownMenuContent>
              </DropdownMenu>
            ) : null}
          </div>
        }
      />

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-border/70 bg-muted/15 px-4 py-3">
        <VisitStatusBadge status={visit.status} />
        <span className="text-sm text-muted-foreground">
          PV: <span className="font-mono text-foreground">{visit.pvNumber || '—'}</span>
        </span>
        <span className="inline-flex items-center gap-1.5 text-sm text-muted-foreground">
          <Users className="h-3.5 w-3.5" />
          {linkedVisitors.length} visitante(s) · {pendingTasks} tarefa(s)
        </span>
        <div className="ml-auto flex min-w-[140px] flex-1 items-center gap-2 sm:max-w-xs">
          <Progress value={visit.progress} className="flex-1" />
          <span className="text-xs tabular-nums text-muted-foreground">{visit.progress}%</span>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
        <Link
          to={`/programacao?visita=${visit.id}`}
          className="inline-flex items-center gap-1.5 text-muted-foreground transition-colors hover:text-foreground"
        >
          <Calendar className="h-3.5 w-3.5" />
          Programação
        </Link>
        {isNavAllowed('/planejamento', role, isAdmin, profile?.modulePermissions) ? (
          <Link
            to={`/planejamento?visita=${visit.id}`}
            className="inline-flex items-center gap-1.5 text-muted-foreground transition-colors hover:text-foreground"
          >
            <ClipboardList className="h-3.5 w-3.5" />
            Planejamento
          </Link>
        ) : null}
        {isNavAllowed('/financeiro', role, isAdmin, profile?.modulePermissions) ? (
          <Link
            to={`/financeiro?visita=${visit.id}`}
            className="inline-flex items-center gap-1.5 text-muted-foreground transition-colors hover:text-foreground"
          >
            <DollarSign className="h-3.5 w-3.5" />
            Financeiro ({formatCurrency(financeTotal)})
          </Link>
        ) : null}
        {isNavAllowed('/receitas', role, isAdmin, profile?.modulePermissions) ? (
          <Link
            to={`/receitas?visita=${visit.id}`}
            className="inline-flex items-center gap-1.5 text-muted-foreground transition-colors hover:text-foreground"
          >
            <Wallet className="h-3.5 w-3.5" />
            Receitas
          </Link>
        ) : null}
      </div>

      <div
        className="flex flex-wrap items-center gap-1 rounded-lg border bg-muted/30 p-1"
        aria-label="Seções da experiência"
      >
        {visibleTabs.map(({ value, label }) => (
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

      {activeTab === 'resumo' ? (
      <div className="grid gap-4 lg:grid-cols-2">
        {(
          [
            {
              key: 'preparacao' as const,
              title: 'Checklist de preparação',
              tasks: tasksByPhase.preparacao,
              activities: activitiesByPhase.preparacao,
              docs: placeholdersByPhase.preparacao,
            },
            {
              key: 'encerramento' as const,
              title: 'Checklist de encerramento',
              tasks: tasksByPhase.encerramento,
              activities: activitiesByPhase.encerramento,
              docs: placeholdersByPhase.encerramento,
            },
          ] as const
        ).map((block) => {
          const empty =
            block.tasks.length === 0 &&
            block.activities.length === 0 &&
            block.docs.length === 0
          return (
            <Card key={block.key}>
              <CardHeader className="flex flex-row items-center justify-between space-y-0">
                <CardTitle className="text-base">{block.title}</CardTitle>
                {isNavAllowed('/planejamento', role, isAdmin, profile?.modulePermissions) ? (
                  <Link
                    to={`/planejamento?visita=${visit.id}`}
                    className="text-xs font-medium text-primary hover:underline"
                  >
                    Ver no Planejamento
                  </Link>
                ) : null}
              </CardHeader>
              <CardContent className="space-y-3">
                {empty ? (
                  <p className="text-sm text-muted-foreground">
                    Nenhum item nesta fase. Aplique um playbook ou crie tarefas com fase.
                  </p>
                ) : null}
                {block.tasks.map((task) => (
                  <label
                    key={task.id}
                    className="flex items-start gap-3 rounded-lg border px-3 py-2"
                  >
                    <Checkbox
                      className="mt-0.5"
                      checked={task.status === 'completed'}
                      disabled={!canEditPlanningModule || togglingTaskId === task.id}
                      onCheckedChange={() => void handleToggleChecklistTask(task)}
                    />
                    <div className="min-w-0 flex-1">
                      <p
                        className={
                          task.status === 'completed'
                            ? 'text-sm text-muted-foreground line-through'
                            : 'text-sm font-medium'
                        }
                      >
                        {task.title}
                      </p>
                      <p className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                        <span>
                          {task.dueDate ? `Prazo: ${formatDate(task.dueDate)}` : 'Sem prazo'}
                        </span>
                        {task.assigneeName ? (
                          <>
                            <span>·</span>
                            <span className="inline-flex items-center gap-1">
                              <UserAvatar
                                name={task.assigneeName}
                                photoURL={task.assigneeId ? peoplePhotos[task.assigneeId] : undefined}
                                size="xs"
                              />
                              {task.assigneeName}
                            </span>
                          </>
                        ) : null}
                      </p>
                    </div>
                  </label>
                ))}
                {block.activities.map((activity) => (
                  <div
                    key={activity.id}
                    className="rounded-lg border border-dashed px-3 py-2 text-sm"
                  >
                    <p className="font-medium">{activity.title}</p>
                    <p className="text-xs text-muted-foreground">
                      Atividade · {formatDate(activity.date)}
                      {activity.location ? ` · ${activity.location}` : ''}
                    </p>
                  </div>
                ))}
                {block.docs.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between gap-2 rounded-lg border border-dashed px-3 py-2 text-sm"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-medium">{item.title}</p>
                      <p className="text-xs text-muted-foreground">{item.category}</p>
                    </div>
                    <Badge variant="outline">Arquivo pendente</Badge>
                  </div>
                ))}
              </CardContent>
            </Card>
          )
        })}
      </div>
      ) : null}

      {activeTab === 'dados' ? (
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Informações da visita</CardTitle>
          </CardHeader>
          <CardContent>
            {canWrite ? (
            <form onSubmit={onSave} className="space-y-3">
              <div className="space-y-2">
                <Label>Título *</Label>
                <Input {...form.register('title')} />
              </div>
              <VisitEventFields
                eventKind={form.watch('eventKind')}
                vipSubtype={form.watch('vipSubtype')}
                eventScope={form.watch('eventScope')}
                onEventKindChange={(value) =>
                  form.setValue('eventKind', value, { shouldValidate: true })
                }
                onVipSubtypeChange={(value) =>
                  form.setValue('vipSubtype', value, { shouldValidate: true })
                }
                onEventScopeChange={(value) =>
                  form.setValue('eventScope', value, { shouldValidate: true })
                }
                errors={form.formState.errors}
              />
              {isValeOrg && form.watch('eventKind') === 'visita_vip' ? (
                <div className="space-y-2 border-l-2 border-primary/30 pl-3">
                  <Label htmlFor="vipAudience">Público</Label>
                  <Select
                    value={form.watch('vipAudience') || '_unset'}
                    onValueChange={(value) =>
                      form.setValue('vipAudience', value === '_unset' ? '' : value, {
                        shouldValidate: true,
                      })
                    }
                  >
                    <SelectTrigger id="vipAudience">
                      <SelectValue placeholder="Selecione o público" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="_unset">—</SelectItem>
                      {VALE_AUDIENCES.map((audience) => (
                        <SelectItem key={audience} value={audience}>
                          {audience}
                        </SelectItem>
                      ))}
                      {(() => {
                        const current = form.watch('vipAudience')?.trim()
                        if (!current || (VALE_AUDIENCES as readonly string[]).includes(current)) {
                          return null
                        }
                        return <SelectItem value={current}>{current}</SelectItem>
                      })()}
                    </SelectContent>
                  </Select>
                </div>
              ) : null}
              <div className="space-y-2">
                <Label>Empresa</Label>
                <Input {...form.register('company')} />
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label>Estado</Label>
                  <Select
                    value={form.watch('state') || '_unset'}
                    onValueChange={(value) =>
                      form.setValue('state', value === '_unset' ? '' : value)
                    }
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="UF" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="_unset">—</SelectItem>
                      {BRAZILIAN_STATES.map((uf) => (
                        <SelectItem key={uf} value={uf}>
                          {uf}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label>Cidade</Label>
                  <Input {...form.register('city')} />
                </div>
              </div>
              {isValeOrg ? (
                <div className="space-y-3 rounded-lg border border-border/70 bg-muted/20 p-3">
                  <div className="space-y-2">
                    <Label htmlFor="visitorCountry">País do visitante</Label>
                    <Input
                      id="visitorCountry"
                      placeholder="Ex.: Brasil, Chile, China..."
                      {...form.register('visitorCountry')}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>VP solicitante da visita</Label>
                    <Select
                      value={form.watch('vp') || '_unset'}
                      onValueChange={(value) =>
                        form.setValue('vp', value === '_unset' ? '' : value)
                      }
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="Selecione a VP / área" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="_unset">Sem VP</SelectItem>
                        {VALE_VPS.map((vp) => (
                          <SelectItem key={vp} value={vp}>
                            {vp}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="space-y-2">
                      <Label htmlFor="requesterContact">Ponto focal solicitante</Label>
                      <Input
                        id="requesterContact"
                        placeholder="Nome do ponto focal"
                        {...form.register('requesterContact')}
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="approverName">Responsável pela aprovação</Label>
                      <Input
                        id="approverName"
                        placeholder="Nome do aprovador"
                        {...form.register('approverName')}
                      />
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <Label htmlFor="hasPlanting">Vai ter plantio?</Label>
                      <p className="text-xs text-muted-foreground">Sim ou não</p>
                    </div>
                    <Switch
                      id="hasPlanting"
                      checked={form.watch('hasPlanting') === true}
                      onCheckedChange={(checked) => {
                        form.setValue('hasPlanting', checked)
                        if (!checked) form.setValue('planterName', '')
                      }}
                    />
                  </div>
                  {form.watch('hasPlanting') ? (
                    <div className="space-y-2">
                      <Label htmlFor="planterName">Quem vai plantar?</Label>
                      <Input
                        id="planterName"
                        placeholder="Nome de quem vai plantar"
                        {...form.register('planterName')}
                      />
                    </div>
                  ) : null}
                  <div className="space-y-2">
                    <Label htmlFor="postVisitInfo">Informações essenciais pós visita</Label>
                    <Textarea
                      id="postVisitInfo"
                      rows={3}
                      placeholder="Anotações essenciais após a visita"
                      {...form.register('postVisitInfo')}
                    />
                  </div>
                </div>
              ) : null}
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label>Data início</Label>
                  <Input type="date" {...form.register('startDate')} />
                </div>
                <div className="space-y-2">
                  <Label>Data fim</Label>
                  <Input type="date" {...form.register('endDate')} />
                </div>
              </div>
              <div className="space-y-2">
                <Label>Status</Label>
                <Select
                  value={form.watch('status')}
                  onValueChange={(value) =>
                    form.setValue('status', value as VisitEditInput['status'])
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="planejamento">Planejamento</SelectItem>
                    <SelectItem value="em_andamento">Em andamento</SelectItem>
                    <SelectItem value="concluida">Concluída</SelectItem>
                    <SelectItem value="cancelada">Cancelada</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>Objetivo</Label>
                <Textarea {...form.register('objective')} rows={3} />
              </div>
              <div className="space-y-2">
                <Label>Idioma</Label>
                <Input {...form.register('language')} placeholder="Português, Inglês..." />
              </div>
              <div className="space-y-2">
                <Label>Instruções de chegada</Label>
                <Textarea
                  {...form.register('arrivalInstructions')}
                  rows={3}
                  placeholder="Endereço da portaria, documentos necessários, horário de acesso..."
                />
                <p className="text-xs text-muted-foreground">
                  Exibido no portal do visitante.
                </p>
              </div>
              <label className="flex items-center gap-2 text-sm">
                <Checkbox
                  checked={form.watch('hasTicketSales') === true}
                  onCheckedChange={(checked) =>
                    form.setValue('hasTicketSales', checked === true)
                  }
                />
                Esta experiência tem venda de ingressos (Gestão de Receitas)
              </label>
              <Button type="submit" disabled={saving}>
                {saving ? 'Salvando...' : 'Salvar alterações'}
              </Button>
            </form>
            ) : (
              <dl className="space-y-2 text-sm">
                <div><dt className="text-muted-foreground">Tipo de experiência</dt><dd>{visitEventLabel(visit)}</dd></div>
                <div><dt className="text-muted-foreground">Empresa</dt><dd>{visit.company || '—'}</dd></div>
                {isValeOrg && visit.eventKind === 'visita_vip' ? (
                  <div><dt className="text-muted-foreground">Público</dt><dd>{visit.vipAudience || '—'}</dd></div>
                ) : null}
                {isValeOrg ? (
                  <>
                    <div><dt className="text-muted-foreground">País do visitante</dt><dd>{visit.visitorCountry || '—'}</dd></div>
                    <div><dt className="text-muted-foreground">VP solicitante da visita</dt><dd>{valeVpLabel(visit.vp)}</dd></div>
                    <div><dt className="text-muted-foreground">Ponto focal solicitante</dt><dd>{visit.requesterContact || '—'}</dd></div>
                    <div><dt className="text-muted-foreground">Responsável pela aprovação</dt><dd>{visit.approverName || '—'}</dd></div>
                    <div><dt className="text-muted-foreground">Vai ter plantio?</dt><dd>{visit.hasPlanting ? 'Sim' : 'Não'}</dd></div>
                    {visit.hasPlanting ? (
                      <div><dt className="text-muted-foreground">Quem vai plantar?</dt><dd>{visit.planterName || '—'}</dd></div>
                    ) : null}
                    <div><dt className="text-muted-foreground">Informações essenciais pós visita</dt><dd className="whitespace-pre-line">{visit.postVisitInfo || '—'}</dd></div>
                  </>
                ) : null}
                <div><dt className="text-muted-foreground">Local</dt><dd>{visit.city || '—'}{visit.state ? `, ${visit.state}` : ''}</dd></div>
                <div><dt className="text-muted-foreground">Período</dt><dd>{formatDate(visit.startDate)} — {formatDate(visit.endDate)}</dd></div>
                <div><dt className="text-muted-foreground">Objetivo</dt><dd>{visit.objective || '—'}</dd></div>
                <div><dt className="text-muted-foreground">Idioma</dt><dd>{visit.language || '—'}</dd></div>
                <div><dt className="text-muted-foreground">Instruções de chegada</dt><dd className="whitespace-pre-line">{visit.arrivalInstructions || '—'}</dd></div>
              </dl>
            )}
          </CardContent>
        </Card>

        <div className="space-y-6">
          <VisitEditorsPanel
            visit={visit}
            canManage={canManageAccess}
            onUpdated={(next) => setVisit(next)}
          />

          {canInviteClientUsers && user && activeOrgId ? (
            <ClientInviteCard
              orgId={activeOrgId}
              org={activeOrg}
              createdBy={user.uid}
              visitId={visit.id}
              visitTitle={visit.title}
            />
          ) : null}
        </div>
      </div>
      ) : null}

      {activeTab === 'pessoas' ? (
      <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Visitantes vinculados</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {canEditVisitorsModule ? (
                <div className="space-y-1">
                  <div className="flex flex-wrap gap-2">
                    <input
                      ref={visitorImportRef}
                      type="file"
                      accept=".xlsx,.xls,.csv"
                      className="hidden"
                      onChange={(event) => {
                        const file = event.target.files?.[0]
                        if (file) void handleImportVisitors(file)
                      }}
                    />
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={importingVisitors}
                      onClick={() => visitorImportRef.current?.click()}
                    >
                      <Upload className="h-4 w-4" />
                      {importingVisitors ? 'Importando...' : 'Importar Excel'}
                    </Button>
                    {linkedVisitors.length > 0 ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={sendingWaBulk}
                        onClick={() => void handleSendAllPendingWhatsApp()}
                      >
                        <MessageCircle className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                        {sendingWaBulk ? 'Enviando...' : 'Enviar convites WhatsApp'}
                      </Button>
                    ) : null}
                  </div>
                  <Input
                    placeholder="Buscar visitante para vincular"
                    value={visitorSearch}
                    onFocus={() => {
                      void ensureVisitorsCatalog()
                    }}
                    onChange={(e) => {
                      setVisitorSearch(e.target.value)
                      void ensureVisitorsCatalog()
                    }}
                  />
                  {loadingVisitorsCatalog ? (
                    <p className="text-xs text-muted-foreground">Carregando catálogo…</p>
                  ) : null}
                </div>
              ) : null}
              {canEditVisitorsModule && visitorResults.length > 0 ? (
                <div className="space-y-1">
                  {visitorResults.map((visitor) => (
                    <button
                      key={visitor.id}
                      type="button"
                      onClick={() => void handleLinkVisitor(visitor)}
                      className="flex w-full items-center justify-between rounded-lg border px-3 py-2 text-left text-sm hover:bg-muted"
                    >
                      <span>
                        {visitor.name}
                        <span className="ml-2 text-muted-foreground">
                          {visitor.document}
                        </span>
                      </span>
                      <UserPlus className="h-4 w-4" />
                    </button>
                  ))}
                </div>
              ) : null}
              {linkedVisitors.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  Nenhum visitante vinculado.
                </p>
              ) : (
                <ul className="space-y-2">
                  {linkedVisitors.map((visitor) => {
                    const vvLink = visitVisitorLinkByVisitorId.get(visitor.id)
                    const rsvp = vvLink?.rsvpStatus ?? 'pending'
                    const waStatus = vvLink?.whatsappSendStatus
                    const sendingThis = Boolean(vvLink && sendingWaLinkId === vvLink.id)

                    return (
                      <li
                        key={visitor.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 text-sm"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="font-medium">{visitor.name}</p>
                            {rsvp === 'confirmed' ? (
                              <Badge className="bg-emerald-500/15 text-emerald-700 hover:bg-emerald-500/20 dark:text-emerald-400">
                                Confirmado
                              </Badge>
                            ) : rsvp === 'declined' ? (
                              <Badge variant="destructive">Não vai</Badge>
                            ) : (
                              <Badge variant="secondary">Pendente</Badge>
                            )}
                            {waStatus === 'sent' ? (
                              <span className="text-[11px] text-muted-foreground">
                                WhatsApp enviado
                              </span>
                            ) : waStatus === 'skipped_no_phone' ? (
                              <span className="text-[11px] text-amber-600 dark:text-amber-400">
                                Sem telefone
                              </span>
                            ) : waStatus === 'error' ? (
                              <span
                                className="text-[11px] text-destructive"
                                title={vvLink?.whatsappError}
                              >
                                Erro no WhatsApp
                              </span>
                            ) : null}
                          </div>
                          <p className="text-xs text-muted-foreground">
                            {visitor.company || visitor.document}
                          </p>
                        </div>
                        {canEditVisitorsModule ? (
                          <div className="flex items-center gap-1">
                            {vvLink ? (
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                className="h-8 gap-1.5 px-2.5 text-xs"
                                disabled={sendingThis || sendingWaBulk}
                                onClick={() => void handleSendVisitorWhatsApp(vvLink)}
                              >
                                <MessageCircle className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                                {sendingThis
                                  ? 'Enviando...'
                                  : waStatus === 'sent'
                                    ? 'Reenviar'
                                    : 'WhatsApp'}
                              </Button>
                            ) : null}
                            <Button
                              size="icon"
                              variant="ghost"
                              onClick={() => void handleUnlinkVisitor(visitor.id)}
                            >
                              <X className="h-4 w-4" />
                            </Button>
                          </div>
                        ) : null}
                      </li>
                    )
                  })}
                </ul>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Documentos</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {canEditVisitorsModule ? (
              <>
              <div className="flex flex-col gap-2 sm:flex-row">
                <Select
                  value={docCategory}
                  onValueChange={(v) => setDocCategory(v as DocumentCategory)}
                >
                  <SelectTrigger className="sm:w-40">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {DOCUMENT_CATEGORIES.map((cat) => (
                      <SelectItem key={cat.value} value={cat.value}>
                        {cat.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".pdf,.jpg,.jpeg,.png,.webp"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0]
                    if (file) void handleUpload(file)
                  }}
                />
                <Button
                  variant="outline"
                  disabled={uploading}
                  onClick={() => fileInputRef.current?.click()}
                >
                  <Upload className="h-4 w-4" />
                  {uploading ? 'Enviando...' : 'Upload'}
                </Button>
              </div>
              {pendingPlaceholders.length > 0 ? (
                <ul className="space-y-2">
                  {pendingPlaceholders.map((item) => (
                    <li
                      key={item.id}
                      className="flex items-center justify-between rounded-lg border border-dashed px-3 py-2 text-sm"
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <FileText className="h-4 w-4 shrink-0 text-muted-foreground" />
                        <div className="min-w-0">
                          <p className="truncate font-medium">{item.title}</p>
                          <p className="text-xs text-muted-foreground">{item.category}</p>
                        </div>
                      </div>
                      <Badge variant="outline">Pendente</Badge>
                    </li>
                  ))}
                </ul>
              ) : null}
              {documents.length === 0 && placeholders.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  Nenhum documento. Requer Firebase Storage habilitado.
                </p>
              ) : documents.length === 0 ? null : (
                <ul className="space-y-2">
                  {documents.map((doc) => (
                    <li
                      key={doc.id}
                      className="flex items-center justify-between rounded-lg border px-3 py-2 text-sm"
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <FileText className="h-4 w-4 shrink-0 text-muted-foreground" />
                        <div className="min-w-0">
                          <p className="truncate font-medium">{doc.name}</p>
                          <p className="text-xs text-muted-foreground">
                            {documentCategoryLabel(doc.category)}
                          </p>
                        </div>
                      </div>
                      <div className="flex gap-1">
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => void handleDownloadDoc(doc)}
                        >
                          Abrir
                        </Button>
                        <Button
                          size="sm"
                          variant="destructive"
                          onClick={() => handleDeleteDoc(doc)}
                        >
                          Excluir
                        </Button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
              </>
              ) : documents.length === 0 && placeholders.length === 0 ? (
                <p className="text-sm text-muted-foreground">Nenhum documento.</p>
              ) : (
                <ul className="space-y-2">
                  {pendingPlaceholders.map((item) => (
                    <li
                      key={item.id}
                      className="flex items-center justify-between rounded-lg border border-dashed px-3 py-2 text-sm"
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <FileText className="h-4 w-4 shrink-0 text-muted-foreground" />
                        <p className="truncate font-medium">{item.title}</p>
                      </div>
                      <Badge variant="outline">Pendente</Badge>
                    </li>
                  ))}
                  {documents.map((doc) => (
                    <li
                      key={doc.id}
                      className="flex items-center justify-between rounded-lg border px-3 py-2 text-sm"
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <FileText className="h-4 w-4 shrink-0 text-muted-foreground" />
                        <p className="truncate font-medium">{doc.name}</p>
                      </div>
                      <Button size="sm" variant="ghost" onClick={() => void handleDownloadDoc(doc)}>
                        Abrir
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
      </div>
      ) : null}

      {activeTab === 'portal' && canEditVisitorsModule ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Portal do visitante</CardTitle>
            <p className="text-sm text-muted-foreground">
              {usesCommunityRegistration(visit.eventKind)
                ? 'Comunidade: envie o link de inscrição. Após a análise, o link individual de confirmação é liberado.'
                : usesCrmIntake(visit.eventKind)
                ? 'Visita VIP: envie o link único de cadastro. Os dados entram no CRM ligados a esta experiência.'
                : usesConfirmationLink(visit.eventKind)
                  ? 'Comunidade e evento: envie o link de confirmação para cada visitante vinculado.'
                  : 'Use o link único para cadastro ou os links individuais para confirmar presença.'}
            </p>
          </CardHeader>
          <CardContent className="space-y-4">
            {usesConfirmationLink(visit.eventKind) ? null : (
            <div className="space-y-3 rounded-lg border border-primary/25 bg-primary/5 px-3 py-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="text-sm font-semibold">Link único de cadastro da visita</p>
                  <p className="text-xs text-muted-foreground">
                    Um só link para os visitantes — podem incluir várias pessoas
                    na mesma solicitação.
                  </p>
                </div>
                {!activeIntakeLink ? (
                  <Button
                    size="sm"
                    disabled={portalBusyId === 'intake'}
                    onClick={() => void handleGenerateVisitIntakeLink()}
                  >
                    <Link2 className="h-4 w-4" />
                    {portalBusyId === 'intake' ? 'Gerando...' : 'Gerar link único'}
                  </Button>
                ) : null}
              </div>
              {activeIntakeLink ? (
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <GuestStatusBadge link={activeIntakeLink} />
                    {hasPendingGuestDraft(activeIntakeLink) ? (
                      <Badge variant="warning">
                        {getGuestDrafts(activeIntakeLink).length} cadastro(s) pendente(s)
                      </Badge>
                    ) : null}
                    {getGuestLinkAvailability(activeIntakeLink) === 'expired' ? (
                      <Badge variant="outline">Link expirado</Badge>
                    ) : null}
                  </div>
                  <div className="flex gap-2">
                    <Input
                      readOnly
                      value={buildGuestPortalUrl(activeIntakeLink.token)}
                      className="font-mono text-xs"
                    />
                    <Button
                      size="icon"
                      variant="outline"
                      aria-label="Copiar link"
                      onClick={() => void copyPortalUrl(activeIntakeLink.token)}
                    >
                      <Copy className="h-4 w-4" />
                    </Button>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Válido até {formatDate(activeIntakeLink.expiresAt)}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {hasPendingGuestDraft(activeIntakeLink) ? (
                      <Button
                        size="sm"
                        disabled={portalBusyId === activeIntakeLink.id}
                        onClick={() => void handleApplyIntakeDrafts(activeIntakeLink)}
                      >
                        <DownloadCloud className="h-4 w-4" />
                        Aplicar cadastros do portal
                      </Button>
                    ) : null}
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={portalBusyId === activeIntakeLink.id}
                      onClick={() => void handleRefreshIntakeLink(activeIntakeLink)}
                    >
                      <RefreshCcw className="h-4 w-4" />
                      Atualizar dados
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={portalBusyId === activeIntakeLink.id}
                      onClick={() => void handleRevokeGuestLink(activeIntakeLink)}
                    >
                      <Ban className="h-4 w-4" />
                      Revogar
                    </Button>
                  </div>
                </div>
              ) : null}
            </div>
            )}

            {usesCommunityRegistration(form.watch('eventKind') ?? visit.eventKind) ? (
              <div className="space-y-3 rounded-lg border border-primary/25 bg-primary/5 p-3">
                <div>
                  <p className="text-sm font-semibold">Vagas por dia</p>
                  <p className="text-xs text-muted-foreground">A ocupação é reservada no envio da inscrição.</p>
                  {typeof form.formState.errors.communityDailyCapacity?.message === 'string' ? (
                    <p className="text-xs text-destructive">
                      {form.formState.errors.communityDailyCapacity.message}
                    </p>
                  ) : null}
                </div>
                <div className="grid gap-2 sm:grid-cols-2">
                  {datesBetween(
                    form.watch('startDate') || visit.startDate,
                    form.watch('endDate') || visit.endDate,
                  ).map((date) => (
                    <label key={date} className="flex items-center justify-between gap-2 text-sm">
                      <span>{formatDate(date)} · {visit.communityDailyOccupancy?.[date] ?? 0} inscrito(s)</span>
                      <Input
                        type="number"
                        min="1"
                        key={`${date}-${visit.communityDailyCapacity?.[date] ?? ''}`}
                        defaultValue={visit.communityDailyCapacity?.[date] ?? ''}
                        className="h-8 w-20"
                        disabled={!canEditVisitorsModule}
                        onBlur={(event) => void handleCommunityCapacityUpdate(date, event.target.value)}
                      />
                    </label>
                  ))}
                </div>
              </div>
            ) : null}

            {usesCommunityRegistration(visit.eventKind) ? (
              <div className="space-y-3 rounded-lg border px-3 py-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold">Inscrições da comunidade</p>
                    <p className="text-xs text-muted-foreground">Inscritos entram no CRM aguardando análise.</p>
                  </div>
                  <Badge variant="secondary">{communityRegistrationLinks.length} inscrição(ões)</Badge>
                </div>
                {communityRegistrationLinks.length === 0 ? (
                  <p className="text-sm text-muted-foreground">Nenhuma inscrição recebida.</p>
                ) : communityRegistrationLinks.map((link) => (
                  <div key={link.id} className="flex flex-wrap items-center justify-between gap-3 rounded-md border bg-muted/20 p-3 text-sm">
                    <div>
                      <p className="font-medium">{link.visitorName}</p>
                      <p className="text-xs text-muted-foreground">
                        {link.registrationDate ? formatDate(link.registrationDate) : 'Data não informada'}
                        {link.visitorDraft?.whatsapp ? ` · WhatsApp ${link.visitorDraft.whatsapp}` : ''}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant={link.registrationStatus === 'confirmed' ? 'success' : link.registrationStatus === 'rejected' ? 'warning' : 'muted'}>
                        {link.registrationStatus === 'pending_review'
                          ? 'Aguardando análise'
                          : link.registrationStatus === 'approved_pending_confirmation'
                            ? 'Aprovado · aguardando confirmação'
                            : link.registrationStatus === 'confirmed'
                              ? 'Presença confirmada'
                              : 'Recusado'}
                      </Badge>
                      {(isAdmin || isOrgAdmin) && link.registrationStatus === 'pending_review' ? (
                        <>
                          <Button size="sm" onClick={() => void handleCommunityReview(link, 'approve')}>Aprovar</Button>
                          <Button size="sm" variant="outline" onClick={() => void handleCommunityReview(link, 'reject')}>Recusar</Button>
                        </>
                      ) : null}
                      {(isAdmin || isOrgAdmin) && link.registrationStatus === 'approved_pending_confirmation' ? (
                        <>
                          <Button size="sm" variant="outline" onClick={() => void copyCommunityConfirmationUrl(link.token)}>Copiar link</Button>
                          <Button size="sm" onClick={() => void handleSendCommunityWhatsApp(link)}>Enviar WhatsApp</Button>
                        </>
                      ) : null}
                    </div>
                  </div>
                ))}
              </div>
            ) : null}

            {!usesCommunityRegistration(visit.eventKind) && linkedVisitors.length > 0 ? (
              <div className="rounded-lg border bg-muted/30 px-3 py-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-medium">
                    {confirmationSummary.confirmed.length} de {confirmationSummary.total}{' '}
                    confirmados
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {confirmationSummary.declined.length} recusou(aram) ·{' '}
                    {confirmationSummary.pending.length} aguardando
                  </p>
                </div>
                {confirmationSummary.confirmed.length === 0 ? (
                  <p className="mt-2 text-sm text-muted-foreground">
                    Ainda ninguém confirmou presença.
                  </p>
                ) : (
                  <ul className="mt-3 space-y-2">
                    {confirmationSummary.confirmed.map((row) => (
                      <li
                        key={row.visitor.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-md border bg-background px-3 py-2 text-sm"
                      >
                        <div className="min-w-0">
                          <p className="font-medium">{row.visitor.name}</p>
                          <p className="text-xs text-muted-foreground">
                            {row.visitor.company || row.visitor.document || '—'}
                            {row.whatsapp ? ` · WhatsApp ${row.whatsapp}` : ''}
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge variant="success">Confirmado</Badge>
                          {row.lgpdConsent ? (
                            <Badge variant="outline" title={row.lgpdConsentAt ? `Aceite em ${formatDateTime(row.lgpdConsentAt)}` : undefined}>
                              LGPD ok
                              {row.lgpdConsentAt ? ` · ${formatDateTime(row.lgpdConsentAt)}` : ''}
                            </Badge>
                          ) : null}
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ) : null}

            {!usesCommunityRegistration(visit.eventKind) ? (linkedVisitors.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                {usesConfirmationLink(visit.eventKind)
                  ? 'Vincule visitantes acima e gere o link de confirmação para cada um.'
                  : 'Ainda não há visitantes vinculados. Gere o link único de cadastro — não é necessário criar um link por pessoa.'}
              </p>
            ) : (
              <>
                <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  {usesConfirmationLink(visit.eventKind)
                    ? 'Links de confirmação'
                    : 'Links individuais (confirmação) — opcional'}
                </p>
              {linkedVisitors.map((visitor) => {
                const link = activeLinkByVisitorId.get(visitor.id)
                const availability = link ? getGuestLinkAvailability(link) : null
                const busy = portalBusyId === visitor.id || portalBusyId === link?.id
                const pendingDraft = link ? hasPendingGuestDraft(link) : false
                const draftWhatsapp = link?.visitorDraft?.whatsapp?.trim()

                return (
                  <div
                    key={visitor.id}
                    className="space-y-3 rounded-lg border px-3 py-3 text-sm"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-medium">{visitor.name}</p>
                        <p className="text-xs text-muted-foreground">
                          {visitor.company || visitor.document}
                          {draftWhatsapp || visitor.whatsapp
                            ? ` · WhatsApp ${draftWhatsapp || visitor.whatsapp}`
                            : ''}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        {link ? <GuestStatusBadge link={link} /> : null}
                        {availability === 'expired' ? (
                          <Badge variant="outline">Link expirado</Badge>
                        ) : null}
                        {pendingDraft ? (
                          <Badge variant="warning">Atualização pendente</Badge>
                        ) : null}
                        {link?.visitorDraft?.lgpdConsent || visitor.lgpdConsent ? (
                          <Badge
                            variant="outline"
                            title={
                              link?.visitorDraft?.lgpdConsentAt || visitor.lgpdConsentAt
                                ? `Aceite em ${formatDateTime(link?.visitorDraft?.lgpdConsentAt || visitor.lgpdConsentAt)}`
                                : undefined
                            }
                          >
                            LGPD ok
                            {(link?.visitorDraft?.lgpdConsentAt || visitor.lgpdConsentAt)
                              ? ` · ${formatDateTime(link?.visitorDraft?.lgpdConsentAt || visitor.lgpdConsentAt)}`
                              : ''}
                          </Badge>
                        ) : null}
                      </div>
                    </div>

                    {!link ? (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busy}
                        onClick={() => void handleGenerateGuestLink(visitor)}
                      >
                        <Link2 className="h-4 w-4" />
                        {busy ? 'Gerando...' : 'Gerar link'}
                      </Button>
                    ) : (
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
                        <div className="shrink-0 rounded-lg border border-dashed p-2">
                          <QRCodeSVG value={buildGuestPortalUrl(link.token)} size={88} />
                        </div>
                        <div className="min-w-0 flex-1 space-y-2">
                          <div className="flex gap-2">
                            <Input
                              readOnly
                              value={buildGuestPortalUrl(link.token)}
                              className="font-mono text-xs"
                            />
                            <Button
                              size="icon"
                              variant="outline"
                              aria-label="Copiar link"
                              onClick={() => void copyPortalUrl(link.token)}
                            >
                              <Copy className="h-4 w-4" />
                            </Button>
                          </div>
                          <p className="text-xs text-muted-foreground">
                            Válido até {formatDate(link.expiresAt)}
                          </p>
                          <div className="flex flex-wrap gap-2">
                            {pendingDraft ? (
                              <Button
                                size="sm"
                                disabled={busy}
                                onClick={() => void handleApplyGuestDraft(link)}
                              >
                                <DownloadCloud className="h-4 w-4" />
                                Aplicar dados do portal
                              </Button>
                            ) : null}
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={busy || draftingGuestInvite}
                              onClick={() => void openGuestInviteDraft(visitor.name, link.token)}
                            >
                              <Sparkles className="h-4 w-4" />
                              Gerar mensagem
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={busy}
                              onClick={() => void handleRefreshGuestLink(link, visitor)}
                            >
                              <RefreshCcw className="h-4 w-4" />
                              Atualizar dados
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={busy}
                              onClick={() => void handleRevokeGuestLink(link)}
                            >
                              <Ban className="h-4 w-4" />
                              Revogar
                            </Button>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                )
              })}
              </>
            )) : null}
          </CardContent>
        </Card>
      ) : null}

      {activeTab === 'atividade' ? (
      <div className="grid gap-6 lg:grid-cols-2">
      <Card>
        <CardHeader className="flex flex-row items-center justify-between space-y-0">
          <CardTitle className="text-base">Avaliações do portal</CardTitle>
          {feedbackAverage != null ? (
            <span className="inline-flex items-center gap-1.5 text-sm font-medium">
              <Star className="h-4 w-4 text-primary" />
              {feedbackAverage.toFixed(1)} / 5 · {feedbacks.length} resposta(s)
            </span>
          ) : null}
        </CardHeader>
        <CardContent>
          {feedbacks.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Nenhuma avaliação enviada pelo portal ainda.
            </p>
          ) : (
            <ul className="space-y-2">
              {feedbacks.map((feedback) => (
                <li key={feedback.id} className="rounded-lg border px-3 py-2 text-sm">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium">{feedback.rating} / 5</span>
                    <span className="text-xs text-muted-foreground">
                      {formatDate(feedback.submittedAt)}
                    </span>
                  </div>
                  {feedback.comment ? (
                    <p className="mt-1 whitespace-pre-line text-muted-foreground">
                      {feedback.comment}
                    </p>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Histórico</CardTitle>
        </CardHeader>
        <CardContent>
          {activityLogs.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nenhuma alteração registrada.</p>
          ) : (
            <ul className="space-y-2 text-sm">
              {activityLogs.map((log) => (
                <li key={log.id} className="rounded-lg border px-3 py-2">
                  <p className="font-medium">{log.summary || log.action}</p>
                  <p className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground">
                    <UserAvatar
                      name={log.actorName || 'Usuário'}
                      photoURL={peoplePhotos[log.actorId]}
                      size="xs"
                    />
                    <span>
                      {log.actorName || 'Usuário'}
                      {log.entityType ? ` · ${log.entityType}` : ''}
                    </span>
                  </p>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
      </div>
      ) : null}

      <Dialog open={emailOpen} onOpenChange={setEmailOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Enviar resumo por e-mail</DialogTitle>
            <DialogDescription>
              Edite o texto ou gere um rascunho com IA antes de enviar.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-2">
              <Label>Destinatário</Label>
              <Input
                type="email"
                placeholder="email@empresa.com"
                value={emailTo}
                onChange={(e) => setEmailTo(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label>Assunto</Label>
              <Input
                value={emailSubject}
                onChange={(e) => setEmailSubject(e.target.value)}
                disabled={draftingEmail}
              />
            </div>
            <div className="space-y-2">
              <Label>Mensagem</Label>
              <Textarea
                rows={10}
                value={emailBody}
                onChange={(e) => setEmailBody(e.target.value)}
                disabled={draftingEmail}
                className="font-mono text-xs"
              />
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={draftingEmail}
                onClick={() => void generateEmailDraft('visit_summary')}
              >
                <Sparkles className="h-4 w-4" />
                {draftingEmail ? 'Gerando…' : 'Gerar com IA'}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={draftingEmail}
                onClick={() => void generateEmailDraft('internal_briefing')}
              >
                Briefing interno
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                disabled={draftingEmail}
                onClick={applySimpleEmailSummary}
              >
                Usar resumo simples
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              O resumo será enviado automaticamente pelo serviço de e-mail da plataforma.
            </p>
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button variant="outline" onClick={() => setEmailOpen(false)}>
                Cancelar
              </Button>
              <Button
                onClick={() => void handleSendEmail()}
                disabled={sendingEmail || draftingEmail || !emailBody.trim()}
              >
                {sendingEmail ? 'Enviando…' : 'Enviar e-mail'}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={guestInviteOpen} onOpenChange={setGuestInviteOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Mensagem para o portal</DialogTitle>
            <DialogDescription>
              {guestInviteLabel
                ? `Rascunho para ${guestInviteLabel}. Copie e envie por e-mail ou WhatsApp.`
                : 'Copie e envie por e-mail ou WhatsApp.'}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <Textarea
              rows={10}
              value={guestInviteBody}
              onChange={(e) => setGuestInviteBody(e.target.value)}
              disabled={draftingGuestInvite}
              placeholder={
                draftingGuestInvite
                  ? `Gerando mensagem${'.'.repeat(guestInviteLoadingDots)}`
                  : ''
              }
            />
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button variant="outline" onClick={() => setGuestInviteOpen(false)}>
                Fechar
              </Button>
              <Button
                type="button"
                disabled={!guestInviteBody.trim() || draftingGuestInvite}
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(guestInviteBody)
                    toast.success('Mensagem copiada')
                  } catch {
                    toast.error('Não foi possível copiar')
                  }
                }}
              >
                <Copy className="h-4 w-4" />
                Copiar mensagem
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={playbookOpen} onOpenChange={setPlaybookOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Aplicar playbook</DialogTitle>
            <DialogDescription>
              Os itens serão adicionados a esta visita. Nada existente será substituído.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            {playbooks.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                Nenhum playbook cadastrado. Crie um em Configurações.
              </p>
            ) : (
              <div className="space-y-2">
                <Label>Playbook</Label>
                <Select value={selectedPlaybookId} onValueChange={setSelectedPlaybookId}>
                  <SelectTrigger>
                    <SelectValue placeholder="Selecione" />
                  </SelectTrigger>
                  <SelectContent>
                    {playbooks.map((playbook) => (
                      <SelectItem key={playbook.id} value={playbook.id}>
                        {playbook.name}
                        {playbook.visitType
                          ? ` · ${playbookVisitTypeLabel(playbook.visitType)}`
                          : ''}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
            {taskCount > 0 ? (
              <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-900/40 dark:bg-amber-950/40 dark:text-amber-100">
                Esta visita já tem {taskCount} tarefa(s). O playbook vai adicionar itens, não
                substituir os atuais.
              </p>
            ) : null}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setPlaybookOpen(false)}>
                Cancelar
              </Button>
              <Button
                type="button"
                disabled={applyingPlaybook || !selectedPlaybookId}
                onClick={() => void handleApplyPlaybook()}
              >
                {applyingPlaybook ? 'Aplicando...' : 'Aplicar'}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <ConfirmDeleteDialog
        open={deleteVisitDialog.open}
        onOpenChange={deleteVisitDialog.handleOpenChange}
        itemName={deleteVisitDialog.target?.name}
        loading={deleteVisitDialog.loading}
        onConfirm={handleDeleteVisitConfirm}
      />

      <ConfirmDeleteDialog
        open={deleteDocDialog.open}
        onOpenChange={deleteDocDialog.handleOpenChange}
        itemName={deleteDocDialog.target?.name}
        loading={deleteDocDialog.loading}
        onConfirm={handleDeleteDocConfirm}
      />

      <Dialog open={duplicatePvOpen} onOpenChange={setDuplicatePvOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Duplicar visita</DialogTitle>
            <DialogDescription>
              A PV atual é <span className="font-mono">{visit?.pvNumber || '—'}</span>. A cópia
              deve usar um número de PV novo ou manter o mesmo número (visitas em vários estados
              podem compartilhar a PV)?
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-2">
            <Button
              type="button"
              disabled={cloning}
              onClick={() => void handleDuplicateWithPv(duplicatePvSuggested, true)}
            >
              Número novo ({duplicatePvSuggested})
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={cloning || !visit?.pvNumber}
              onClick={() => void handleDuplicateWithPv(visit?.pvNumber, false)}
            >
              Manter o mesmo número ({visit?.pvNumber || '—'})
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}
