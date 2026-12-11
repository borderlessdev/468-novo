import { useCallback, useEffect, useMemo, useState } from 'react'
import { Navigate } from 'react-router-dom'
import { toast } from 'sonner'
import { Contact, Copy, MoreVertical, Pencil, Search, Trash2, UserPlus } from 'lucide-react'
import { PageHeader } from '@/components/shared/PageHeader'
import { ConfirmDeleteDialog, useConfirmDelete } from '@/components/shared/ConfirmDeleteDialog'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { AppSelect } from '@/components/shared/AppSelect'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useAuth } from '@/contexts/AuthContext'
import { useOrg } from '@/contexts/OrgContext'
import { canManageOrgUsers } from '@/lib/access'
import { CLIENT_INVITE_SECTORS } from '@/lib/constants'
import { accountTypeLabel, resolveDisplayedAccountType } from '@/lib/accountType'
import {
  cancelInvite,
  createInvite,
  listPendingInvitesByOrg,
  subscribePendingInvitesByOrg,
} from '@/services/invites'
import {
  countOrganizationSeats,
  countPendingInvites,
  listOrganizationMembers,
  removeOrganizationMember,
  subscribeOrganizationMembers,
  updateOrganizationMember,
} from '@/services/organizations'
import { getUsersByIds, listUsers } from '@/services/users'
import { listVisits, updateVisit } from '@/services/visits'
import type { Invite, OrganizationMember, UserProfile, Visit } from '@/types'

function memberInitials(name: string): string {
  return name
    .split(' ')
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase()
}

function MemberPhoto({
  photoURL,
  name,
}: {
  photoURL?: string | null
  name: string
}) {
  return (
    <Avatar className="h-9 w-9 shrink-0 ring-1 ring-border/60">
      {photoURL ? <AvatarImage src={photoURL} alt={`Foto de ${name}`} /> : null}
      <AvatarFallback className="bg-primary/10 text-[11px] font-semibold text-primary">
        {memberInitials(name) || '?'}
      </AvatarFallback>
    </Avatar>
  )
}

function isClientMember(member: OrganizationMember, profile?: UserProfile) {
  if (member.orgRole === 'client') return true
  return resolveDisplayedAccountType(profile?.role, member.orgRole) === 'client'
}

