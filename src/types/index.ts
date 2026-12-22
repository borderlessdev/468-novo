export type TrashEntityType =
  | 'visit'
  | 'visitor'
  | 'activity'
  | 'task'
  | 'financeItem'
  | 'document'

export interface SoftDeletable {
  isDeleted?: boolean
  deletedAt?: unknown
  deletedBy?: string
  expiresAt?: unknown
}

export interface TrashItem {
  id: string
  entityType: TrashEntityType
  title: string
  ownerId: string
  deletedAt?: unknown
  expiresAt?: unknown
  visitId?: string
}

export type UserRole = 'user' | 'team' | 'client' | 'admin'

export type OrganizationStatus = 'active' | 'suspended'

/** Variante de UI/dashboard por pasta de cliente. */
export type DashboardVariant = 'default' | 'vale'

export type OrgRole = 'org_admin' | 'user' | 'team' | 'client'

/** Cargos do organograma Promover (metadado; não altera permissões). */
export type EmployeeCargo =
  | 'ceo'
  | 'gestao_eventos'
  | 'gestao_midias'
  | 'criativos'
  | 'gestao_pessoas'
  | 'coordenadora_visitas'
  | 'co_coordenadora_visitas'
  | 'adm'
  | 'nact'
  | 'finan'
  | 'analista'
  | 'analista_pleno'
  | 'analista_senior'
  | 'analista_master'

/** Região dos analistas no organograma. */
export type CargoRegion = 'ma_pa' | 'mg' | 'rs'

export interface Organization extends SoftDeletable {
  id: string
  name: string
  maxUsers: number
  status: OrganizationStatus
  createdBy: string
  /** Whitelabel: logo da pasta. Definida por Master/Admin; funcionários herdam via activeOrg. */
  logoUrl?: string
  logoStoragePath?: string
  /**
   * Dashboard/UI específica do cliente.
   * `vale` = layout/branding do Programa de Visitas Vale.
   */
  dashboardVariant?: DashboardVariant
  /** Módulos contratados. Ausente = Visitas e Eventos liberados. */
  enabledModules?: OrganizationModules
  createdAt?: unknown
  updatedAt?: unknown
}

export interface OrganizationModules {
  visits: boolean
  events: boolean
}

export interface OrganizationMember {
  id: string
  orgId: string
  uid: string
  email: string
  name: string
  orgRole: OrgRole
  /** Cargo do organograma (funcionários). */
  cargo?: EmployeeCargo
  /** Região quando cargo === analista. */
  cargoRegion?: CargoRegion
  /** Legado: setor livre no convite antigo. Preferir `cargo`. */
  department?: string
  invitedBy?: string
  joinedAt?: unknown
}

export interface ModulePermissions {
  visitors: boolean
  planning: boolean
  finance: boolean
  reports: boolean
  /** Gestão de Receitas — exclusivo do Gestor de Recursos (liberado pelo admin). */
  revenue: boolean
}

export interface NotificationPreferences {
  taskDueSoon: boolean
  financeNfDue: boolean
  financeApproval: boolean
  visitStatusChanged: boolean
  visitCreated: boolean
  taskCreated: boolean
  taskStatusChanged: boolean
  documentUploaded: boolean
  teamUpdated: boolean
  activitySoon: boolean
  activityAssigned: boolean
  taskAssigned: boolean
  taskOverdue: boolean
  visitSoon: boolean
  documentPending: boolean
  financeNfOverdue: boolean
  financePayableReady: boolean
  financePaid: boolean
  guestConfirmed: boolean
  guestRegistration: boolean
}

export type VisitStatus =
  | 'planejamento'
  | 'em_andamento'
  | 'concluida'
  | 'cancelada'

export type TaskStatus = 'backlog' | 'in_progress' | 'completed'

export type PlaybookPhase = 'preparacao' | 'durante' | 'encerramento'
export type PlaybookItemKind = 'task' | 'activity' | 'document'

export type DocumentCategory =
  | 'contrato'
  | 'boarding'
  | 'briefing'
  | 'comprovante'
  | 'programacao'
  | 'outro'

