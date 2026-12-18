import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import { Bell, BellOff, Mail } from 'lucide-react'
import { PageHeader, EmptyState } from '@/components/shared/PageHeader'
import {
  formatNotificationTime,
  NotificationTypeIcon,
  notificationIconBgClass,
} from '@/components/notifications/notificationUi'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { Switch } from '@/components/ui/switch'
import { useAuth } from '@/contexts/AuthContext'
import { useNotifications } from '@/hooks/useNotifications'
import {
  mergeNotificationPreferences,
  NOTIFICATION_PREFERENCE_GROUPS,
  NOTIFICATION_PREFERENCE_ITEMS,
  type NotificationPreferences,
} from '@/lib/notificationPreferences'
import { cn } from '@/lib/utils'
import type { Notification } from '@/types'

type NotificationsTab = 'historico' | 'preferencias'
type HistoryFilter = 'all' | 'unread'
type Channel = 'bell' | 'email'

const PAGE_SIZE = 20

function parseTab(value: string | null): NotificationsTab {
  return value === 'preferencias' ? 'preferencias' : 'historico'
}

export function NotificationsPage() {
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const activeTab = parseTab(searchParams.get('tab'))
  const { user, profile, updateNotificationPreferences, updateEmailNotificationPreferences } =
    useAuth()
  const { notifications, unreadCount, loading, markRead, markAllRead } =
    useNotifications(user?.uid)

  const [filter, setFilter] = useState<HistoryFilter>('all')
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE)

  const [prefs, setPrefs] = useState<Record<Channel, NotificationPreferences>>(() => ({
    bell: mergeNotificationPreferences(profile?.notificationPreferences),
    email: mergeNotificationPreferences(profile?.emailNotificationPreferences),
  }))
  const prefsRef = useRef(prefs)
  prefsRef.current = prefs
  const [saving, setSaving] = useState<Set<string>>(() => new Set())

  useEffect(() => {
    setPrefs((current) => ({
      ...current,
      bell: mergeNotificationPreferences(profile?.notificationPreferences),
    }))
  }, [profile?.notificationPreferences])

  useEffect(() => {
    setPrefs((current) => ({
      ...current,
      email: mergeNotificationPreferences(profile?.emailNotificationPreferences),
    }))
  }, [profile?.emailNotificationPreferences])

  const filtered = useMemo(
    () => (filter === 'unread' ? notifications.filter((n) => !n.read) : notifications),
    [filter, notifications],
  )
  const visible = filtered.slice(0, visibleCount)

  const setTab = (tab: NotificationsTab) => {
    const next = new URLSearchParams(searchParams)
    if (tab === 'historico') next.delete('tab')
    else next.set('tab', tab)
    setSearchParams(next, { replace: true })
  }

  const changeFilter = (value: HistoryFilter) => {
    setFilter(value)
    setVisibleCount(PAGE_SIZE)
  }

  const handleNotificationClick = async (notification: Notification) => {
    if (!notification.read) await markRead(notification.id)
    if (notification.href) navigate(notification.href)
  }

  const persist = async (
    channel: Channel,
    next: NotificationPreferences,
    savingKeys: string[],
    successMessage?: string,
  ) => {
    const previous = prefsRef.current[channel]
    setPrefs((current) => ({ ...current, [channel]: next }))
    setSaving((current) => new Set([...current, ...savingKeys]))
    try {
      if (channel === 'bell') await updateNotificationPreferences(next)
      else await updateEmailNotificationPreferences(next)
      if (successMessage) toast.success(successMessage)
    } catch (error) {
      console.error(error)
      setPrefs((current) => ({ ...current, [channel]: previous }))
      toast.error('Não foi possível salvar as preferências')
    } finally {
      setSaving((current) => {
        const copy = new Set(current)
        savingKeys.forEach((key) => copy.delete(key))
        return copy
      })
    }
  }

  const toggle = (channel: Channel, key: keyof NotificationPreferences, checked: boolean) =>
    void persist(channel, { ...prefsRef.current[channel], [key]: checked }, [`${channel}:${key}`])

  const setAll = (channel: Channel, checked: boolean) => {
    const next = { ...prefsRef.current[channel] }
    NOTIFICATION_PREFERENCE_ITEMS.forEach((item) => {
      next[item.key] = checked
    })
    const label = channel === 'bell' ? 'sino' : 'e-mail'
    void persist(
      channel,
      next,
      NOTIFICATION_PREFERENCE_ITEMS.map((item) => `${channel}:${item.key}`),
      checked ? `Todos os alertas do ${label} ativados` : `Todos os alertas do ${label} desativados`,
    )
  }

  const enabledCount = (channel: Channel) =>
    NOTIFICATION_PREFERENCE_ITEMS.filter((item) => prefs[channel][item.key]).length
  const totalItems = NOTIFICATION_PREFERENCE_ITEMS.length

  return (
    <div className="space-y-6">
      <PageHeader
        title="Notificações"
        description="Histórico do sino e o que você quer receber no app e por e-mail."
        actions={
          activeTab === 'historico' && unreadCount > 0 ? (
            <Button type="button" variant="outline" onClick={() => void markAllRead()}>
              Marcar todas como lidas
            </Button>
          ) : undefined
        }
      />

      <div className="inline-flex rounded-lg border bg-muted/30 p-1">
        <Button
          type="button"
          size="sm"
          variant={activeTab === 'historico' ? 'secondary' : 'ghost'}
          onClick={() => setTab('historico')}
        >
          Histórico
          {unreadCount > 0 ? (
            <span className="ml-1.5 rounded-full bg-primary px-1.5 text-[11px] font-semibold text-primary-foreground">
              {unreadCount}
            </span>
          ) : null}
        </Button>
        <Button
          type="button"
          size="sm"
          variant={activeTab === 'preferencias' ? 'secondary' : 'ghost'}
          onClick={() => setTab('preferencias')}
        >
          Preferências
        </Button>
      </div>

      {activeTab === 'historico' ? (
        <Card>
          <div className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3">
            <div className="inline-flex rounded-md border bg-muted/30 p-0.5">
              <Button
                type="button"
                size="sm"
                className="h-7"
                variant={filter === 'all' ? 'secondary' : 'ghost'}
                onClick={() => changeFilter('all')}
              >
                Todas
              </Button>
              <Button
                type="button"
                size="sm"
                className="h-7"
                variant={filter === 'unread' ? 'secondary' : 'ghost'}
                onClick={() => changeFilter('unread')}
              >
                Não lidas ({unreadCount})
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              {filtered.length === 0
                ? 'Nada por aqui'
                : `Mostrando ${visible.length} de ${filtered.length}`}
            </p>
          </div>
          <CardContent className="p-0">
            {loading ? (
              <div className="space-y-2 p-4">
                {Array.from({ length: 4 }).map((_, i) => (
                  <Skeleton key={i} className="h-16 w-full rounded-lg" />
                ))}
              </div>
            ) : filtered.length === 0 ? (
              <div className="p-6">
                <EmptyState
                  icon={BellOff}
                  title={filter === 'unread' ? 'Tudo lido' : 'Nenhuma notificação'}
                  description={
                    filter === 'unread'
                      ? 'Você não tem notificações pendentes.'
                      : 'Avisos de experiências, tarefas, documentos e financeiro aparecem aqui.'
                  }
                />
              </div>
            ) : (
              <>
                <ul className="divide-y">
                  {visible.map((notification) => {
                    const time = formatNotificationTime(notification)
                    return (
                      <li key={notification.id}>
                        <button
                          type="button"
                          className={cn(
                            'flex w-full gap-3 px-4 py-3 text-left transition-colors',
                            notification.read
                              ? 'hover:bg-muted/40'
                              : 'bg-primary/[0.03] hover:bg-primary/[0.06]',
                          )}
                          onClick={() => void handleNotificationClick(notification)}
                        >
                          <div
                            className={cn(
                              'mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full',
                              notificationIconBgClass(notification.type),
                            )}
                          >
                            <NotificationTypeIcon type={notification.type} />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-start justify-between gap-3">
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
                              <div className="flex shrink-0 items-center gap-2">
                                {time ? (
                                  <span className="text-xs text-muted-foreground/80">{time}</span>
                                ) : null}
                                {!notification.read ? (
                                  <span className="h-2 w-2 rounded-full bg-primary" />
                                ) : null}
                              </div>
                            </div>
                            <p className="mt-0.5 line-clamp-2 text-sm text-muted-foreground">
                              {notification.body}
                            </p>
                          </div>
                        </button>
                      </li>
                    )
                  })}
                </ul>
                {filtered.length > visible.length ? (
                  <div className="border-t p-3 text-center">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => setVisibleCount((count) => count + PAGE_SIZE)}
                    >
                      Mostrar mais ({filtered.length - visible.length})
                    </Button>
                  </div>
                ) : null}
              </>
            )}
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardContent className="p-0">
            <div className="grid grid-cols-[1fr_auto_auto] items-end gap-x-4 border-b px-4 py-3 sm:gap-x-8">
              <div>
                <p className="text-sm font-medium">Alertas</p>
                <p className="text-xs text-muted-foreground">
                  Sino e e-mail são independentes. E-mails de confirmação de orçamento ao
                  cliente são sempre enviados.
                </p>
              </div>
              {(['bell', 'email'] as const).map((channel) => {
                const count = enabledCount(channel)
                const allOn = count === totalItems
                return (
                  <div key={channel} className="flex w-16 flex-col items-center gap-1 sm:w-24">
                    <span className="flex items-center gap-1 text-xs font-medium">
                      {channel === 'bell' ? (
                        <Bell className="h-3.5 w-3.5" />
                      ) : (
                        <Mail className="h-3.5 w-3.5" />
                      )}
                      {channel === 'bell' ? 'Sino' : 'E-mail'}
                    </span>
                    <span className="text-[11px] text-muted-foreground">
                      {count}/{totalItems}
                    </span>
                    <button
                      type="button"
                      className="text-[11px] font-medium text-primary hover:underline disabled:opacity-50"
                      disabled={saving.size > 0}
                      onClick={() => setAll(channel, !allOn)}
                    >
                      {allOn ? 'Desativar todos' : 'Ativar todos'}
                    </button>
                  </div>
                )
              })}
            </div>

            {NOTIFICATION_PREFERENCE_GROUPS.map((group) => {
              const items = NOTIFICATION_PREFERENCE_ITEMS.filter((item) => item.group === group)
              if (items.length === 0) return null
              return (
                <section key={group}>
                  <h3 className="bg-muted/40 px-4 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                    {group}
                  </h3>
                  <ul className="divide-y">
                    {items.map((item) => (
                      <li
                        key={item.key}
                        className="grid grid-cols-[1fr_auto_auto] items-center gap-x-4 px-4 py-3 sm:gap-x-8"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-medium">{item.label}</p>
                          <p className="text-xs text-muted-foreground">{item.description}</p>
                        </div>
                        {(['bell', 'email'] as const).map((channel) => (
                          <div key={channel} className="flex w-16 justify-center sm:w-24">
                            <Switch
                              aria-label={`${item.label} — ${channel === 'bell' ? 'sino' : 'e-mail'}`}
                              checked={prefs[channel][item.key]}
                              disabled={saving.has(`${channel}:${item.key}`)}
                              onCheckedChange={(checked) => toggle(channel, item.key, checked)}
                            />
                          </div>
                        ))}
                      </li>
                    ))}
                  </ul>
                </section>
              )
            })}
          </CardContent>
        </Card>
      )}
    </div>
  )
}
