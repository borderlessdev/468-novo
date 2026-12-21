import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore'
import {
  DEFAULT_NOTIFICATION_PREFERENCES,
  isNotificationTypeEnabled,
} from '@/lib/notificationPreferences'
import { httpsCallable } from 'firebase/functions'
import { auth, db, functions } from '@/lib/firebase'
import { getUserNotificationPreferences } from '@/services/users'
import type {
  Notification,
  NotificationPreferences,
  NotificationType,
  Visit,
} from '@/types'

const col = collection(db, 'notifications')
const dispatchNotificationEmail = httpsCallable<
  {
    recipientId: string
    type: NotificationType
    title: string
    body: string
    visitId?: string
    entityId?: string
    href?: string
    dedupeKey?: string
  },
  { ok: boolean; skipped?: string }
>(functions, 'dispatchNotificationEmail')

function mapNotification(id: string, data: Record<string, unknown>): Notification {
  return {
    id,
    recipientId: String(data.recipientId ?? ''),
    type: (data.type as NotificationType) ?? 'visit_created',
    title: String(data.title ?? ''),
    body: String(data.body ?? ''),
    visitId: data.visitId ? String(data.visitId) : undefined,
    entityId: data.entityId ? String(data.entityId) : undefined,
    href: data.href ? String(data.href) : undefined,
    read: Boolean(data.read),
    actorId: data.actorId ? String(data.actorId) : undefined,
    actorName: data.actorName ? String(data.actorName) : undefined,
    dedupeKey: data.dedupeKey ? String(data.dedupeKey) : undefined,
    createdAt: data.createdAt,
  }
}

function getVisitStakeholderIds(visit: Visit, excludeUid?: string): string[] {
  const ids = new Set([visit.ownerId, ...visit.teamMemberIds, ...visit.clientUserIds])
  if (excludeUid) ids.delete(excludeUid)
  return [...ids].filter(Boolean)
}

export type CreateNotificationInput = Omit<
  Notification,
  'id' | 'read' | 'createdAt'
> & { read?: boolean }

export async function listRecentDedupeKeys(
  recipientId: string,
  max = 200,
): Promise<Set<string>> {
  const snap = await getDocs(
    query(
      col,
      where('recipientId', '==', recipientId),
      orderBy('createdAt', 'desc'),
      limit(max),
    ),
  )
  const keys = new Set<string>()
  snap.docs.forEach((item) => {
    const key = item.data().dedupeKey
    if (typeof key === 'string' && key) keys.add(key)
  })
  return keys
}

export async function createNotification(
  input: CreateNotificationInput,
  options?: {
    preferences?: NotificationPreferences
    knownDedupeKeys?: Set<string>
  },
): Promise<string | null> {
  if (input.dedupeKey && options?.knownDedupeKeys?.has(input.dedupeKey)) {
    return null
  }

  let preferences = options?.preferences ?? DEFAULT_NOTIFICATION_PREFERENCES
  if (!options?.preferences) {
    try {
      preferences = await getUserNotificationPreferences(input.recipientId)
    } catch (error) {
      // Sem acesso ao perfil do destinatário, vale o padrão (tudo ligado) para não perder o alerta.
      console.warn('Failed to read notification preferences', error)
    }
  }
  let notificationId: string | null = null
  if (isNotificationTypeEnabled(input.type, preferences)) {
    const ref = await addDoc(col, {
      recipientId: input.recipientId,
      type: input.type,
      title: input.title,
      body: input.body,
      visitId: input.visitId ?? null,
      entityId: input.entityId ?? null,
      href: input.href ?? null,
      read: input.read ?? false,
      actorId: input.actorId ?? auth.currentUser?.uid ?? null,
      actorName: input.actorName ?? null,
      dedupeKey: input.dedupeKey ?? null,
      createdAt: serverTimestamp(),
    })
    notificationId = ref.id
  }

  // E-mail é um canal independente: não depende da preferência do sino.
  try {
    await dispatchNotificationEmail({
      recipientId: input.recipientId,
      type: input.type,
      title: input.title,
      body: input.body,
      visitId: input.visitId,
      entityId: input.entityId,
      href: input.href,
      dedupeKey: input.dedupeKey,
    })
  } catch (error) {
    // A operação principal e a notificação interna não devem falhar se o e-mail estiver indisponível.
    console.warn('Failed to dispatch notification email', error)
  }
  if (input.dedupeKey) options?.knownDedupeKeys?.add(input.dedupeKey)
  return notificationId
}

export async function notifyVisitStakeholders(
  visit: Visit,
  notification: Omit<CreateNotificationInput, 'recipientId'>,
): Promise<void> {
  const recipientIds = getVisitStakeholderIds(visit, notification.actorId)
  if (recipientIds.length === 0) return

  await Promise.all(
    recipientIds.map((recipientId) =>
      createNotification({ ...notification, recipientId }),
    ),
  )
}

/** Notifica usuários recém-atribuídos (responsável de atividade ou tarefa). */
export async function notifyAssignees(input: {
  recipientIds: string[]
  type: Extract<NotificationType, 'activity_assigned' | 'task_assigned'>
  title: string
  body: string
  visitId?: string
  entityId?: string
  href?: string
  actorId?: string
  actorName?: string
  dedupeKeyPrefix?: string
}): Promise<void> {
  const unique = [...new Set(input.recipientIds.filter(Boolean))]
  const recipients = input.actorId
    ? unique.filter((id) => id !== input.actorId)
    : unique
  if (recipients.length === 0) return

  await Promise.all(
    recipients.map((recipientId) =>
      createNotification({
        recipientId,
        type: input.type,
        title: input.title,
        body: input.body,
        visitId: input.visitId,
        entityId: input.entityId,
        href: input.href,
        actorId: input.actorId,
        actorName: input.actorName,
        dedupeKey: input.dedupeKeyPrefix
          ? `${input.dedupeKeyPrefix}:${recipientId}`
          : undefined,
      }),
    ),
  )
}

export async function notificationExistsByDedupeKey(
  recipientId: string,
  dedupeKey: string,
): Promise<boolean> {
  const snap = await getDocs(
    query(
      col,
      where('recipientId', '==', recipientId),
      where('dedupeKey', '==', dedupeKey),
      limit(1),
    ),
  )
  return !snap.empty
}

export function subscribeNotifications(
  recipientId: string,
  callback: (notifications: Notification[]) => void,
  onError?: (error: Error) => void,
): () => void {
  const q = query(
    col,
    where('recipientId', '==', recipientId),
    orderBy('createdAt', 'desc'),
    limit(50),
  )

  return onSnapshot(
    q,
    (snap) => {
      callback(snap.docs.map((d) => mapNotification(d.id, d.data())))
    },
    (error) => {
      console.error('notifications snapshot error', error)
      onError?.(error)
    },
  )
}

export async function markNotificationRead(id: string): Promise<void> {
  await updateDoc(doc(col, id), { read: true })
}

export async function markAllNotificationsRead(
  notifications: Notification[],
): Promise<void> {
  const unread = notifications.filter((n) => !n.read)
  if (unread.length === 0) return

  const batch = writeBatch(db)
  unread.forEach((n) => {
    batch.update(doc(col, n.id), { read: true })
  })
  await batch.commit()
}

export async function deleteNotification(id: string): Promise<void> {
  await deleteDoc(doc(col, id))
}