export interface UserProfile extends SoftDeletable {
  uid: string
  name: string
  email: string
  photoURL?: string
  /** Caminho no Storage para limpar a foto anterior no upload. */
  photoStoragePath?: string
  role: UserRole
  /** Empresa à qual o usuário pertence (usuários comuns). */
  orgId?: string
  /** Celular E.164 para matching de aceite via WhatsApp. */
  phoneE164?: string
  notificationPreferences?: Partial<NotificationPreferences>
  /** Preferências do canal e-mail; independentes da central de notificações. */
  emailNotificationPreferences?: Partial<NotificationPreferences>
  modulePermissions?: Partial<ModulePermissions>
  createdAt?: unknown
  updatedAt?: unknown
}

export type VisitEventKind =
  | 'visita_vip'
  | 'comunidade_prioritaria'
  | 'visita_comunidade'
  | 'evento'

export type VisitVipSubtype =
  | 'institucional'
  | 'comercial'
  | 'investidores'
  | 'governamental'
  | 'imprensa'
  | 'influenciadores'

export type VisitEventScope = 'interno' | 'externo'

/** Módulos que o criador pode liberar para outros organizadores da visita. */
export type VisitEditableModule = 'planning' | 'agenda' | 'visitors' | 'finance'

export type VisitModuleEditorFlags = Record<VisitEditableModule, boolean>

export interface Visit extends SoftDeletable {
  id: string
  title: string
  company?: string
  state?: string
  city?: string
  startDate: string
  endDate: string
  status: VisitStatus
  /** Classificação operacional (tipo de experiência). Visitas antigas podem não ter. */
  eventKind?: VisitEventKind
  /** Obrigatório quando eventKind === 'visita_vip'. */
  vipSubtype?: VisitVipSubtype
  /** Obrigatório quando eventKind === 'evento'. */
  eventScope?: VisitEventScope
  /** VP / área solicitante (dashboard Vale — Visitas por VP). */
  vp?: string
  /** Público da visita VIP (lista pré-definida Vale). */
  vipAudience?: string
  /** País do visitante (cadastro Vale). */
  visitorCountry?: string
  /** Haverá plantio nesta visita. */
  hasPlanting?: boolean
  /** Quem vai plantar (nome aberto). */
  planterName?: string
  /** Informações essenciais pós visita. */
  postVisitInfo?: string
  /** Ponto focal solicitante da visita. */
  requesterContact?: string
  /** Responsável pela aprovação da visita. */
  approverName?: string
  objective?: string
  language?: string
  pvNumber?: string
  /** Instruções de chegada exibidas no portal do visitante. */
  arrivalInstructions?: string
  progress: number
  teamMemberIds: string[]
  clientUserIds: string[]
  /**
   * Quem o criador liberou para editar módulos desta visita (uid → flags).
   * O dono, admin da empresa e master não precisam constar aqui.
   */
  moduleEditors?: Record<string, Partial<VisitModuleEditorFlags>>
  isTemplate?: boolean
  /** Libera lançamentos de venda de ingressos na Gestão de Receitas. */
  hasTicketSales?: boolean
  /** Limite e ocupação por dia, usados somente em visitas de Comunidade. */
  communityDailyCapacity?: Record<string, number>
  communityDailyOccupancy?: Record<string, number>
  ownerId: string
  orgId: string
  createdAt?: unknown
  updatedAt?: unknown
}

export type FinanceApprovalStatus = 'pending' | 'approved' | 'rejected'

/** Serviço de Terceiro: com orçamentos. Despesa Tributável: sem orçamento (recibo/NF direto). */
export type FinanceServiceType = 'terceiro' | 'despesa_tributavel'

/** Categoria detalhada para relatórios de custos × receita. */
export type FinanceCostCategory =
  | 'recursos_humanos'
  | 'servicos_terceiros'
  | 'logistica'
  | 'criacao_producao'
  | 'a_e_b'
  | 'comunicacao'
  | 'custos_extras'
  | 'despesas_tributaveis'

