import { formatDistanceToNow } from 'date-fns'
import { ptBR } from 'date-fns/locale'
import {
  Bell,
  CalendarDays,
  CheckSquare,
  DollarSign,
  FileText,
  Users,
} from 'lucide-react'
import type { Notification, NotificationType } from '@/types'

export function formatNotificationTime(notification: Notification): string {
  if (!notification.createdAt) return ''
  const date =
    typeof notification.createdAt === 'object' &&
    notification.createdAt !== null &&
    'toDate' in notification.createdAt &&
    typeof notification.createdAt.toDate === 'function'
      ? notification.createdAt.toDate()
      : new Date(String(notification.createdAt))

  if (Number.isNaN(date.getTime())) return ''

  return formatDistanceToNow(date, { addSuffix: true, locale: ptBR })
}

export function NotificationTypeIcon({
  type,
  className = 'h-4 w-4 shrink-0',
}: {
  type: NotificationType
  className?: string
}) {
  switch (type) {
    case 'visit_created':
    case 'visit_status_changed':
    case 'visit_soon':
      return <CalendarDays className={className} />
    case 'task_created':
    case 'task_status_changed':
    case 'task_due_soon':
    case 'task_overdue':
    case 'task_assigned':
      return <CheckSquare className={className} />
    case 'activity_soon':
    case 'activity_assigned':
      return <CalendarDays className={className} />
    case 'document_uploaded':
    case 'document_pending':
      return <FileText className={className} />
    case 'finance_nf_due':
    case 'finance_nf_overdue':
    case 'finance_approval':
    case 'finance_payable_ready':
    case 'finance_paid':
      return <DollarSign className={className} />
    case 'team_updated':
    case 'guest_confirmed':
    case 'guest_registration':
      return <Users className={className} />
    default:
      return <Bell className={className} />
  }
}

export function notificationIconBgClass(type: NotificationType): string {
  switch (type) {
    case 'visit_created':
    case 'visit_status_changed':
    case 'visit_soon':
      return 'bg-blue-500/10 text-blue-600 dark:text-blue-400'
    case 'task_created':
    case 'task_status_changed':
    case 'task_due_soon':
    case 'task_overdue':
    case 'task_assigned':
      return 'bg-amber-500/10 text-amber-600 dark:text-amber-400'
    case 'activity_soon':
    case 'activity_assigned':
      return 'bg-sky-500/10 text-sky-600 dark:text-sky-400'
    case 'document_uploaded':
    case 'document_pending':
      return 'bg-violet-500/10 text-violet-600 dark:text-violet-400'
    case 'finance_nf_due':
    case 'finance_nf_overdue':
    case 'finance_approval':
    case 'finance_payable_ready':
    case 'finance_paid':
      return 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
    case 'team_updated':
    case 'guest_confirmed':
    case 'guest_registration':
      return 'bg-orange-500/10 text-orange-600 dark:text-orange-400'
    default:
      return 'bg-muted text-muted-foreground'
  }
}
