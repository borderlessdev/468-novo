import type { NotificationType } from '@/types'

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

export const DEFAULT_NOTIFICATION_PREFERENCES: NotificationPreferences = {
  taskDueSoon: true,
  financeNfDue: true,
  financeApproval: true,
  visitStatusChanged: true,
  visitCreated: true,
  taskCreated: true,
  taskStatusChanged: true,
  documentUploaded: true,
  teamUpdated: true,
  activitySoon: true,
  activityAssigned: true,
  taskAssigned: true,
  taskOverdue: true,
  visitSoon: true,
  documentPending: true,
  financeNfOverdue: true,
  financePayableReady: true,
  financePaid: true,
  guestConfirmed: true,
  guestRegistration: true,
}

export type NotificationPreferenceGroup =
  | 'Tarefas'
  | 'Programação'
  | 'Experiências'
  | 'Financeiro'
  | 'Portal'

export const NOTIFICATION_PREFERENCE_GROUPS: NotificationPreferenceGroup[] = [
  'Tarefas',
  'Programação',
  'Experiências',
  'Financeiro',
  'Portal',
]

/** Só tipos que o sistema realmente emite; os demais seguem no perfil por compatibilidade. */
export const NOTIFICATION_PREFERENCE_ITEMS: {
  key: keyof NotificationPreferences
  group: NotificationPreferenceGroup
  label: string
  description: string
}[] = [
  {
    key: 'taskDueSoon',
    group: 'Tarefas',
    label: 'Prazos de tarefas',
    description: 'Tarefa sua perto do vencimento',
  },
  {
    key: 'taskOverdue',
    group: 'Tarefas',
    label: 'Tarefas atrasadas',
    description: 'Tarefa sua passou do prazo sem conclusão',
  },
  {
    key: 'taskCreated',
    group: 'Tarefas',
    label: 'Novas tarefas',
    description: 'Tarefa adicionada a uma experiência',
  },
  {
    key: 'taskStatusChanged',
    group: 'Tarefas',
    label: 'Status de tarefas',
    description: 'Tarefa mudou de status',
  },
  {
    key: 'taskAssigned',
    group: 'Tarefas',
    label: 'Responsável em tarefa',
    description: 'Tarefa atribuída a você',
  },
  {
    key: 'activitySoon',
    group: 'Programação',
    label: 'Programação próxima',
    description: 'Atividades nas próximas 24 horas',
  },
  {
    key: 'activityAssigned',
    group: 'Programação',
    label: 'Responsável na programação',
    description: 'Você foi definido como responsável de uma atividade',
  },
  {
    key: 'visitCreated',
    group: 'Experiências',
    label: 'Novas experiências',
    description: 'Experiência criada na sua equipe',
  },
  {
    key: 'visitSoon',
    group: 'Experiências',
    label: 'Experiências próximas',
    description: 'Experiências que começam em até 2 dias',
  },
  {
    key: 'documentPending',
    group: 'Experiências',
    label: 'Documentos pendentes',
    description: 'Placeholders sem arquivo ou experiências ativas sem documentos',
  },
  {
    key: 'financeNfDue',
    group: 'Financeiro',
    label: 'Vencimento de NF',
    description: 'Nota fiscal com vencimento próximo',
  },
  {
    key: 'financeNfOverdue',
    group: 'Financeiro',
    label: 'NF atrasada',
    description: 'Nota fiscal vencida e ainda não recebida',
  },
  {
    key: 'financeApproval',
    group: 'Financeiro',
    label: 'Orçamento e aprovações',
    description: 'Itens aprovados, recusados ou revisados no orçamento',
  },
  {
    key: 'financePayableReady',
    group: 'Financeiro',
    label: 'Conta pronta para pagar',
    description: 'NF e documentação completas em Contas a pagar',
  },
  {
    key: 'financePaid',
    group: 'Financeiro',
    label: 'Pagamento realizado',
    description: 'Conta de um orçamento seu foi marcada como paga',
  },
  {
    key: 'guestConfirmed',
    group: 'Portal',
    label: 'Confirmação de presença',
    description: 'Visitante confirmou ou recusou pelo portal ou WhatsApp',
  },
  {
    key: 'guestRegistration',
    group: 'Portal',
    label: 'Cadastro pelo portal',
    description: 'Visitante enviou dados pelo link de cadastro',
  },
]

const TYPE_TO_PREFERENCE: Record<NotificationType, keyof NotificationPreferences> = {
  task_due_soon: 'taskDueSoon',
  task_overdue: 'taskOverdue',
  finance_nf_due: 'financeNfDue',
  finance_nf_overdue: 'financeNfOverdue',
  finance_approval: 'financeApproval',
  finance_payable_ready: 'financePayableReady',
  finance_paid: 'financePaid',
  visit_status_changed: 'visitStatusChanged',
  visit_created: 'visitCreated',
  visit_soon: 'visitSoon',
  task_created: 'taskCreated',
  task_status_changed: 'taskStatusChanged',
  document_uploaded: 'documentUploaded',
  document_pending: 'documentPending',
  team_updated: 'teamUpdated',
  activity_soon: 'activitySoon',
  activity_assigned: 'activityAssigned',
  task_assigned: 'taskAssigned',
  guest_confirmed: 'guestConfirmed',
  guest_registration: 'guestRegistration',
}

export function mergeNotificationPreferences(
  partial?: Partial<NotificationPreferences> | null,
): NotificationPreferences {
  return { ...DEFAULT_NOTIFICATION_PREFERENCES, ...partial }
}

export function isNotificationTypeEnabled(
  type: NotificationType,
  preferences: NotificationPreferences,
): boolean {
  const key = TYPE_TO_PREFERENCE[type]
  return preferences[key] ?? true
}