/** Origem do recurso na Gestão de Receitas. */
export type RevenueSourceType =
  | 'ingressos'
  | 'apoio_areas'
  | 'recursos_proprios'
  | 'patrocinio'

/** Natureza contábil/orçamentária do recurso. */
export type RevenueNatureType =
  | 'centro_custos'
  | 'conta_contabil'
  | 'rubrica'
  | 'dotacao_orcamentaria'

export interface RevenueTicketSaleDay {
  date: string
  amount: number
  quantity?: number
  notes?: string
}

export interface RevenueItem {
  id: string
  visitId: string
  sourceType: RevenueSourceType
  natureType: RevenueNatureType
  /** Centro de custo, conta, rubrica ou dotação (texto livre). */
  natureLabel: string
  entryDate: string
  amount: number
  notes?: string
  /** Resumo diário quando sourceType === 'ingressos'. */
  ticketSales?: RevenueTicketSaleDay[]
  ownerId: string
  orgId: string
  createdAt?: unknown
  updatedAt?: unknown
}

export type GuestConfirmationStatus = 'pending' | 'confirmed' | 'declined'

/** Etapas exclusivas da inscrição de Comunidade. */
export type CommunityRegistrationStatus =
  | 'pending_review'
  | 'approved_pending_confirmation'
  | 'confirmed'
  | 'rejected'

export type GuestLinkPurpose = 'portal' | 'community_intake' | 'community_registration'

export type CalendarProvider = 'google' | 'outlook'

export interface CalendarConnectionStatus {
  provider: CalendarProvider
  connected: boolean
  email?: string
  connectedAt?: string
  needsReauth?: boolean
}

export interface VisitorGift {
  name: string
  quantity?: number
  notes?: string
  /** Visita/evento em que o brinde foi entregue. */
  visitId?: string
  visitTitle?: string
  /** Data da entrega (YYYY-MM-DD). */
  givenAt?: string
}

/** Perfil do formulário CRM/portal (VIP vs Comunidade). */
export type VisitorFormVariant = 'vip' | 'comunidade' | 'geral'

export type VisitorSex =
  | 'feminino'
  | 'masculino'
  | 'outro'
  | 'prefiro_nao_informar'

/** Dados de voo (chegada ou partida). */
export interface VisitorFlightInfo {
  origin?: string
  date?: string
  airline?: string
  flightNumber?: string
  time?: string
}

export interface Visitor extends SoftDeletable {
  id: string
  name: string
  /** RG ou CPF (cadastros antigos podem ter o passaporte aqui). Pode ficar vazio se houver passaporte. */
  document: string
  /** CPF quando informado à parte do documento principal. */
  cpf?: string
  /** Passaporte (estrangeiros). Pode ficar vazio se houver RG/CPF. */
  passport?: string
  company?: string
  role?: string
  /** Centro de custos do visitante (uso interno do CRM). */
  costCenter?: string
  country?: string
  nationality?: string
  sex?: VisitorSex
  /** YYYY-MM-DD */
  birthDate?: string
  phone?: string
  email?: string
  emergencyPhone?: string
  language?: string
  whatsapp?: string
  /** Bairro — formulário Comunidade. */
  neighborhood?: string
  weightKg?: number
  /** Número da bota / calçado. */
  shoeSize?: number
  shirtSize?: string
  dietaryHasRestriction?: boolean
  dietaryRestriction?: string
  mobilityReduced?: boolean
  mobilityNotes?: string
  comorbidity?: boolean
  comorbidityNotes?: string
  specialAttention?: boolean
  specialAttentionNotes?: string
  fliesByAir?: boolean
  hasFlightData?: boolean
  arrivalFlight?: VisitorFlightInfo
  departureFlight?: VisitorFlightInfo
  hotelName?: string
  notes?: string
  gifts?: VisitorGift[]
  /** Aceite LGPD do titular (portal ou CRM). */
  lgpdConsent?: boolean
  /** ISO timestamp do aceite. */
  lgpdConsentAt?: string
  ownerId: string
  orgId: string
  createdAt?: unknown
  updatedAt?: unknown
}

