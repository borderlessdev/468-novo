import { getFirestore } from 'firebase-admin/firestore'

export type NotificationChannel = 'bell' | 'email'

export const NOTIFICATION_PREFERENCE_BY_TYPE: Record<string, string> = {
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

export const NOTIFICATION_TYPES = new Set(Object.keys(NOTIFICATION_PREFERENCE_BY_TYPE))

function channelField(channel: NotificationChannel): string {
  return channel === 'email' ? 'emailNotificationPreferences' : 'notificationPreferences'
}

/** Ausência de preferência = ativo (default true). */
export function profileAllowsNotification(
  profile: FirebaseFirestore.DocumentData | undefined,
  channel: NotificationChannel,
  type: string,
): boolean {
  const prefs = profile?.[channelField(channel)] as Record<string, unknown> | undefined
  const key = NOTIFICATION_PREFERENCE_BY_TYPE[type] ?? type
  return prefs?.[key] !== false
}

export async function isChannelEnabled(
  uid: string,
  channel: NotificationChannel,
  type: string,
): Promise<boolean> {
  if (!uid) return false
  const snap = await getFirestore().collection('users').doc(uid).get()
  return profileAllowsNotification(snap.data(), channel, type)
}
