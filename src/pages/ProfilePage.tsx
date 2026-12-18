import { useRef, useState } from 'react'
import { Link, Navigate, useLocation } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import {
  Bell,
  Building2,
  Camera,
  ChevronRight,
  KeyRound,
  LifeBuoy,
  LogOut,
  Pencil,
  Settings,
  Trash2,
  Wallet,
  type LucideIcon,
} from 'lucide-react'
import { toast } from 'sonner'
import { ConfirmDeleteDialog } from '@/components/shared/ConfirmDeleteDialog'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useAuth } from '@/contexts/AuthContext'
import { useOrg } from '@/contexts/OrgContext'
import { TRASH_RETENTION_DAYS } from '@/lib/trash'
import { profileSchema, type ProfileInput } from '@/lib/validations'

function getRoleLabel(
  isPlatformAdmin: boolean,
  isOrgAdmin: boolean,
  role: string | undefined,
): string {
  if (isPlatformAdmin) return 'Admin Master'
  if (isOrgAdmin) return 'Admin da empresa'
  if (role === 'admin') return 'Administrador'
  if (role === 'client') return 'Cliente'
  if (role === 'team') return 'Equipe'
  return 'Usuário'
}

function formatMemberSince(value: unknown): string | null {
  if (!value) return null
  const date =
    typeof value === 'object' && 'toDate' in value && typeof value.toDate === 'function'
      ? (value.toDate() as Date)
      : new Date(String(value))
  if (Number.isNaN(date.getTime())) return null
  return date.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' })
}

function formatPhone(e164: string | undefined): string | null {
  if (!e164) return null
  const match = /^\+55(\d{2})(\d{4,5})(\d{4})$/.exec(e164)
  return match ? `(${match[1]}) ${match[2]}-${match[3]}` : e164
}

function DetailItem({ label, value }: { label: string; value: string | null | undefined }) {
  if (!value) return null
  return (
    <div className="space-y-0.5">
      <dt className="text-sm font-semibold">{label}:</dt>
      <dd className="break-words text-sm text-muted-foreground">{value}</dd>
    </div>
  )
}

