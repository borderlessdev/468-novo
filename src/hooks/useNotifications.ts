import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'
import {
  markAllNotificationsRead,
  markNotificationRead,
  subscribeNotifications,
} from '@/services/notifications'
import type { Notification } from '@/types'

const TOAST_TYPES = new Set(['activity_assigned', 'task_assigned'])

export function useNotifications(userId: string | undefined) {
  const [notifications, setNotifications] = useState<Notification[]>([])
  const [loading, setLoading] = useState(true)
  const seenIdsRef = useRef<Set<string> | null>(null)

  useEffect(() => {
    seenIdsRef.current = null
    if (!userId) {
      setNotifications([])
      setLoading(false)
      return
    }

    setLoading(true)
    const unsubscribe = subscribeNotifications(
      userId,
      (items) => {
        const seen = seenIdsRef.current
        if (seen === null) {
          seenIdsRef.current = new Set(items.map((item) => item.id))
        } else {
          for (const item of items) {
            if (seen.has(item.id)) continue
            seen.add(item.id)
            if (!item.read && TOAST_TYPES.has(item.type)) {
              toast.info(item.title, {
                description: item.body,
                duration: 6000,
              })
            }
          }
        }
        setNotifications(items)
        setLoading(false)
      },
      () => {
        setLoading(false)
      },
    )

    return unsubscribe
  }, [userId])

  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.read).length,
    [notifications],
  )

  const markRead = useCallback(async (id: string) => {
    try {
      await markNotificationRead(id)
    } catch (error) {
      console.warn('Failed to mark notification as read', error)
    }
  }, [])

  const markAllRead = useCallback(async () => {
    if (!userId) return
    try {
      await markAllNotificationsRead(notifications)
    } catch (error) {
      console.warn('Failed to mark all notifications as read', error)
    }
  }, [userId, notifications])

  return {
    notifications,
    unreadCount,
    loading,
    markRead,
    markAllRead,
  }
}
