import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { CargoSelectItems } from '@/features/users/CargoSelectItems'
import {
  ACCOUNT_TYPE_OPTIONS,
  accountTypeLabel,
  resolveDisplayedAccountType,
  type AccountType,
} from '@/lib/accountType'
import { mergeModulePermissions } from '@/lib/access'
import { CARGO_REGION_OPTIONS, formatMemberCargo } from '@/lib/cargo'
import { changeUserAccountType } from '@/services/accountType'
import { changeEmployeeCargo } from '@/services/employeeCargo'
import { updateUserModulePermissions } from '@/services/users'
import type {
  CargoRegion,
  EmployeeCargo,
  ModulePermissions,
  OrganizationMember,
  UserProfile,
} from '@/types'

const MODULE_OPTIONS = [
  ['visitors', 'Visitantes'],
  ['planning', 'Planejamento'],
  ['finance', 'Financeiro'],
  ['revenue', 'Gestão de Receitas'],
  ['reports', 'Relatórios'],
] as const

function memberInitials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase()
}

interface EditMemberDialogProps {
  member: OrganizationMember
  profile?: UserProfile
  canChangeType: boolean
  canChangeCargo: boolean
  canEditPermissions: boolean
  open: boolean
  onOpenChange: (open: boolean) => void
  onChanged: () => void
}