export type VisitVisitorRsvpStatus = 'pending' | 'confirmed' | 'declined'

export type VisitVisitorWhatsAppStatus =
  | 'sent'
  | 'skipped_no_phone'
  | 'skipped_no_provider'
  | 'error'

export interface VisitVisitor {
  id: string
  visitId: string
  visitorId: string
  ownerId: string
  registrationStatus?: CommunityRegistrationStatus
  registrationDate?: string
  registrationLinkId?: string
  rsvpStatus?: VisitVisitorRsvpStatus
  rsvpRespondedAt?: string
  rsvpVia?: 'whatsapp' | 'portal'
  whatsappSendStatus?: VisitVisitorWhatsAppStatus
  whatsappSentAt?: string
  whatsappMessageId?: string
  whatsappError?: string
  whatsappPhoneE164?: string
  createdAt?: unknown
}

export interface Activity extends SoftDeletable {
  id: string
  visitId: string
  title: string
  description?: string
  location?: string
  date: string
  startTime: string
  endTime: string
  responsibleNames: string[]
  visitorNames: string[]
  phase?: PlaybookPhase
  /** ID do evento no Google Calendar (sync via Cloud Functions). */
  googleEventId?: string
  ownerId: string
  createdAt?: unknown
  updatedAt?: unknown
}

export interface TaskChecklistItem {
  id: string
  text: string
  done: boolean
}

export interface Task extends SoftDeletable {
  id: string
  visitId: string
  title: string
  description?: string
  checklist?: TaskChecklistItem[]
  archived?: boolean
  status: TaskStatus
  order: number
  dueDate?: string
  assigneeName?: string
  assigneeId?: string
  phase?: PlaybookPhase
  ownerId: string
  createdAt?: unknown
  updatedAt?: unknown
}

export interface FinanceItem extends SoftDeletable {
  id: string
  visitId: string
  /** Linhas antigas sem o campo são tratadas como `terceiro`. */
  serviceType?: FinanceServiceType
  /** Categoria para relatório de custos na Gestão de Receitas. */
  costCategory?: FinanceCostCategory
  serviceName: string
  budget1?: number
  budget2?: number
  budget3?: number
  serviceValue?: number
  /** Valor pago / realizado (opcional). */
  actualValue?: number
  /** Estimativa aprovada pelo cliente. Não entra nas cotações de fornecedor. */
  clientBudgetAmount?: number
  /** Item de orçamento que originou este lançamento. */
  budgetItemId?: string
  winningCompany?: string
  nfReceived: boolean
  /** Pagamento da NF quitado (após recebimento do documento). */
  nfPaid?: boolean
  /** Registro do pagamento feito em Contas a pagar. */
  paidAt?: string
  paidBy?: string
  nfDueDate?: string
  approvalStatus: FinanceApprovalStatus
  approvedBy?: string
  approvedByName?: string
  approvedAt?: string
  rejectionReason?: string
  attachmentPath?: string
  attachmentName?: string
  budgetAttachments?: FinanceAttachment[]
  invoiceAttachment?: FinanceAttachment
  ownerId: string
  createdAt?: unknown
  updatedAt?: unknown
}

export interface FinanceAttachment {
  id: string
  name: string
  storagePath: string
  contentType: string
  size: number
  uploadedAt: string
}

export interface PlaybookItem {
  id: string
  kind: PlaybookItemKind
  phase: PlaybookPhase
  title: string
  description?: string
  offsetDays: number
  durationMinutes?: number
  startTime?: string
  location?: string
  documentCategory?: DocumentCategory
  assigneeName?: string
  assigneeId?: string
  order: number
}

export interface Playbook {
  id: string
  name: string
  description?: string
  visitType: string
  items: PlaybookItem[]
  ownerId: string
  orgId: string
  createdAt?: unknown
  updatedAt?: unknown
}