export function ClientsPage() {
  const { user, isPlatformAdmin, role } = useAuth()
  const { activeOrgId, activeOrg, isOrgAdmin } = useOrg()
  const canManage = canManageOrgUsers(isPlatformAdmin, isOrgAdmin)

  const [members, setMembers] = useState<OrganizationMember[]>([])
  const [pendingInvites, setPendingInvites] = useState<Invite[]>([])
  const [seatUsage, setSeatUsage] = useState({ members: 0, pending: 0 })
  const [users, setUsers] = useState<UserProfile[]>([])
  const [visits, setVisits] = useState<Visit[]>([])
  const [inviteOpen, setInviteOpen] = useState(false)
  const [inviteEmail, setInviteEmail] = useState('')
  const [invitePhone, setInvitePhone] = useState('')
  const [inviteDepartment, setInviteDepartment] = useState('')
  const [inviteVisitId, setInviteVisitId] = useState('')
  const [inviting, setInviting] = useState(false)
  const [lastInvite, setLastInvite] = useState<{ id: string; link: string } | null>(null)
  const [loading, setLoading] = useState(true)
  const [editTarget, setEditTarget] = useState<OrganizationMember | null>(null)
  const [editDepartment, setEditDepartment] = useState('')
  const [editVisitIds, setEditVisitIds] = useState<string[]>([])
  const [savingEdit, setSavingEdit] = useState(false)

  const openEditClient = (member: OrganizationMember) => {
    setEditTarget(member)
    setEditDepartment(member.department ?? '')
    setEditVisitIds(
      visits
        .filter((v) => (v.clientUserIds ?? []).includes(member.uid))
        .map((v) => v.id),
    )
  }

  const toggleEditVisitId = (visitId: string) => {
    setEditVisitIds((prev) =>
      prev.includes(visitId) ? prev.filter((id) => id !== visitId) : [...prev, visitId],
    )
  }

  const handleSaveEditClient = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!editTarget || !activeOrgId) return
    setSavingEdit(true)
    try {
      const nextDept = editDepartment.trim()
      if (nextDept !== (editTarget.department ?? '').trim()) {
        await updateOrganizationMember(activeOrgId, editTarget.uid, {
          department: nextDept,
        })
      }

      const selectedSet = new Set(editVisitIds)
      const visitUpdates = visits
        .filter((visit) => {
          const hadAccess = (visit.clientUserIds ?? []).includes(editTarget.uid)
          const hasAccess = selectedSet.has(visit.id)
          return hadAccess !== hasAccess
        })
        .map((visit) => {
          const current = visit.clientUserIds ?? []
          const next = selectedSet.has(visit.id)
            ? Array.from(new Set([...current, editTarget.uid]))
            : current.filter((uid) => uid !== editTarget.uid)
          return updateVisit(visit.id, { clientUserIds: next })
        })

      if (visitUpdates.length > 0) {
        await Promise.all(visitUpdates)
      }

      toast.success('Cliente atualizado')
      setEditTarget(null)
      await reload()
    } catch (error) {
      console.error(error)
      toast.error(
        error instanceof Error ? error.message : 'Não foi possível salvar as alterações',
      )
    } finally {
      setSavingEdit(false)
    }
  }
  const [memberSearch, setMemberSearch] = useState('')
  const removeMemberDialog = useConfirmDelete<OrganizationMember>()

  const profilesByUid = useMemo(
    () => new Map(users.map((profile) => [profile.uid, profile])),
    [users],
  )

  const clientMembers = useMemo(
    () =>
      members.filter((member) => isClientMember(member, profilesByUid.get(member.uid))),
    [members, profilesByUid],
  )

  const clientInvites = useMemo(
    () => pendingInvites.filter((invite) => invite.role === 'client'),
    [pendingInvites],
  )

  const reload = useCallback(async () => {
    if (!activeOrgId || !canManage || !user) return
    setLoading(true)
    try {
      const [memberList, invites, seats, pending, visitList] = await Promise.all([
        listOrganizationMembers(activeOrgId),
        listPendingInvitesByOrg(activeOrgId),
        countOrganizationSeats(activeOrgId),
        countPendingInvites(activeOrgId),
        listVisits(activeOrgId, user.uid, isPlatformAdmin, role),
      ])
      setMembers(memberList)
      setPendingInvites(invites)
      setSeatUsage({ members: seats, pending })
      setVisits(visitList)
      const memberProfiles = await getUsersByIds(memberList.map((member) => member.uid))
      if (isPlatformAdmin) {
        const allUsers = await listUsers(true)
        const byUid = new Map(allUsers.map((profile) => [profile.uid, profile]))
        for (const profile of memberProfiles) {
          if (!byUid.has(profile.uid)) byUid.set(profile.uid, profile)
        }
        setUsers([...byUid.values()])
      } else {
        setUsers(memberProfiles)
      }
    } catch (error) {
      console.error(error)
      toast.error('Não foi possível carregar os clientes')
    } finally {
      setLoading(false)
    }
  }, [activeOrgId, canManage, isPlatformAdmin, role, user])

  useEffect(() => {
    void reload()
  }, [reload])

  useEffect(() => {
    if (!activeOrgId || !canManage) return
    const unsubscribeMembers = subscribeOrganizationMembers(
      activeOrgId,
      (nextMembers) => {
        setMembers(nextMembers)
        setSeatUsage((current) => ({ ...current, members: nextMembers.length }))
      },
      (error) => console.error('Não foi possível acompanhar os membros', error),
    )
    const unsubscribeInvites = subscribePendingInvitesByOrg(
      activeOrgId,
      (nextInvites) => {
        setPendingInvites(nextInvites)
        setSeatUsage((current) => ({ ...current, pending: nextInvites.length }))
      },
      (error) => console.error('Não foi possível acompanhar os convites', error),
    )
    return () => {
      unsubscribeMembers()
      unsubscribeInvites()
    }
  }, [activeOrgId, canManage])

  if (!canManage) {
    return <Navigate to="/" replace />
  }

  const atCapacity = activeOrg
    ? seatUsage.members + seatUsage.pending >= activeOrg.maxUsers
    : false

  const resetInviteForm = () => {
    setInviteEmail('')
    setInvitePhone('')
    setInviteDepartment('')
    setInviteVisitId('')
  }

  const openInviteModal = () => {
    setLastInvite(null)
    setInviteOpen(true)
  }

  const handleInvite = async () => {
    if (!user || !activeOrgId || !inviteEmail.trim() || !invitePhone.trim() || !inviteVisitId) {
      return
    }
    setInviting(true)
    try {
      const created = await createInvite({
        email: inviteEmail,
        phone: invitePhone,
        role: 'client',
        createdBy: user.uid,
        orgId: activeOrgId,
        visitId: inviteVisitId,
        department: inviteDepartment.trim() || undefined,
      })
      setLastInvite({ id: created.id, link: created.link })

      const channels: string[] = []
      if (created.emailSent) channels.push('e-mail')
      if (created.whatsappSent) channels.push('WhatsApp')
      if (channels.length > 0) {
        toast.success(`Convite enviado por ${channels.join(' e ')} para ${created.email}`)
      } else {
        toast.message('Convite criado', {
          description: [
            created.emailError ? `E-mail: ${created.emailError}` : null,
            created.whatsappError
              ? `WhatsApp: ${created.whatsappError}`
              : created.whatsappStatus === 'skipped_no_provider'
                ? 'WhatsApp Meta ainda não configurado. Use o link abaixo'
                : null,
          ]
            .filter(Boolean)
            .join(' · ') || 'Copie o link abaixo',
        })
      }
      resetInviteForm()
      await reload()
    } catch (error) {
      console.error(error)
      toast.error(error instanceof Error ? error.message : 'Não foi possível convidar')
    } finally {
      setInviting(false)
    }
  }

  const filteredClients = useMemo(() => {
    const q = memberSearch.trim().toLowerCase()
    const list = q
      ? clientMembers.filter((member) => {
          const typeText = accountTypeLabel(
            resolveDisplayedAccountType(
              profilesByUid.get(member.uid)?.role,
              member.orgRole,
            ),
          ).toLowerCase()
          return (
            member.name.toLowerCase().includes(q) ||
            member.email.toLowerCase().includes(q) ||
            typeText.includes(q) ||
            (member.department?.toLowerCase().includes(q) ?? false)
          )
        })
      : clientMembers

    return [...list].sort((a, b) =>
      a.name.localeCompare(b.name, 'pt-BR', { sensitivity: 'base' }),
    )
  }, [clientMembers, memberSearch, profilesByUid])

  const handleCancelInvite = async (inviteId: string) => {
    try {
      await cancelInvite(inviteId)
      toast.success('Convite cancelado. Vaga liberada')
      if (lastInvite?.id === inviteId) setLastInvite(null)
      await reload()
    } catch (error) {
      console.error(error)
      toast.error('Não foi possível cancelar o convite')
    }
  }

  const canDeleteMember = (member: OrganizationMember) => {
    if (user?.uid === member.uid) return false
    if (isPlatformAdmin) return true
    return member.orgRole !== 'org_admin'
  }

  const handleRemoveMember = async () => {
    await removeMemberDialog.confirm(async (member) => {
      try {
        await removeOrganizationMember(member.orgId, member.uid)
        toast.success('Cliente excluído da empresa')
        await reload()
      } catch (error) {
        console.error(error)
        toast.error(
          error instanceof Error ? error.message : 'Não foi possível excluir o cliente',
        )
        throw error
      }
    })
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Clientes"
        description="Gerencie os clientes com acesso à empresa. O convite vincula o cliente a um evento/visita."
        actions={
          <Button type="button" onClick={openInviteModal} disabled={atCapacity}>
            <UserPlus className="size-4" />
            Criar convite
          </Button>
        }
      />

      <Dialog
        open={inviteOpen}
        onOpenChange={(open) => {
          setInviteOpen(open)
          if (!open && !inviting) {
            resetInviteForm()
          }
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Criar convite</DialogTitle>
            <DialogDescription>
              {activeOrg
                ? `${seatUsage.members + seatUsage.pending}/${activeOrg.maxUsers} acessos em uso (${seatUsage.members} ativos, ${seatUsage.pending} pendentes). `
                : null}
              Enviamos e-mail e WhatsApp. O cliente precisa de um evento/visita para entrar.
            </DialogDescription>
          </DialogHeader>
          <form
            className="grid gap-4"
            onSubmit={(event) => {
              event.preventDefault()
              void handleInvite()
            }}
          >
            <div className="space-y-2">
              <Label htmlFor="clients-invite-email">E-mail *</Label>
              <Input
                id="clients-invite-email"
                type="email"
                required
                autoComplete="email"
                autoFocus
                value={inviteEmail}
                onChange={(e) => setInviteEmail(e.target.value)}
                placeholder="cliente@empresa.com"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="clients-invite-phone">WhatsApp *</Label>
              <Input
                id="clients-invite-phone"
                type="tel"
                required
                autoComplete="tel"
                value={invitePhone}
                onChange={(e) => setInvitePhone(e.target.value)}
                placeholder="(11) 98765-4321"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="clients-invite-visit">Evento / visita *</Label>
              <AppSelect
                id="clients-invite-visit"
                value={inviteVisitId || undefined}
                onValueChange={setInviteVisitId}
                placeholder="Selecione o evento"
                emptyMessage="Cadastre um evento/visita antes de convidar o cliente."
                contentClassName="max-h-80"
                options={visits.map((visit) => ({
                  value: visit.id,
                  label: `${visit.title}${visit.pvNumber ? ` · PV ${visit.pvNumber}` : ''}`,
                }))}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="clients-invite-department">Setor (opcional)</Label>
              <AppSelect
                id="clients-invite-department"
                value={inviteDepartment || '_none'}
                onValueChange={(val) => setInviteDepartment(val === '_none' ? '' : val)}
                placeholder="Selecione o setor"
                leadingOption={{ value: '_none', label: 'Não informar' }}
                contentClassName="max-h-64"
                options={CLIENT_INVITE_SECTORS.map((sector) => ({
                  value: sector,
                  label: sector,
                }))}
              />
            </div>
            {atCapacity ? (
              <p className="text-xs text-destructive">
                Limite de acessos atingido. Peça ao Admin Master para aumentar o limite.
              </p>
            ) : null}
            {lastInvite ? (
              <div className="space-y-2 rounded-lg border bg-muted/40 p-3" role="status">
                <Label htmlFor="clients-invite-link">Link do convite</Label>
                <Input
                  id="clients-invite-link"
                  readOnly
                  value={lastInvite.link}
                  className="font-mono text-xs"
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    void navigator.clipboard.writeText(lastInvite.link)
                    toast.success('Link copiado')
                  }}
                >
                  <Copy className="size-3.5" />
                  Copiar link
                </Button>
              </div>
            ) : null}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setInviteOpen(false)}>
                Fechar
              </Button>
              <Button
                type="submit"
                disabled={
                  inviting ||
                  !inviteEmail.trim() ||
                  !invitePhone.trim() ||
                  !inviteVisitId ||
                  atCapacity
                }
              >
                {inviting ? 'Enviando...' : 'Enviar convite'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Contact className="size-5" />
            Clientes da empresa
          </CardTitle>
          {activeOrg ? (
            <CardDescription>
              {seatUsage.members + seatUsage.pending}/{activeOrg.maxUsers} acessos em uso (
              {seatUsage.members} ativos, {seatUsage.pending} pendentes).
            </CardDescription>
          ) : null}
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              className="pl-9"
              placeholder="Buscar por nome, e-mail ou departamento"
              value={memberSearch}
              onChange={(event) => setMemberSearch(event.target.value)}
              aria-label="Buscar clientes"
            />
          </div>

          {clientInvites.length > 0 ? (
            <div className="space-y-2">
              <p className="text-xs font-medium text-muted-foreground">
                Convites pendentes
              </p>
              {clientInvites.map((invite) => (
                <div
                  key={invite.id}
                  className="flex flex-col gap-2 rounded-lg border border-dashed p-3 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium">{invite.email}</p>
                    <p className="text-xs text-muted-foreground">
                      Cliente
                      {' · '}
                      aguardando aceite
                      {invite.department ? ` · ${invite.department}` : ''}
                    </p>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="text-destructive hover:text-destructive"
                    onClick={() => void handleCancelInvite(invite.id)}
                  >
                    Cancelar convite
                  </Button>
                </div>
              ))}
            </div>
          ) : null}

          {loading ? (
            <p className="text-sm text-muted-foreground">Carregando…</p>
          ) : clientMembers.length === 0 && clientInvites.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nenhum cliente ainda.</p>
          ) : filteredClients.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Nenhum cliente encontrado para “{memberSearch.trim()}”.
            </p>
          ) : (
            <div
              className={
                clientInvites.length > 0 ? 'space-y-2 border-t pt-4' : 'space-y-2'
              }
            >
              {filteredClients.map((member) => {
                const isSelf = user?.uid === member.uid
                const showDelete = canDeleteMember(member)
                const profile = profilesByUid.get(member.uid)
                const canEdit = canManage

                return (
                  <div
                    key={member.id}
                    className="flex items-center justify-between gap-3 rounded-lg border p-3"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <MemberPhoto photoURL={profile?.photoURL} name={member.name} />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="truncate text-sm font-medium">{member.name}</p>
                          {isSelf ? <Badge variant="secondary">Você</Badge> : null}
                          <Badge variant="secondary">Cliente</Badge>
                          {member.department ? (
                            <Badge variant="outline">{member.department}</Badge>
                          ) : null}
                        </div>
                        <p className="truncate text-xs text-muted-foreground">
                          {member.email}
                        </p>
                      </div>
                    </div>
                    {canEdit || showDelete ? (
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8 shrink-0"
                            aria-label={`Ações de ${member.name}`}
                          >
                            <MoreVertical className="h-4 w-4" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          {canEdit ? (
                            <DropdownMenuItem
                              className="gap-2"
                              onSelect={() => {
                                window.setTimeout(() => openEditClient(member), 0)
                              }}
                            >
                              <Pencil className="h-4 w-4" />
                              Editar
                            </DropdownMenuItem>
                          ) : null}
                          {showDelete ? (
                            <DropdownMenuItem
                              className="gap-2 text-destructive focus:text-destructive"
                              onSelect={() => {
                                removeMemberDialog.requestDelete(member)
                              }}
                            >
                              <Trash2 className="h-4 w-4" />
                              Excluir
                            </DropdownMenuItem>
                          ) : null}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    ) : null}
                  </div>
                )
              })}
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog
        open={Boolean(editTarget)}
        onOpenChange={(open) => {
          if (!open) setEditTarget(null)
        }}
      >
        <DialogContent className="overflow-x-hidden sm:max-w-xl">
          {editTarget ? (
            <>
              <DialogHeader className="min-w-0">
                <DialogTitle>Editar cliente</DialogTitle>
                <DialogDescription className="truncate">
                  {editTarget.name} · {editTarget.email}
                </DialogDescription>
              </DialogHeader>
              <form onSubmit={handleSaveEditClient} className="min-w-0 space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="edit-client-department">Setor</Label>
                  <AppSelect
                    id="edit-client-department"
                    value={editDepartment || '_none'}
                    onValueChange={(val) => setEditDepartment(val === '_none' ? '' : val)}
                    placeholder="Selecione o setor"
                    leadingOption={{ value: '_none', label: 'Não informar' }}
                    contentClassName="max-h-64"
                    options={CLIENT_INVITE_SECTORS.map((sector) => ({
                      value: sector,
                      label: sector,
                    }))}
                  />
                </div>

                <div className="space-y-2">
                  <Label>Visitas e eventos com acesso</Label>
                  {visits.length === 0 ? (
                    <p className="text-xs text-muted-foreground">
                      Nenhuma experiência cadastrada nesta empresa.
                    </p>
                  ) : (
                    <div className="max-h-48 space-y-1.5 overflow-y-auto overflow-x-hidden rounded-lg border border-border/70 bg-muted/20 p-2">
                      {visits.map((visit) => (
                        <label
                          key={visit.id}
                          className="flex cursor-pointer items-center gap-2.5 rounded-md px-2 py-1.5 text-sm hover:bg-muted/60"
                        >
                          <Checkbox
                            checked={editVisitIds.includes(visit.id)}
                            onCheckedChange={() => toggleEditVisitId(visit.id)}
                          />
                          <span className="min-w-0 flex-1 truncate">
                            {visit.title}
                            {visit.pvNumber ? (
                              <span className="ml-1.5 text-xs text-muted-foreground">
                                · PV {visit.pvNumber}
                              </span>
                            ) : null}
                          </span>
                        </label>
                      ))}
                    </div>
                  )}
                </div>

                <div className="flex justify-end gap-2 border-t border-border/70 pt-3">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setEditTarget(null)}
                    disabled={savingEdit}
                  >
                    Cancelar
                  </Button>
                  <Button type="submit" disabled={savingEdit}>
                    {savingEdit ? 'Salvando...' : 'Salvar'}
                  </Button>
                </div>
              </form>
            </>
          ) : null}
        </DialogContent>
      </Dialog>

      <ConfirmDeleteDialog
        open={removeMemberDialog.open}
        onOpenChange={removeMemberDialog.handleOpenChange}
        title="Excluir cliente da empresa?"
        description={
          removeMemberDialog.target
            ? `"${removeMemberDialog.target.name}" (${removeMemberDialog.target.email}) perderá o acesso a esta empresa. A conta de login continua existindo.`
            : undefined
        }
        itemName={removeMemberDialog.target?.name}
        confirmLabel="Excluir"
        loading={removeMemberDialog.loading}
        onConfirm={() => void handleRemoveMember()}
      />
    </div>
  )
}