export function EditMemberDialog({
  member,
  profile,
  canChangeType,
  canChangeCargo,
  canEditPermissions,
  open,
  onOpenChange,
  onChanged,
}: EditMemberDialogProps) {
  const currentType = resolveDisplayedAccountType(profile?.role, member.orgRole)
  const [accountType, setAccountType] = useState<AccountType>(currentType)
  const [cargo, setCargo] = useState<EmployeeCargo | ''>(member.cargo ?? '')
  const [region, setRegion] = useState<CargoRegion | ''>(member.cargoRegion ?? '')
  const [permissions, setPermissions] = useState<ModulePermissions>(
    mergeModulePermissions(profile?.modulePermissions),
  )
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!open) return
    setAccountType(resolveDisplayedAccountType(profile?.role, member.orgRole))
    setCargo(member.cargo ?? '')
    setRegion(member.cargoRegion ?? '')
    setPermissions(mergeModulePermissions(profile?.modulePermissions))
  }, [open, member, profile])

  const currentCargoLabel = formatMemberCargo(member.cargo, member.cargoRegion)
  const nextCargoLabel = formatMemberCargo(
    cargo || undefined,
    cargo === 'analista' ? (region as CargoRegion) || undefined : undefined,
  )

  const typeDirty = canChangeType && accountType !== currentType
  const cargoDirty =
    canChangeCargo &&
    cargo !== '' &&
    (cargo !== (member.cargo ?? '') ||
      (cargo === 'analista'
        ? region !== (member.cargoRegion ?? '')
        : Boolean(member.cargoRegion)))
  const currentPerms = mergeModulePermissions(profile?.modulePermissions)
  const permissionsDirty =
    canEditPermissions &&
    MODULE_OPTIONS.some(([key]) => permissions[key] !== currentPerms[key])
  const dirty = typeDirty || cargoDirty || permissionsDirty

  const handleSave = async () => {
    if (!dirty) return
    if (canChangeCargo && cargo === 'analista' && !region) {
      toast.error('Selecione a região do analista.')
      return
    }
    setSaving(true)
    try {
      if (typeDirty) {
        await changeUserAccountType({
          uid: member.uid,
          accountType,
          orgId: member.orgId,
        })
      }
      if (cargoDirty && cargo) {
        await changeEmployeeCargo({
          orgId: member.orgId,
          uid: member.uid,
          cargo,
          cargoRegion: cargo === 'analista' ? (region as CargoRegion) : null,
        })
      }
      if (permissionsDirty) {
        await updateUserModulePermissions(member.uid, permissions)
      }
      toast.success(`Dados de ${member.name} atualizados.`)
      onOpenChange(false)
      onChanged()
    } catch (error) {
      console.error(error)
      const message =
        error instanceof Error && error.message
          ? error.message.replace(/^FirebaseError:\s*/i, '')
          : 'Não foi possível salvar as alterações.'
      toast.error(message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <div className="flex items-start gap-3">
            <Avatar className="h-12 w-12 shrink-0 ring-1 ring-border/60">
              {profile?.photoURL ? (
                <AvatarImage src={profile.photoURL} alt={`Foto de ${member.name}`} />
              ) : null}
              <AvatarFallback className="bg-primary/10 text-sm font-semibold text-primary">
                {memberInitials(member.name) || '?'}
              </AvatarFallback>
            </Avatar>
            <div className="min-w-0 space-y-1.5">
              <DialogTitle>Editar {member.name}</DialogTitle>
              <DialogDescription>
                {member.email}. Ajuste tipo, cargo e permissões de módulos neste mesmo painel.
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <div className="grid max-h-[70vh] gap-5 overflow-y-auto pr-1">
          {canChangeType ? (
            <div className="space-y-2">
              <Label htmlFor={`edit-type-${member.uid}`}>Tipo de conta</Label>
              <Select
                value={accountType}
                onValueChange={(value) => setAccountType(value as AccountType)}
                disabled={saving}
              >
                <SelectTrigger id={`edit-type-${member.uid}`}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {ACCOUNT_TYPE_OPTIONS.map((option) => (
                    <SelectItem key={option.value} value={option.value}>
                      {option.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {typeDirty ? (
                <p className="text-xs text-muted-foreground">
                  De {accountTypeLabel(currentType)} para {accountTypeLabel(accountType)}
                </p>
              ) : null}
            </div>
          ) : (
            <div className="space-y-1">
              <p className="text-sm font-medium">Tipo de conta</p>
              <p className="text-sm text-muted-foreground">{accountTypeLabel(currentType)}</p>
            </div>
          )}

          {canChangeCargo ? (
            <div className="space-y-2">
              <Label>Cargo</Label>
              <Select
                value={cargo || undefined}
                onValueChange={(value) => {
                  setCargo(value as EmployeeCargo)
                  if (value !== 'analista') setRegion('')
                }}
                disabled={saving}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Selecione o cargo" />
                </SelectTrigger>
                <SelectContent className="max-h-80">
                  <CargoSelectItems />
                </SelectContent>
              </Select>
              {cargo === 'analista' ? (
                <Select
                  value={region || undefined}
                  onValueChange={(value) => setRegion(value as CargoRegion)}
                  disabled={saving}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Região" />
                  </SelectTrigger>
                  <SelectContent>
                    {CARGO_REGION_OPTIONS.map((option) => (
                      <SelectItem key={option.value} value={option.value}>
                        {option.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : null}
              {cargoDirty ? (
                <p className="text-xs text-muted-foreground">
                  De {currentCargoLabel} para {nextCargoLabel}
                </p>
              ) : null}
            </div>
          ) : (
            <div className="space-y-1">
              <p className="text-sm font-medium">Cargo</p>
              <p className="text-sm text-muted-foreground">{currentCargoLabel}</p>
            </div>
          )}

          {canEditPermissions ? (
            <div className="space-y-3">
              <div>
                <p className="text-sm font-medium">Permissões por módulo</p>
                <p className="text-xs text-muted-foreground">
                  Gestão de Receitas fica desligada por padrão.
                </p>
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                {MODULE_OPTIONS.map(([key, label]) => (
                  <label key={key} className="flex w-fit items-center gap-2 text-sm">
                    <span>{label}</span>
                    <Switch
                      aria-label={`${label} para ${member.name}`}
                      checked={permissions[key]}
                      disabled={saving}
                      onCheckedChange={(checked) =>
                        setPermissions((prev) => ({ ...prev, [key]: checked }))
                      }
                    />
                  </label>
                ))}
              </div>
            </div>
          ) : null}
        </div>

        <div className="flex justify-end gap-2">
          <Button
            type="button"
            variant="outline"
            disabled={saving}
            onClick={() => onOpenChange(false)}
          >
            Cancelar
          </Button>
          <Button type="button" disabled={saving || !dirty} onClick={() => void handleSave()}>
            {saving ? 'Salvando…' : 'Salvar'}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