export interface VisitDocument extends SoftDeletable {
  id: string
  visitId: string
  name: string
  category: DocumentCategory
  storagePath: string
  contentType: string
  size: number
  ownerId: string
  createdAt?: unknown
}

export interface DocumentPlaceholder {
  id: string
  visitId: string
  title: string
  category: DocumentCategory
  phase?: PlaybookPhase
  ownerId: string
  createdAt?: unknown
}

export type NotificationType =
  | 'visit_created'
  | 'visit_status_changed'
  | 'task_created'
  | 'task_status_changed'
  | 'task_due_soon'
  | 'task_overdue'
  | 'task_assigned'
  | 'document_uploaded'
  | 'document_pending'
  | 'finance_nf_due'
  | 'finance_nf_overdue'
  | 'finance_approval'
  | 'finance_payable_ready'
  | 'finance_paid'
  | 'team_updated'
  | 'activity_soon'
  | 'activity_assigned'
  | 'visit_soon'
  | 'guest_confirmed'
  | 'guest_registration'

export interface Notification {
  id: string
  recipientId: string
  type: NotificationType
  title: string
  body: string
  visitId?: string
  entityId?: string
  href?: string
  read: boolean
  actorId?: string
  actorName?: string
  dedupeKey?: string
  createdAt?: unknown
}

export type BudgetStatus = 'draft' | 'published'

export type BudgetDecision = 'pending' | 'approved' | 'rejected' | 'changes_requested'

export type BudgetIntegrationStatus = 'none' | 'pending' | 'created' | 'failed'

export type BudgetEmailConfirmationStatus = 'pending' | 'confirmed'

export interface Budget {
  id: string
  orgId: string
  visitId: string
  clientUserId: string
  status: BudgetStatus
  createdBy: string
  publishedAt?: string
  publishedBy?: string
  createdAt?: unknown
  updatedAt?: unknown
}

export interface BudgetItem {
  id: string
  budgetId: string
  orgId: string
  visitId: string
  clientUserId: string
  description: string
  quantity: number
  unitAmount: number
  /** Congelado na publicação. */
  lineAmount: number
  budgetStatus: BudgetStatus
  decision: BudgetDecision
  decidedBy?: string
  decidedAt?: string
  /** 2ª confirmação do cliente via link enviado por e-mail. */
  emailConfirmationStatus?: BudgetEmailConfirmationStatus
  emailConfirmedAt?: string
  /** Pedido do cliente ao solicitar mudanças nesta linha. */
  changeRequestNote?: string
  financeItemId?: string
  integrationStatus: BudgetIntegrationStatus
  createdAt?: unknown
  updatedAt?: unknown
}

export type ActivityLogEntityType =
  | 'visit'
  | 'task'
  | 'financeItem'
  | 'activity'
  | 'visitor'
  | 'document'

export interface ActivityLog {
  id: string
  entityType: ActivityLogEntityType
  entityId: string
  visitId?: string
  action: string
  changes?: Record<string, { from?: unknown; to?: unknown }>
  summary?: string
  actorId: string
  actorName?: string
  createdAt?: unknown
}

export type InviteRole = 'team' | 'client' | 'user' | 'org_admin'
export type InviteStatus = 'pending' | 'accepted' | 'declined' | 'expired' | 'cancelled'
export type InviteWhatsAppSendStatus =
  | 'pending'
  | 'sent'
  | 'error'
  | 'skipped_no_provider'
  | 'skipped_no_phone'
export type InviteAcceptedVia = 'web' | 'whatsapp'
export type InviteDeclinedVia = 'whatsapp' | 'web'

export interface Invite {
  id: string
  email: string
  role: InviteRole
  token: string
  status: InviteStatus
  createdBy: string
  orgId: string
  /** Cargo do organograma no convite de funcionário. */
  cargo?: EmployeeCargo
  cargoRegion?: CargoRegion
  /** Legado: setor livre. Preferir `cargo`. */
  department?: string
  visitId?: string
  /** Celular informado no convite (exibição). */
  phone?: string
  /** Celular normalizado E.164 (+55...). */
  phoneE164?: string
  whatsappSendStatus?: InviteWhatsAppSendStatus
  whatsappMessageId?: string
  whatsappSentAt?: string
  whatsappError?: string
  expiresAt: string
  createdAt?: unknown
  acceptedAt?: unknown
  acceptedBy?: string
  acceptedVia?: InviteAcceptedVia
  declinedAt?: unknown
  declinedVia?: InviteDeclinedVia
}

