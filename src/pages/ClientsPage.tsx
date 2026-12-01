import { useCallback, useEffect, useMemo, useState } from 'react'
import { Navigate } from 'react-router-dom'
import { toast } from 'sonner'
import { Contact, MoreVertical, Pencil, Search, Trash2 } from 'lucide-react'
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
import { Input } from '@/components/ui/input'
import { useAuth } from '@/contexts/AuthContext'
import { useOrg } from '@/contexts/OrgContext'
import { canManageOrgUsers } from '@/lib/access'
import { accountTypeLabel, resolveDisplayedAccountType } from '@/lib/accountType'
import { EditMemberDialog } from '@/features/users/EditMemberDialog'
import {
  cancelInvite,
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
import type { Invite, OrganizationMember, UserProfile } from '@/types'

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
  const { user, isPlatformAdmin } = useAuth()
  const { activeOrgId, activeOrg, isOrgAdmin } = useOrg()
  const canManage = canManageOrgUsers(isPlatformAdmin, isOrgAdmin)

  const [members, setMembers] = useState<OrganizationMember[]>([])
  const [pendingInvites, setPendingInvites] = useState<Invite[]>([])
  const [seatUsage, setSeatUsage] = useState({ members: 0, pending: 0 })
  const [users, setUsers] = useState<UserProfile[]>([])
  const [loading, setLoading] = useState(true)
  const [editTarget, setEditTarget] = useState<OrganizationMember | null>(null)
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
      toast.error('Não foi possível carregar os clientes')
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
      toast.success('Convite cancelado — vaga liberada')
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
        description="Gerencie os clientes com acesso à empresa. Novos convites de cliente saem do evento/visita."
      />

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
                const canEdit = isPlatformAdmin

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
          )}
        </CardContent>
      </Card>

      {editTarget ? (
        <EditMemberDialog
          member={editTarget}
          profile={profilesByUid.get(editTarget.uid)}
          canChangeType={isPlatformAdmin}
          canChangeCargo={false}
          canEditPermissions={false}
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
        title="Excluir cliente da empresa?"
        description={
          removeMemberDialog.target
            ? `"${removeMemberDialog.target.name}" (${removeMemberDialog.target.email}) perderá o acesso a esta empresa. A conta de login continua existindo.`
            : undefined
        }
        confirmLabel="Excluir"
        onConfirm={() => void handleRemoveMember()}
      />
    </div>
  )
}
