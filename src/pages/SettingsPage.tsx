import { useCallback, useEffect, useState } from 'react'
import { Link, Navigate, useLocation, useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import {
  Bell,
  CalendarDays,
  ImagePlus,
  KeyRound,
  Mail,
  Monitor,
  Moon,
  Sun,
  Trash2,
} from 'lucide-react'
import { PageHeader } from '@/components/shared/PageHeader'
import { SafeLogo } from '@/components/SafeLogo'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { useAuth } from '@/contexts/AuthContext'
import { useOrg } from '@/contexts/OrgContext'
import { canManageWhitelabel } from '@/lib/access'
import { useTheme, type Theme } from '@/contexts/ThemeContext'
import { TRASH_RETENTION_DAYS } from '@/lib/trash'
import { cn } from '@/lib/utils'
import {
  disconnectGoogle,
  getCalendarStatuses,
  startGoogleOAuth,
  type CalendarStatuses,
} from '@/services/calendar'
import {
  removeOrganizationLogo,
  uploadOrganizationLogo,
} from '@/services/orgLogo'

const THEME_OPTIONS: { value: Theme; label: string; icon: typeof Sun }[] = [
  { value: 'light', label: 'Claro', icon: Sun },
  { value: 'dark', label: 'Escuro', icon: Moon },
  { value: 'system', label: 'Sistema', icon: Monitor },
]

const CALENDAR_ERROR_MESSAGES: Record<string, string> = {
  credenciais: 'Defina GOOGLE_CLIENT_ID e GOOGLE_CLIENT_SECRET nas Functions.',
  consentimento: 'Autorização cancelada no Google.',
  estado: 'A autorização expirou. Tente conectar novamente.',
  sem_refresh_token:
    'O Google não devolveu um token de atualização. Remova o acesso do app na sua conta Google e conecte de novo.',
  token: 'Não foi possível concluir a conexão com o Google.',
}

function ThemePreview({ variant }: { variant: Theme }) {
  if (variant === 'light') {
    return (
      <div className="relative h-16 w-full overflow-hidden rounded-md bg-gradient-to-br from-[#f7f8f6] to-[#e8ece9]">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_80%_20%,rgba(15,47,42,0.06),transparent_55%)]" />
        <div className="absolute left-2 top-2 h-full w-5 rounded-sm bg-[#0f2f2a]/90" />
        <div className="absolute left-9 top-2 h-2 w-10 rounded-sm bg-white/90 shadow-sm" />
        <div className="absolute left-9 top-6 h-7 w-14 rounded-sm bg-white/70 shadow-sm" />
        <div className="absolute bottom-2 right-2 h-2 w-6 rounded-full bg-[#0f2f2a]/15" />
      </div>
    )
  }

  if (variant === 'dark') {
    return (
      <div className="relative h-16 w-full overflow-hidden rounded-md bg-gradient-to-br from-[#0a1210] to-[#152019]">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_20%_80%,rgba(61,155,135,0.18),transparent_50%)]" />
        <div className="absolute left-2 top-2 h-full w-5 rounded-sm bg-[#0f2f2a]" />
        <div className="absolute left-9 top-2 h-2 w-10 rounded-sm bg-[#1a2824] shadow-sm" />
        <div className="absolute left-9 top-6 h-7 w-14 rounded-sm bg-[#111a17]/90 shadow-sm" />
        <div className="absolute bottom-2 right-2 h-2 w-6 rounded-full bg-[#3d9b87]/40" />
      </div>
    )
  }

  return (
    <div className="relative h-16 w-full overflow-hidden rounded-md">
      <div className="absolute inset-0 bg-gradient-to-br from-[#f7f8f6] to-[#e8ece9]" />
      <div className="absolute inset-0 bg-gradient-to-br from-[#0a1210] to-[#152019] [clip-path:polygon(52%_0,100%_0,100%_100%,38%_100%)]" />
      <div className="absolute left-1.5 top-2 h-full w-4 rounded-sm bg-[#0f2f2a]/85" />
      <div className="absolute left-7 top-2 h-1.5 w-8 rounded-sm bg-white/85" />
      <div className="absolute left-[52%] top-2 h-1.5 w-8 rounded-sm bg-[#1a2824]" />
      <div className="absolute left-7 top-5 h-6 w-11 rounded-sm bg-white/65" />
      <div className="absolute left-[52%] top-5 h-6 w-11 rounded-sm bg-[#111a17]/90" />
    </div>
  )
}