export type EmailLogKind =
  | 'visit_summary'
  | 'invite'
  | 'visitor_registration_confirm'
  | 'visitor_registration_owner'
  | 'notification'
  | 'community_registration'
  | 'budget_decision'
export type EmailLogStatus = 'queued' | 'mailto' | 'sent' | 'failed'

export interface EmailLog {
  id: string
  to: string[]
  subject: string
  visitId?: string
  kind: EmailLogKind
  status: EmailLogStatus
  createdBy: string
  createdAt?: unknown
}

/** Agenda denormalizada no link do portal (sem abrir activities ao público). */
export interface GuestAgendaItem {
  date: string
  startTime: string
  endTime: string
  title: string
  location?: string
}

/** Rascunho editável pelo visitante no portal; operador aplica no CRM. */
export interface GuestVisitorDraft {
  name?: string
  document?: string
  cpf?: string
  passport?: string
  company?: string
  role?: string
  costCenter?: string
  country?: string
  nationality?: string
  sex?: VisitorSex
  birthDate?: string
  phone?: string
  email?: string
  emergencyPhone?: string
  neighborhood?: string
  weightKg?: number
  shoeSize?: number
  shirtSize?: string
  dietaryHasRestriction?: boolean
  dietaryRestriction?: string
  mobilityReduced?: boolean
  mobilityNotes?: string
  comorbidity?: boolean
  comorbidityNotes?: string
  specialAttention?: boolean
  specialAttentionNotes?: string
  fliesByAir?: boolean
  hasFlightData?: boolean
  arrivalFlight?: VisitorFlightInfo
  departureFlight?: VisitorFlightInfo
  hotelName?: string
  language?: string
  whatsapp?: string
  notes?: string
  /** Consentimento LGPD para uso dos dados neste evento. */
  lgpdConsent?: boolean
  lgpdConsentAt?: string
  updatedAt?: string
}

export interface VisitGuestLink {
  id: string
  token: string
  visitId: string
  /**
   * Presente nos links por visitante. Vazio/ausente = link de pré-cadastro da visita
   * (intake), que pode cadastrar N visitantes.
   */
  visitorId?: string
  ownerId: string
  createdBy: string
  expiresAt: string
  revoked?: boolean
  /** Snapshot denormalizado para a rota pública. */
  visitTitle: string
  startDate: string
  endDate: string
  visitorName: string
  company?: string
  city?: string
  arrivalInstructions?: string
  agenda?: GuestAgendaItem[]
  /** Tipo da visita no momento da geração do link (portal escolhe o form). */
  eventKind?: VisitEventKind
  /** Variante de formulário denormalizada (vip | comunidade | geral). */
  formVariant?: VisitorFormVariant
  /** Marca da empresa organizadora (white-label no portal). */
  orgName?: string
  orgLogoUrl?: string
  confirmationStatus: GuestConfirmationStatus
  purpose?: GuestLinkPurpose
  registrationStatus?: CommunityRegistrationStatus
  registrationDate?: string
  sourceLinkId?: string
  confirmationSentAt?: string
  confirmationSendStatus?: 'sent' | 'not_configured' | 'error'
  /** Rascunho único (links antigos / primeiro visitante). */
  visitorDraft?: GuestVisitorDraft
  /** Vários rascunhos no link de cadastro da visita (Dia 2). */
  visitorDrafts?: GuestVisitorDraft[]
  lastAppliedAt?: string
  createdAt?: unknown
  updatedAt?: unknown
}

export interface VisitFeedback {
  id: string
  visitId: string
  guestLinkId: string
  visitorId?: string
  rating: number
  comment?: string
  token: string
  submittedAt: string
}
