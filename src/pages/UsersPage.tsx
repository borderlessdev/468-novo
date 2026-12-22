import { useCallback, useEffect, useMemo, useState } from 'react'
import { Navigate } from 'react-router-dom'
import { toast } from 'sonner'
import { Copy, MoreVertical, Pencil, Search, Trash2, UserPlus, Users } from 'lucide-react'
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
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { AppSelect } from '@/components/shared/AppSelect'
import {
  Select,
  SelectContent,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useAuth } from '@/contexts/AuthContext'
import { useOrg } from '@/contexts/OrgContext'
import { canManageOrgUsers } from '@/lib/access'
import {
  ACCOUNT_TYPES,
  accountTypeLabel,
  resolveDisplayedAccountType,
  type AccountType,
} from '@/lib/accountType'
import {
  CARGO_REGION_OPTIONS,
  cargoBadgeClassName,
  cargoDepth,
  cargoGroupLabel,
  cargoSortIndex,
  formatMemberCargo,
  isAnalystCargo,
  normalizeCargoInput,
} from '@/lib/cargo'
import { CargoSelectItems } from '@/features/users/CargoSelectItems'
import { EditMemberDialog } from '@/features/users/EditMemberDialog'
import { orgRoleLabel } from '@/lib/org'
import {
  createInvite,
  cancelInvite,
  excludeInvitesOfMembers,
  listPendingInvitesByOrg,
  subscribePendingInvitesByOrg,
} from '@/services/invites'
import {
  countOrganizationSeats,
  countPendingInvites,
  listOrganizationMembers,
  removeOrganizationMember,
  subscribeOrganizationMembers,
} from '@/services/organizations'
import { getUsersByIds, listUsers } from '@/services/users'
import type {
  CargoRegion,
  EmployeeCargo,
  Invite,
  InviteRole,
  OrganizationMember,
  UserProfile,
} from '@/types'

function inviteRoleLabel(role: InviteRole): string {
  switch (role) {
    case 'org_admin':
      return 'Admin da empresa'
    case 'team':
      return 'Funcionário'
    case 'client':
      return 'Cliente'
    default:
      return 'Usuário'
  }
}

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