export function SettingsPage() {
  const {
    profile,
    resetPassword,
    isClient,
    isAdmin,
    isPlatformAdmin,
    user,
  } = useAuth()
  const { activeOrgId, activeOrg, isOrgAdmin, refreshOrg } = useOrg()
  const { theme, setTheme } = useTheme()
  const location = useLocation()
  const [searchParams, setSearchParams] = useSearchParams()
  const isMasterConsole = location.pathname.startsWith('/empresas')
  const isMaster = isPlatformAdmin || profile?.role === 'admin'
  const [sendingReset, setSendingReset] = useState(false)
  const [calendar, setCalendar] = useState<CalendarStatuses | null>(null)
  const [calendarLoading, setCalendarLoading] = useState(true)
  const [calendarBusy, setCalendarBusy] = useState(false)
  const [logoBusy, setLogoBusy] = useState(false)
  const [logoModalOpen, setLogoModalOpen] = useState(false)

  // profile editing moved to Profile page

  // As credenciais GOOGLE_CLIENT_ID e GOOGLE_CLIENT_SECRET moram em functions/.env
  // (ou no Secret Manager). Sem elas as callables respondem erro tratado e o card
  // apenas informa o que falta configurar — a página não quebra.
  const loadCalendar = useCallback(async () => {
    if (!user || isClient) {
      setCalendarLoading(false)
      return
    }
    setCalendarLoading(true)
    try {
      setCalendar(await getCalendarStatuses())
    } finally {
      setCalendarLoading(false)
    }
  }, [user, isClient])

  useEffect(() => {
    void loadCalendar()
  }, [loadCalendar])

  useEffect(() => {
    const result = searchParams.get('calendar')
    if (!result) return
    if (result === 'connected') {
      toast.success('Google Calendar conectado')
      void loadCalendar()
    } else {
      const reason = searchParams.get('reason') ?? ''
      toast.error(CALENDAR_ERROR_MESSAGES[reason] ?? 'Não foi possível conectar o Google Calendar.')
    }
    const next = new URLSearchParams(searchParams)
    next.delete('calendar')
    next.delete('reason')
    setSearchParams(next, { replace: true })
  }, [searchParams, setSearchParams, loadCalendar])

  const handleConnectGoogle = async () => {
    setCalendarBusy(true)
    try {
      await startGoogleOAuth()
    } catch (error) {
      console.error(error)
      toast.error(error instanceof Error ? error.message : 'Não foi possível conectar')
      setCalendarBusy(false)
    }
  }

  const handleDisconnectGoogle = async () => {
    setCalendarBusy(true)
    try {
      await disconnectGoogle()
      toast.success('Google Calendar desconectado')
      await loadCalendar()
    } catch (error) {
      console.error(error)
      toast.error(error instanceof Error ? error.message : 'Não foi possível desconectar')
    } finally {
      setCalendarBusy(false)
    }
  }

  const handleLogoUpload = async (file: File | null) => {
    if (!activeOrgId || !file) return
    setLogoBusy(true)
    try {
      await uploadOrganizationLogo(activeOrgId, file)
      await refreshOrg()
      toast.success('Logo da empresa atualizada')
    } catch (error) {
      console.error(error)
      toast.error(
        error instanceof Error ? error.message : 'Não foi possível enviar a logo',
      )
    } finally {
      setLogoBusy(false)
    }
  }

  const handleLogoRemove = async () => {
    if (!activeOrgId) return
    setLogoBusy(true)
    try {
      await removeOrganizationLogo(activeOrgId)
      await refreshOrg()
      toast.success('Logo removida')
    } catch (error) {
      console.error(error)
      toast.error('Não foi possível remover a logo')
    } finally {
      setLogoBusy(false)
    }
  }

  // profile update handled on /perfil

  const handleResetPassword = async () => {
    if (!profile?.email) return
    setSendingReset(true)
    try {
      await resetPassword(profile.email)
      toast.success('E-mail de redefinição enviado. Verifique sua caixa de entrada.')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Falha ao enviar e-mail')
    } finally {
      setSendingReset(false)
    }
  }

  // Master fora de pasta: configurações no console Master, não no AppShell.
  if (isMaster && location.pathname === '/configuracoes' && !activeOrgId) {
    return <Navigate to="/empresas/configuracoes" replace />
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Configurações"
        description="Gerencie seu perfil, aparência e segurança."
      />

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="flex h-full flex-col">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <KeyRound className="h-5 w-5" />
              Segurança
            </CardTitle>
            <CardDescription>
              Proteja o acesso à sua conta.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-1 flex-col justify-between gap-4 space-y-0">
            <p className="text-sm text-muted-foreground">
              Enviaremos um link para <strong>{profile?.email}</strong> com
              instruções para criar uma nova senha.
            </p>
            <Button
              variant="outline"
              className="w-fit"
              onClick={() => void handleResetPassword()}
              disabled={sendingReset || !profile?.email}
            >
              {sendingReset ? 'Enviando...' : 'Redefinir senha por e-mail'}
            </Button>
          </CardContent>
        </Card>

        <Card className="flex h-full flex-col">
          <CardHeader>
            <CardTitle>Aparência</CardTitle>
            <CardDescription>Escolha o tema da interface.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-1 flex-col">
            <div className="grid grid-cols-3 gap-3">
              {THEME_OPTIONS.map(({ value, label, icon: Icon }) => {
                const selected = theme === value
                return (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={selected}
                    aria-label={`Usar tema ${label}`}
                    onClick={() => setTheme(value)}
                    className={cn(
                      'group flex flex-col gap-2.5 rounded-xl border p-2.5 text-left transition-all',
                      selected
                        ? 'border-primary bg-primary/5 shadow-sm ring-2 ring-primary/20'
                        : 'border-border hover:border-primary/30 hover:bg-muted/50',
                    )}
                  >
                    <ThemePreview variant={value} />
                    <span
                      className={cn(
                        'flex items-center justify-center gap-1.5 text-sm font-medium',
                        selected ? 'text-primary' : 'text-foreground',
                      )}
                    >
                      <Icon className="h-3.5 w-3.5" />
                      {label}
                    </span>
                  </button>
                )
              })}
            </div>
          </CardContent>
        </Card>

        {!isClient ? (
          <Card className="flex h-full flex-col">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Trash2 className="h-5 w-5" />
                Lixeira
              </CardTitle>
              <CardDescription>
                Itens excluídos ficam disponíveis por {TRASH_RETENTION_DAYS} dias.
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-1 flex-col justify-between gap-4 space-y-0">
              <p className="text-sm text-muted-foreground">
                {isMasterConsole
                  ? 'Pastas de clientes excluídas podem ser restauradas ou apagadas permanentemente.'
                  : 'Visitas, visitantes, agenda, tarefas, financeiro e documentos excluídos podem ser restaurados ou apagados permanentemente.'}
              </p>
              <Button
                asChild
                className="w-fit bg-red-300 text-red-900 hover:bg-red-200"
              >
                <Link to={isMasterConsole ? '/empresas/lixeira' : '/configuracoes/lixeira'}>
                  <Trash2 className="h-4 w-4" />
                  Abrir lixeira
                </Link>
              </Button>
            </CardContent>
          </Card>
        ) : null}

        <Card className="flex h-full flex-col">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Bell className="h-5 w-5" />
              Notificações
            </CardTitle>
            <CardDescription>
              Histórico do sino e preferências de alertas no app e por e-mail.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-1 flex-col justify-end">
            <Button asChild className="w-fit">
              <Link to="/configuracoes/notificacoes">
                <Bell className="h-4 w-4" />
                Abrir notificações
              </Link>
            </Button>
          </CardContent>
        </Card>

        {canManageWhitelabel(isAdmin, isOrgAdmin) && activeOrgId ? (
          <Card className="flex h-full flex-col">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <ImagePlus className="h-5 w-5" />
                Whitelabel
              </CardTitle>
              <CardDescription>Logo da pasta no CRM e no portal.</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-1 flex-col justify-end">
              <button
                type="button"
                onClick={() => setLogoModalOpen(true)}
                className="flex h-20 w-32 cursor-pointer items-center justify-center overflow-hidden rounded-xl border border-dashed bg-muted/30 p-2 transition-colors hover:border-primary/40 hover:bg-muted/50"
                aria-label="Abrir logo da pasta"
                title="Abrir logo"
              >
                {activeOrg?.logoUrl ? (
                  <SafeLogo
                    src={activeOrg.logoUrl}
                    alt=""
                    className="max-h-full max-w-full object-contain"
                  />
                ) : (
                  <p className="text-center text-[11px] text-muted-foreground">Sem logo</p>
                )}
              </button>
            </CardContent>
          </Card>
        ) : null}

        <Card className="flex h-full flex-col">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <CalendarDays className="h-5 w-5" />
              Calendários externos
            </CardTitle>
            <CardDescription>
              Envie as atividades da programação para a sua agenda pessoal.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-1 flex-col justify-between gap-3 space-y-0">
            {isClient ? (
              <p className="text-sm text-muted-foreground">
                A conexão com calendários externos é feita pela equipe organizadora.
              </p>
            ) : (
              <>
                <div className="flex flex-col gap-3 rounded-lg border p-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="space-y-1">
                    <p className="text-sm font-medium">Google Calendar</p>
                    {calendarLoading ? (
                      <p className="text-sm text-muted-foreground">Verificando conexão...</p>
                    ) : calendar?.google.connected ? (
                      <p className="text-sm text-muted-foreground">
                        Conectado
                        {calendar.google.email ? ` como ${calendar.google.email}` : ''}
                      </p>
                    ) : (
                      <p className="text-sm text-muted-foreground">Nenhuma conta conectada.</p>
                    )}
                    {calendar?.google.needsReauth ? (
                      <p className="text-sm font-medium text-amber-600">
                        A autorização expirou. Reconecte o Google Calendar.
                      </p>
                    ) : null}
                  </div>
                  {calendar?.google.connected ? (
                    <Button
                      variant="outline"
                      disabled={calendarBusy || calendarLoading}
                      onClick={() => void handleDisconnectGoogle()}
                    >
                      {calendarBusy ? 'Aguarde...' : 'Desconectar'}
                    </Button>
                  ) : (
                    <Button
                      disabled={calendarBusy || calendarLoading}
                      onClick={() => void handleConnectGoogle()}
                    >
                      {calendarBusy ? 'Abrindo consentimento...' : 'Conectar'}
                    </Button>
                  )}
                </div>

                {!calendarLoading && calendar && !calendar.credentialsConfigured ? (
                  <p className="text-xs text-muted-foreground">
                    Defina GOOGLE_CLIENT_ID e GOOGLE_CLIENT_SECRET nas Functions para habilitar a
                    conexão.
                  </p>
                ) : null}
              </>
            )}
          </CardContent>
        </Card>

        {!isClient ? (
          <Card className="flex h-full flex-col">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Mail className="h-5 w-5" />
                Log de e-mails
              </CardTitle>
              <CardDescription>Envios recentes (resumo, convites e alertas).</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-1 flex-col justify-end">
              <Button asChild className="w-fit">
                <Link to="/configuracoes/emails">
                  <Mail className="h-4 w-4" />
                  Abrir log de e-mails
                </Link>
              </Button>
            </CardContent>
          </Card>
        ) : null}
      </div>

      <Dialog open={logoModalOpen} onOpenChange={setLogoModalOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Whitelabel</DialogTitle>
            <DialogDescription>Logo da pasta no CRM e no portal.</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col items-center gap-4">
            <div className="flex h-48 w-full items-center justify-center overflow-hidden rounded-xl border border-dashed bg-muted/30 p-4">
              {activeOrg?.logoUrl ? (
                <SafeLogo
                  src={activeOrg.logoUrl}
                  alt={activeOrg.name ? `Logo ${activeOrg.name}` : 'Logo da pasta'}
                  className="max-h-full max-w-full object-contain"
                />
              ) : (
                <p className="text-center text-sm text-muted-foreground">Sem logo</p>
              )}
            </div>
            <div className="flex w-full flex-wrap items-center justify-center gap-2">
              <Button type="button" variant="outline" disabled={logoBusy} asChild={!logoBusy}>
                {logoBusy ? (
                  <>
                    <ImagePlus className="h-4 w-4" />
                    Enviando…
                  </>
                ) : (
                  <label className="cursor-pointer">
                    <ImagePlus className="h-4 w-4" />
                    Enviar logo
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp,image/gif"
                      className="hidden"
                      disabled={logoBusy}
                      onChange={(event) => {
                        const file = event.target.files?.[0] ?? null
                        event.target.value = ''
                        void handleLogoUpload(file)
                      }}
                    />
                  </label>
                )}
              </Button>
              {activeOrg?.logoUrl ? (
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  className="text-destructive hover:text-destructive"
                  disabled={logoBusy}
                  onClick={() => void handleLogoRemove()}
                  aria-label="Remover logo"
                  title="Remover logo"
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              ) : null}
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}