export function ProfilePage() {
  const {
    profile,
    isPlatformAdmin,
    updateProfileData,
    uploadAvatar,
    removeAvatar,
    resetPassword,
    logout,
  } = useAuth()
  const { isOrgAdmin, activeOrgId, activeOrg } = useOrg()
  const location = useLocation()
  const [saving, setSaving] = useState(false)
  const [uploadingPhoto, setUploadingPhoto] = useState(false)
  const [sendingReset, setSendingReset] = useState(false)
  const [editOpen, setEditOpen] = useState(false)
  const [logoutOpen, setLogoutOpen] = useState(false)
  const [loggingOut, setLoggingOut] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const roleLabel = getRoleLabel(isPlatformAdmin, isOrgAdmin, profile?.role)

  const form = useForm<ProfileInput>({
    resolver: zodResolver(profileSchema),
    values: {
      name: profile?.name ?? '',
    },
  })

  const initials = profile?.name
    ? profile.name
        .split(' ')
        .map((part) => part[0])
        .join('')
        .slice(0, 2)
        .toUpperCase()
    : 'U'

  const onSubmit = form.handleSubmit(async (values) => {
    setSaving(true)
    try {
      await updateProfileData({ name: values.name })
      toast.success('Perfil salvo')
      setEditOpen(false)
    } catch (error) {
      console.error(error)
      toast.error('Não foi possível salvar o perfil')
    } finally {
      setSaving(false)
    }
  })

  const handlePhotoChange = async (file: File | undefined) => {
    if (!file) return
    setUploadingPhoto(true)
    try {
      await uploadAvatar(file)
      toast.success('Foto atualizada')
    } catch (error) {
      console.error(error)
      toast.error(error instanceof Error ? error.message : 'Falha no upload da foto')
    } finally {
      setUploadingPhoto(false)
      if (fileInputRef.current) fileInputRef.current.value = ''
    }
  }

  const handleRemovePhoto = async () => {
    setUploadingPhoto(true)
    try {
      await removeAvatar()
      toast.success('Foto removida')
    } catch (error) {
      console.error(error)
      toast.error('Não foi possível remover a foto')
    } finally {
      setUploadingPhoto(false)
    }
  }

  const handleReset = async () => {
    if (!profile?.email) return
    setSendingReset(true)
    try {
      await resetPassword(profile.email)
      toast.success('E-mail de redefinição enviado')
    } catch {
      toast.error('Falha ao enviar e-mail')
    } finally {
      setSendingReset(false)
    }
  }

  const handleLogout = async () => {
    setLoggingOut(true)
    try {
      await logout()
      toast.success('Sessão encerrada')
      setLogoutOpen(false)
    } finally {
      setLoggingOut(false)
    }
  }

  // Master fora de pasta de cliente: perfil no console Master, não no AppShell.
  const isMaster = isPlatformAdmin || profile?.role === 'admin'
  if (isMaster && location.pathname === '/perfil' && !activeOrgId) {
    return <Navigate to="/empresas/perfil" replace />
  }

  const orgName = activeOrg?.name
  const memberSince = formatMemberSince(profile?.createdAt)
  const trashHref = isMaster ? '/empresas/lixeira' : '/configuracoes/lixeira'
  const showTrash = profile?.role !== 'client'
  const inMasterConsole = location.pathname.startsWith('/empresas')

  const shortcuts: { to: string; label: string; description: string; icon: LucideIcon }[] =
    inMasterConsole
      ? [
          { to: '/empresas', label: 'Empresas', description: 'Pastas de clientes', icon: Building2 },
          { to: '/empresas/configuracoes', label: 'Configurações', description: 'Tema e preferências', icon: Settings },
        ]
      : profile?.role === 'client'
        ? [
            { to: '/orcamento', label: 'Orçamento', description: 'Itens para aprovar', icon: Wallet },
            { to: '/configuracoes/notificacoes', label: 'Notificações', description: 'Sino e e-mail', icon: Bell },
            { to: '/ajuda', label: 'Ajuda', description: 'Dúvidas e assistente', icon: LifeBuoy },
          ]
        : [
            { to: '/configuracoes/notificacoes', label: 'Notificações', description: 'Sino e e-mail', icon: Bell },
            { to: '/configuracoes', label: 'Configurações', description: 'Tema e preferências', icon: Settings },
            { to: '/ajuda', label: 'Ajuda', description: 'Dúvidas e assistente', icon: LifeBuoy },
          ]

  return (
    <div className="animate-fade-in mx-auto max-w-5xl py-4">
      <header className="mb-12 text-center">
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Perfil</h1>
        <p className="mt-2 text-muted-foreground">
          {roleLabel}
          {orgName ? ` · ${orgName}` : ''}
        </p>
      </header>

      <div className="grid items-start gap-10 md:grid-cols-[minmax(0,18rem)_auto_minmax(0,18rem)] md:justify-center md:gap-8 xl:gap-16">
        <section className="order-2 space-y-5 md:order-1">
          <h2 className="text-lg font-semibold">Acesso rápido</h2>
          <ul className="space-y-1">
            {shortcuts.map((item) => (
              <li key={item.to}>
                <Link
                  to={item.to}
                  className="group flex items-center gap-3 rounded-lg px-2 py-2 transition-colors hover:bg-muted/60"
                >
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground group-hover:text-foreground">
                    <item.icon className="h-4 w-4" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-medium">{item.label}</span>
                    <span className="block text-xs text-muted-foreground">{item.description}</span>
                  </span>
                  <ChevronRight className="h-4 w-4 text-muted-foreground/60 transition-transform group-hover:translate-x-0.5" />
                </Link>
              </li>
            ))}
            <li>
              <button
                type="button"
                className="group flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left transition-colors hover:bg-muted/60 disabled:opacity-50"
                disabled={sendingReset || !profile?.email}
                onClick={() => void handleReset()}
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground group-hover:text-foreground">
                  <KeyRound className="h-4 w-4" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium">
                    {sendingReset ? 'Enviando...' : 'Redefinir senha'}
                  </span>
                  <span className="block text-xs text-muted-foreground">
                    Link enviado para o seu e-mail
                  </span>
                </span>
              </button>
            </li>
          </ul>
        </section>

        <section className="order-1 flex flex-col items-center gap-3 md:order-2 md:pt-8">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/gif"
            className="hidden"
            onChange={(event) => {
              void handlePhotoChange(event.target.files?.[0])
            }}
          />
          <button
            type="button"
            className="group relative rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-4"
            disabled={uploadingPhoto}
            onClick={() => fileInputRef.current?.click()}
            aria-label="Trocar foto"
          >
            <Avatar className="h-40 w-40 bg-muted sm:h-44 sm:w-44">
              {profile?.photoURL ? (
                <AvatarImage
                  src={profile.photoURL}
                  alt={profile.name}
                  className="object-cover"
                />
              ) : null}
              <AvatarFallback className="bg-muted text-4xl font-semibold text-muted-foreground">
                {initials}
              </AvatarFallback>
            </Avatar>
            <span className="absolute inset-0 flex flex-col items-center justify-center gap-1 rounded-full bg-black/45 text-xs font-medium text-white opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">
              <Camera className="h-5 w-5" />
              {uploadingPhoto ? 'Enviando...' : 'Trocar foto'}
            </span>
          </button>
          <div className="flex items-center gap-3 text-xs text-muted-foreground">
            <span>JPG, PNG, WEBP ou GIF · até 5 MB</span>
            {profile?.photoURL ? (
              <button
                type="button"
                className="border-b border-muted-foreground/40 hover:border-foreground hover:text-foreground disabled:opacity-50"
                disabled={uploadingPhoto}
                onClick={() => void handleRemovePhoto()}
              >
                Remover
              </button>
            ) : null}
          </div>
        </section>

        <section className="order-3 space-y-5">
          <h2 className="text-lg font-semibold">Detalhes</h2>
          <dl className="space-y-3">
            <DetailItem label="Nome" value={profile?.name} />
            <DetailItem label="E-mail" value={profile?.email} />
            <DetailItem label="Celular" value={formatPhone(profile?.phoneE164)} />
            <div className="space-y-1">
              <dt className="text-sm font-semibold">Papel:</dt>
              <dd>
                <Badge variant="secondary">{roleLabel}</Badge>
              </dd>
            </div>
            <DetailItem label="Empresa" value={orgName} />
            <DetailItem label="Membro desde" value={memberSince} />
          </dl>

          <div className="flex items-center gap-1 pt-1">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-8 w-8"
              aria-label="Editar perfil"
              title="Editar perfil"
              onClick={() => setEditOpen(true)}
            >
              <Pencil className="h-4 w-4" />
            </Button>
            {showTrash ? (
              <Button asChild variant="ghost" size="icon" className="h-8 w-8">
                <Link
                  to={trashHref}
                  aria-label="Abrir lixeira"
                  title={`Lixeira · itens ficam ${TRASH_RETENTION_DAYS} dias`}
                >
                  <Trash2 className="h-4 w-4" />
                </Link>
              </Button>
            ) : null}
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-8 w-8 text-destructive hover:text-destructive"
              aria-label="Sair da conta"
              title="Sair da conta"
              onClick={() => setLogoutOpen(true)}
            >
              <LogOut className="h-4 w-4" />
            </Button>
          </div>
        </section>
      </div>

      <Dialog
        open={editOpen}
        onOpenChange={(open) => {
          setEditOpen(open)
          if (!open) form.reset({ name: profile?.name ?? '' })
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Editar perfil</DialogTitle>
            <DialogDescription>
              O e-mail não pode ser alterado por aqui.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={onSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="profile-name">Nome</Label>
              <Input id="profile-name" autoFocus {...form.register('name')} />
              {form.formState.errors.name ? (
                <p className="text-xs text-destructive">{form.formState.errors.name.message}</p>
              ) : null}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="profile-email">E-mail</Label>
              <Input id="profile-email" value={profile?.email ?? ''} disabled readOnly />
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setEditOpen(false)}>
                Cancelar
              </Button>
              <Button type="submit" disabled={saving || !form.formState.isDirty}>
                {saving ? 'Salvando...' : 'Salvar'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDeleteDialog
        open={logoutOpen}
        onOpenChange={setLogoutOpen}
        title="Sair da conta?"
        description="Tem certeza que deseja encerrar sua sessão?"
        confirmLabel="Sair"
        loading={loggingOut}
        onConfirm={() => void handleLogout()}
      />
    </div>
  )
}

export default ProfilePage