export function UsersPage() {
  const { user, isPlatformAdmin } = useAuth()
  const { activeOrgId, activeOrg, isOrgAdmin } = useOrg()
  const canManage = canManageOrgUsers(isPlatformAdmin, isOrgAdmin)

  const [members, setMembers] = useState<OrganizationMember[]>([])
  const [pendingInvites, setPendingInvites] = useState<Invite[]>([])
  const [seatUsage, setSeatUsage] = useState({ members: 0, pending: 0 })
  const [users, setUsers] = useState<UserProfile[]>([])
  const [inviteOpen, setInviteOpen] = useState(false)
  const [inviteEmail, setInviteEmail] = useState('')
  const [inviteCargo, setInviteCargo] = useState<EmployeeCargo | ''>('')
  const [inviteCargoRegion, setInviteCargoRegion] = useState<CargoRegion | ''>('')
  const [inviting, setInviting] = useState(false)
  const [lastInvite, setLastInvite] = useState<{ id: string; link: string } | null>(null)
  const [loading, setLoading] = useState(true)
  const [editTarget, setEditTarget] = useState<OrganizationMember | null>(null)
  const [memberSearch, setMemberSearch] = useState('')
  const removeMemberDialog = useConfirmDelete<OrganizationMember>()

  const reload = useCallback(async () => {
    if (!activeOrgId || !canManage) return
    setLoading(true)
    try {
      const [memberList, invites, seats, pending] = await Promise.all([
        listOrganizationMembers(activeOrgId),
        listPendingInvitesByOrg(activeOrgId),
        countOrganizationSeats(activeOrgId),
        countPendingInvites(activeOrgId),
      ])
      setMembers(memberList)
      setPendingInvites(invites)
      setSeatUsage({ members: seats, pending })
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
      toast.error('Não foi possível carregar os usuários')
    } finally {
      setLoading(false)
    }
  }, [activeOrgId, canManage, isPlatformAdmin])

  useEffect(() => {
    void reload()
  }, [reload])

  useEffect(() => {
    if (!activeOrgId || !canManage) return
    const unsubscribeMembers = subscribeOrganizationMembers(
      activeOrgId,
      (nextMembers) => {
        setMembers(nextMembers)
        setSeatUsage((current) => ({
          ...current,
          members: nextMembers.filter((member) => member.orgRole !== 'client').length,
        }))
      },
      (error) => console.error('Não foi possível acompanhar os membros', error),
    )
    const unsubscribeInvites = subscribePendingInvitesByOrg(
      activeOrgId,
      (nextInvites) => {
        setPendingInvites(nextInvites)
        setSeatUsage((current) => ({
          ...current,
          pending: nextInvites.filter((invite) => invite.role !== 'client').length,
        }))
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
    setInviteCargo('')
    setInviteCargoRegion('')
  }

  const handleInvite = async () => {
    if (!user || !activeOrgId || !inviteEmail.trim()) return
    const cargoResult = normalizeCargoInput(inviteCargo, inviteCargoRegion)
    if ('error' in cargoResult) {
      toast.error(cargoResult.error)
      return
    }
    setInviting(true)
    try {
      const created = await createInvite({
        email: inviteEmail,
        role: 'team',
        createdBy: user.uid,
        orgId: activeOrgId,
        cargo: cargoResult.cargo,
        cargoRegion: cargoResult.cargoRegion ?? undefined,
      })
      setLastInvite({ id: created.id, link: created.link })
      resetInviteForm()
      toast.success(
        created.emailSent
          ? `Convite enviado por e-mail para ${created.email}`
          : created.emailError
            ? `Convite criado. E-mail: ${created.emailError}. Copie o link abaixo.`
            : 'Convite criado, mas o e-mail não foi enviado — copie o link abaixo',
      )
      void reload()
    } catch (error) {
      console.error(error)
      toast.error(error instanceof Error ? error.message : 'Não foi possível convidar')
    } finally {
      setInviting(false)
    }
  }

  const canChangeCargo = (member: OrganizationMember) => {
    if (isPlatformAdmin) return true
    if (!isOrgAdmin) return false
    // Cargo/posição do admin da empresa: só o Master altera.
    if (member.orgRole === 'org_admin') return false
    return true
  }

  const handleCancelInvite = async (inviteId: string) => {
    try {
      await cancelInvite(inviteId)
      toast.success('Convite cancelado — vaga liberada')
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
    // Admin da empresa: exclui funcionários (equipe/usuário/cliente), não outros admins
    return member.orgRole !== 'org_admin'
  }

  const profilesByUid = useMemo(
    () => new Map(users.map((profile) => [profile.uid, profile])),
    [users],
  )

  const memberAccountType = useCallback(
    (member: OrganizationMember): AccountType =>
      resolveDisplayedAccountType(profilesByUid.get(member.uid)?.role, member.orgRole),
    [profilesByUid],
  )

  const staffMembers = useMemo(
    () =>
      members.filter((member) => {
        if (member.orgRole === 'client') return false
        return memberAccountType(member) !== 'client'
      }),
    [memberAccountType, members],
  )

  const staffInvites = useMemo(
    () =>
      excludeInvitesOfMembers(pendingInvites, members).filter(
        (invite) => invite.role !== 'client',
      ),
    [members, pendingInvites],
  )

  const filteredMembers = useMemo(() => {
    const q = memberSearch.trim().toLowerCase()
    const list = q
      ? staffMembers.filter((member) => {
          const cargoText = formatMemberCargo(member.cargo, member.cargoRegion).toLowerCase()
          const typeText = accountTypeLabel(memberAccountType(member)).toLowerCase()
          const roleText = (
            member.orgRole === 'team' ? 'Funcionário' : orgRoleLabel(member.orgRole)
          ).toLowerCase()
          const groupText = cargoGroupLabel(member.cargo).toLowerCase()
          return (
            member.name.toLowerCase().includes(q) ||
            member.email.toLowerCase().includes(q) ||
            cargoText.includes(q) ||
            typeText.includes(q) ||
            roleText.includes(q) ||
            groupText.includes(q) ||
            (member.department?.toLowerCase().includes(q) ?? false)
          )
        })
      : staffMembers

    return [...list].sort((a, b) => {
      const typeDiff =
        ACCOUNT_TYPES.indexOf(memberAccountType(a)) -
        ACCOUNT_TYPES.indexOf(memberAccountType(b))
      if (typeDiff !== 0) return typeDiff
      const cargoDiff = cargoSortIndex(a.cargo) - cargoSortIndex(b.cargo)
      if (cargoDiff !== 0) return cargoDiff
      return a.name.localeCompare(b.name, 'pt-BR', { sensitivity: 'base' })
    })
  }, [memberAccountType, memberSearch, staffMembers])

  const membersByAccountType = useMemo(() => {
    const buckets = new Map<AccountType, OrganizationMember[]>()
    for (const type of ACCOUNT_TYPES) {
      if (type === 'client') continue
      buckets.set(type, [])
    }
    for (const member of filteredMembers) {
      const type = memberAccountType(member)
      if (type === 'client') continue
      buckets.get(type)!.push(member)
    }
    return ACCOUNT_TYPES.filter((type) => type !== 'client').map((type) => ({
      type,
      label: accountTypeLabel(type),
      members: buckets.get(type) ?? [],
    })).filter((section) => section.members.length > 0)
  }, [filteredMembers, memberAccountType])

  const handleRemoveMember = async () => {
    await removeMemberDialog.confirm(async (member) => {
      try {
        await removeOrganizationMember(member.orgId, member.uid)
        toast.success(
          member.orgRole === 'team'
            ? 'Funcionário excluído da empresa'
            : 'Usuário excluído da empresa',
        )
        await reload()
      } catch (error) {
        console.error(error)
        toast.error(
          error instanceof Error ? error.message : 'Não foi possível excluir o usuário',
        )
        throw error
      }
    })
  }

  const openInviteModal = () => {
    setLastInvite(null)
    resetInviteForm()
    setInviteOpen(true)
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Funcionários"
        description={
          isPlatformAdmin
            ? 'Convide funcionários, altere cargos e o tipo de conta. Só você altera o cargo do admin da empresa.'
            : 'Convide funcionários com cargo do organograma. Você altera cargos dos funcionários; o seu cargo só o Admin Master altera.'
        }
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
            setLastInvite(null)
            resetInviteForm()
          }
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Criar convite</DialogTitle>
            <DialogDescription>
              {lastInvite
                ? 'Convite pronto. Enviamos o e-mail quando possível — copie o link se precisar reenviar.'
                : activeOrg
                  ? `${seatUsage.members + seatUsage.pending}/${activeOrg.maxUsers} acessos da equipe em uso (${seatUsage.members} ativos, ${seatUsage.pending} pendentes). Clientes não entram neste limite.`
                  : 'Isto cria um usuário da empresa, não um visitante do CRM.'}
            </DialogDescription>
          </DialogHeader>
          {lastInvite ? (
            <div className="grid gap-4">
              <div className="space-y-2 rounded-lg border bg-muted/40 p-3" role="status">
                <Label htmlFor="users-invite-link">Link do convite</Label>
                <Input
                  id="users-invite-link"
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
              <div className="flex justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setLastInvite(null)
                    resetInviteForm()
                  }}
                >
                  Novo convite
                </Button>
                <Button type="button" onClick={() => setInviteOpen(false)}>
                  Fechar
                </Button>
              </div>
            </div>
          ) : (
            <form
              className="grid gap-4"
              onSubmit={(event) => {
                event.preventDefault()
                void handleInvite()
              }}
            >
              <div className="space-y-2">
                <Label htmlFor="users-invite-email">E-mail *</Label>
                <Input
                  id="users-invite-email"
                  type="email"
                  required
                  autoComplete="email"
                  autoFocus
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  placeholder="funcionario@empresa.com"
                />
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="users-invite-cargo">Cargo *</Label>
                  <Select
                    value={inviteCargo || undefined}
                    onValueChange={(v) => {
                      setInviteCargo(v as EmployeeCargo)
                      if (!isAnalystCargo(v)) setInviteCargoRegion('')
                    }}
                  >
                    <SelectTrigger id="users-invite-cargo">
                      <SelectValue placeholder="Selecione o cargo" />
                    </SelectTrigger>
                    <SelectContent className="max-h-80">
                      <CargoSelectItems />
                    </SelectContent>
                  </Select>
                  <p className="text-xs text-muted-foreground">
                    Perfil fixo: funcionário. Clientes entram pelo convite na visita.
                  </p>
                </div>
                {isAnalystCargo(inviteCargo) ? (
                  <div className="space-y-2">
                    <Label htmlFor="users-invite-region">Região *</Label>
                    <AppSelect
                      id="users-invite-region"
                      value={inviteCargoRegion || undefined}
                      onValueChange={(v) => setInviteCargoRegion(v as CargoRegion)}
                      placeholder="MA/PA, MG ou RS"
                      emptyMessage="Nenhuma região disponível."
                      options={CARGO_REGION_OPTIONS.map((option) => ({
                        value: option.value,
                        label: option.label,
                      }))}
                    />
                  </div>
                ) : null}
              </div>
              {atCapacity ? (
                <p className="text-xs text-destructive">
                  Limite de acessos atingido. Peça ao Admin Master para aumentar o limite.
                </p>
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
                    !inviteCargo ||
                    (isAnalystCargo(inviteCargo) && !inviteCargoRegion) ||
                    atCapacity
                  }
                >
                  {inviting ? 'Enviando...' : 'Enviar convite'}
                </Button>
              </div>
            </form>
          )}
        </DialogContent>
      </Dialog>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Users className="size-5" />
            Funcionários da empresa
          </CardTitle>
          {activeOrg ? (
            <CardDescription>
              {seatUsage.members + seatUsage.pending}/{activeOrg.maxUsers} acessos da equipe (
              {seatUsage.members} ativos, {seatUsage.pending} pendentes). Clientes não entram neste
              limite.
            </CardDescription>
          ) : null}
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              className="pl-9"
              placeholder="Buscar por nome, e-mail ou cargo"
              value={memberSearch}
              onChange={(event) => setMemberSearch(event.target.value)}
              aria-label="Buscar funcionários"
            />
          </div>

          {staffInvites.length > 0 ? (
            <div className="space-y-2">
              <p className="text-xs font-medium text-muted-foreground">
                Convites pendentes
              </p>
              {staffInvites.map((invite) => (
                <div
                  key={invite.id}
                  className="flex flex-col gap-2 rounded-lg border border-dashed p-3 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="flex min-w-0 flex-wrap items-center gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-medium">{invite.email}</p>
                      <p className="text-xs text-muted-foreground">
                        {inviteRoleLabel(invite.role)}
                        {' · '}
                        aguardando aceite
                      </p>
                    </div>
                    {invite.cargo ? (
                      <Badge className={cargoBadgeClassName(invite.cargo)}>
                        {formatMemberCargo(invite.cargo, invite.cargoRegion)}
                      </Badge>
                    ) : null}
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
          ) : staffMembers.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nenhum funcionário ainda.</p>
          ) : filteredMembers.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Nenhum funcionário encontrado para “{memberSearch.trim()}”.
            </p>
          ) : (
            <div
              className={
                staffInvites.length > 0 ? 'space-y-1 border-t pt-4' : 'space-y-1'
              }
            >
              {membersByAccountType.map((section, sectionIndex) => (
                <div key={section.type} className="space-y-2">
                  {sectionIndex > 0 ? (
                    <div className="my-3 h-px bg-border" aria-hidden />
                  ) : null}
                  <p className="px-1 text-xs font-semibold text-muted-foreground">
                    {section.label}
                  </p>
                  {section.members.map((member) => {
                    const isSelf = user?.uid === member.uid
                    const showDelete = canDeleteMember(member)
                    const profile = profilesByUid.get(member.uid)
                    const depth = cargoDepth(member.cargo)
                    const roleText =
                      member.orgRole === 'team'
                        ? 'Funcionário'
                        : orgRoleLabel(member.orgRole)
                    const cargoText =
                      !member.cargo && member.department
                        ? member.department
                        : formatMemberCargo(member.cargo, member.cargoRegion)
                    const cargoDisplay =
                      depth > 0 ? `↳ ${cargoText}` : cargoText
                    const canEditPermissions =
                      isPlatformAdmin &&
                      (profile?.role === 'team' ||
                        profile?.role === 'user' ||
                        member.orgRole === 'team' ||
                        member.orgRole === 'user')
                    const canEdit =
                      isPlatformAdmin || canChangeCargo(member) || canEditPermissions

                    return (
                      <div
                        key={member.id}
                        className="flex items-center justify-between gap-3 rounded-lg border p-3"
                        style={
                          depth > 0
                            ? { marginLeft: `${depth * 0.75}rem` }
                            : undefined
                        }
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <MemberPhoto photoURL={profile?.photoURL} name={member.name} />
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <p className="truncate text-sm font-medium">{member.name}</p>
                              {isSelf ? <Badge variant="secondary">Você</Badge> : null}
                              <Badge
                                className={cargoBadgeClassName(member.cargo)}
                                title={cargoText}
                              >
                                {cargoDisplay}
                              </Badge>
                            </div>
                            <p className="truncate text-xs text-muted-foreground">
                              {member.email}
                              {' · '}
                              {roleText}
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
                                    window.setTimeout(() => setEditTarget(member), 0)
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
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {editTarget ? (
        <EditMemberDialog
          member={editTarget}
          profile={profilesByUid.get(editTarget.uid)}
          canChangeType={isPlatformAdmin}
          canChangeCargo={canChangeCargo(editTarget)}
          canEditPermissions={
            isPlatformAdmin &&
            (profilesByUid.get(editTarget.uid)?.role === 'team' ||
              profilesByUid.get(editTarget.uid)?.role === 'user' ||
              editTarget.orgRole === 'team' ||
              editTarget.orgRole === 'user')
          }
          open={Boolean(editTarget)}
          onOpenChange={(open) => {
            if (!open) setEditTarget(null)
          }}
          onChanged={() => void reload()}
        />
      ) : null}

      <ConfirmDeleteDialog
        open={removeMemberDialog.open}
        onOpenChange={removeMemberDialog.handleOpenChange}
        title={
          removeMemberDialog.target?.orgRole === 'team'
            ? 'Excluir funcionário da empresa?'
            : 'Excluir usuário da empresa?'
        }
        description={
          removeMemberDialog.target
            ? `"${removeMemberDialog.target.name}" (${removeMemberDialog.target.email}) perderá o acesso a esta empresa. A conta de login continua existindo.`
            : undefined
        }
        itemName={removeMemberDialog.target?.name}
        confirmLabel="Excluir"
        loading={removeMemberDialog.loading}
        onConfirm={handleRemoveMember}
      />
    </div>
  )
}
