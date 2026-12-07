import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { Bell, BellOff, Mail } from 'lucide-react'
import { PageHeader, EmptyState } from '@/components/shared/PageHeader'
import {
  formatNotificationTime,
  NotificationTypeIcon,
  notificationIconBgClass,
} from '@/components/notifications/notificationUi'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Label } from '@/components/ui/label'
import { Skeleton } from '@/components/ui/skeleton'
import { Switch } from '@/components/ui/switch'
import { useAuth } from '@/contexts/AuthContext'
import { useNotifications } from '@/hooks/useNotifications'
import {
  mergeNotificationPreferences,
  NOTIFICATION_PREFERENCE_ITEMS,
  type NotificationPreferences,
} from '@/lib/notificationPreferences'
import { cn } from '@/lib/utils'
import type { Notification } from '@/types'

export function NotificationsPage() {
  const navigate = useNavigate()
  const {
    user,
    profile,
    updateNotificationPreferences,
    updateEmailNotificationPreferences,
  } = useAuth()
  const { notifications, unreadCount, loading, markRead, markAllRead } =
    useNotifications(user?.uid)

  const [notificationPrefs, setNotificationPrefs] = useState<NotificationPreferences>(
    () => mergeNotificationPreferences(profile?.notificationPreferences),
  )
  const [emailNotificationPrefs, setEmailNotificationPrefs] = useState<NotificationPreferences>(
    () => mergeNotificationPreferences(profile?.emailNotificationPreferences),
  )
  const [savingPrefs, setSavingPrefs] = useState(false)
  const [savingEmailPrefs, setSavingEmailPrefs] = useState(false)

  useEffect(() => {
    setNotificationPrefs(mergeNotificationPreferences(profile?.notificationPreferences))
  }, [profile?.notificationPreferences])

  useEffect(() => {
    setEmailNotificationPrefs(
      mergeNotificationPreferences(profile?.emailNotificationPreferences),
    )
  }, [profile?.emailNotificationPreferences])

  const handleNotificationClick = async (notification: Notification) => {
    if (!notification.read) {
      await markRead(notification.id)
    }
    if (notification.href) {
      navigate(notification.href)
    }
  }

  const handleNotificationToggle = async (
    key: keyof NotificationPreferences,
    checked: boolean,
  ) => {
    const next = { ...notificationPrefs, [key]: checked }
    setNotificationPrefs(next)
    setSavingPrefs(true)
    try {
      await updateNotificationPreferences(next)
      toast.success('Preferências de notificação atualizadas')
    } catch (error) {
      console.error(error)
      setNotificationPrefs(notificationPrefs)
      toast.error('Não foi possível salvar as preferências')
    } finally {
      setSavingPrefs(false)
    }
  }

  const handleEmailNotificationToggle = async (
    key: keyof NotificationPreferences,
    checked: boolean,
  ) => {
    const next = { ...emailNotificationPrefs, [key]: checked }
    setEmailNotificationPrefs(next)
    setSavingEmailPrefs(true)
    try {
      await updateEmailNotificationPreferences(next)
      toast.success('Preferências de e-mail atualizadas')
    } catch (error) {
      console.error(error)
      setEmailNotificationPrefs(emailNotificationPrefs)
      toast.error('Não foi possível salvar as preferências de e-mail')
    } finally {
      setSavingEmailPrefs(false)
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Notificações"
        description="Veja o histórico do sino e escolha o que quer receber no app e por e-mail."
        actions={
          unreadCount > 0 ? (
            <Button type="button" variant="outline" onClick={() => void markAllRead()}>
              Marcar todas como lidas
            </Button>
          ) : undefined
        }
      />

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Bell className="h-5 w-5" />
            Lista de notificações
          </CardTitle>
          <CardDescription>
            {unreadCount > 0
              ? `${unreadCount} não ${unreadCount === 1 ? 'lida' : 'lidas'} · ${notifications.length} no total`
              : `${notifications.length} ${notifications.length === 1 ? 'notificação' : 'notificações'}`}
          </CardDescription>
        </CardHeader>
        <CardContent className="p-0">
          {loading ? (
            <div className="space-y-2 p-4">
              {Array.from({ length: 4 }).map((_, i) => (
                <Skeleton key={i} className="h-16 w-full rounded-lg" />
              ))}
            </div>
          ) : notifications.length === 0 ? (
            <div className="p-6">
              <EmptyState
                icon={BellOff}
                title="Nenhuma notificação"
                description="Avisos de visitas, tarefas, documentos e financeiro aparecem aqui."
              />
            </div>
          ) : (
            <ul className="divide-y">
              {notifications.map((notification) => {
                const time = formatNotificationTime(notification)
                return (
                  <li key={notification.id}>
                    <button
                      type="button"
                      className={cn(
                        'flex w-full gap-3 px-4 py-3.5 text-left transition-colors',
                        notification.read
                          ? 'hover:bg-muted/40'
                          : 'bg-primary/[0.03] hover:bg-primary/[0.06]',
                      )}
                      onClick={() => void handleNotificationClick(notification)}
                    >
                      <div
                        className={cn(
                          'mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full',
                          notificationIconBgClass(notification.type),
                        )}
                      >
                        <NotificationTypeIcon type={notification.type} />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-2">
                          <p
                            className={cn(
                              'text-sm leading-snug',
                              notification.read
                                ? 'font-normal text-foreground/85'
                                : 'font-semibold text-foreground',
                            )}
                          >
                            {notification.title}
                          </p>
                          {!notification.read ? (
                            <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-primary" />
                          ) : null}
                        </div>
                        <p className="mt-0.5 text-sm leading-relaxed text-muted-foreground">
                          {notification.body}
                        </p>
                        {time ? (
                          <p className="mt-1 text-xs text-muted-foreground/80">{time}</p>
                        ) : null}
                      </div>
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Bell className="h-5 w-5" />
            Notificações no sino
          </CardTitle>
          <CardDescription>
            Escolha quais alertas deseja receber no sino do cabeçalho.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="divide-y">
            {NOTIFICATION_PREFERENCE_ITEMS.map((item) => (
              <div
                key={item.key}
                className="flex items-center justify-between gap-4 py-4 first:pt-0 last:pb-0"
              >
                <div className="space-y-0.5">
                  <Label htmlFor={`notif-${item.key}`} className="text-sm font-medium">
                    {item.label}
                  </Label>
                  <p className="text-sm text-muted-foreground">{item.description}</p>
                </div>
                <Switch
                  id={`notif-${item.key}`}
                  checked={notificationPrefs[item.key]}
                  disabled={savingPrefs}
                  onCheckedChange={(checked) =>
                    void handleNotificationToggle(item.key, checked)
                  }
                />
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Mail className="h-5 w-5" />
            Notificações por e-mail
          </CardTitle>
          <CardDescription>
            Escolha quais alertas operacionais deseja receber por e-mail. Estas opções são
            independentes do sino.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="divide-y">
            {NOTIFICATION_PREFERENCE_ITEMS.map((item) => (
              <div
                key={item.key}
                className="flex items-center justify-between gap-4 py-4 first:pt-0 last:pb-0"
              >
                <div className="space-y-0.5">
                  <Label htmlFor={`email-notif-${item.key}`} className="text-sm font-medium">
                    {item.label}
                  </Label>
                  <p className="text-sm text-muted-foreground">{item.description}</p>
                </div>
                <Switch
                  id={`email-notif-${item.key}`}
                  checked={emailNotificationPrefs[item.key]}
                  disabled={savingEmailPrefs}
                  onCheckedChange={(checked) =>
                    void handleEmailNotificationToggle(item.key, checked)
                  }
                />
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
