import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { AppSelect } from '@/components/shared/AppSelect'
import {
  Select,
  SelectContent,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { CargoSelectItems } from '@/features/users/CargoSelectItems'
import { CARGO_REGION_OPTIONS, formatMemberCargo, isAnalystCargo } from '@/lib/cargo'
import { changeEmployeeCargo } from '@/services/employeeCargo'
import type { CargoRegion, EmployeeCargo } from '@/types'

interface ChangeCargoControlProps {
  uid: string
  name: string
  orgId: string
  currentCargo?: EmployeeCargo
  currentRegion?: CargoRegion
  open: boolean
  onOpenChange: (open: boolean) => void
  onChanged: () => void
}

export function ChangeCargoControl({
  uid,
  name,
  orgId,
  currentCargo,
  currentRegion,
  open,
  onOpenChange,
  onChanged,
}: ChangeCargoControlProps) {
  const [cargo, setCargo] = useState<EmployeeCargo | ''>(currentCargo ?? '')
  const [region, setRegion] = useState<CargoRegion | ''>(currentRegion ?? '')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!open) return
    setCargo(currentCargo ?? '')
    setRegion(currentRegion ?? '')
  }, [open, currentCargo, currentRegion])

  const dirty =
    cargo !== '' &&
    (cargo !== (currentCargo ?? '') ||
      (isAnalystCargo(cargo)
        ? region !== (currentRegion ?? '')
        : Boolean(currentRegion)))

  const nextLabel = formatMemberCargo(
    cargo || undefined,
    isAnalystCargo(cargo) ? (region as CargoRegion) || undefined : undefined,
  )
  const currentLabel = formatMemberCargo(currentCargo, currentRegion)

  const confirmChange = async () => {
    if (!cargo) return
    if (isAnalystCargo(cargo) && !region) {
      toast.error('Selecione a região do analista.')
      return
    }
    setSaving(true)
    try {
      await changeEmployeeCargo({
        orgId,
        uid,
        cargo,
        cargoRegion: isAnalystCargo(cargo) ? (region as CargoRegion) : null,
      })
      toast.success(
        `Cargo de ${name} atualizado para ${formatMemberCargo(
          cargo,
          isAnalystCargo(cargo) ? (region as CargoRegion) : null,
        )}.`,
      )
      onOpenChange(false)
      onChanged()
    } catch (error) {
      console.error(error)
      const message =
        error instanceof Error && error.message
          ? error.message.replace(/^FirebaseError:\s*/i, '')
          : 'Não foi possível alterar o cargo.'
      toast.error(message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Alterar cargo</DialogTitle>
          <DialogDescription>
            {name} está como {currentLabel}. O tipo de conta e as permissões da empresa não
            mudam — só o cargo do organograma.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-4">
          <Select
            value={cargo || undefined}
            onValueChange={(value) => {
              setCargo(value as EmployeeCargo)
              if (!isAnalystCargo(value)) setRegion('')
            }}
            disabled={saving}
          >
            <SelectTrigger aria-label={`Cargo de ${name}`}>
              <SelectValue placeholder="Selecione o cargo" />
            </SelectTrigger>
            <SelectContent className="max-h-80">
              <CargoSelectItems />
            </SelectContent>
          </Select>
          {isAnalystCargo(cargo) ? (
            <AppSelect
              value={region || undefined}
              onValueChange={(value) => setRegion(value as CargoRegion)}
              disabled={saving}
              aria-label={`Região de ${name}`}
              placeholder="Selecione a região"
              emptyMessage="Nenhuma região disponível."
              options={CARGO_REGION_OPTIONS.map((option) => ({
                value: option.value,
                label: option.label,
              }))}
            />
          ) : null}
          {dirty ? (
            <p className="text-xs text-muted-foreground">
              Novo cargo: <span className="font-medium text-foreground">{nextLabel}</span>
            </p>
          ) : null}
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={saving}
              onClick={() => onOpenChange(false)}
            >
              Cancelar
            </Button>
            <Button
              type="button"
              disabled={saving || !dirty || (isAnalystCargo(cargo) && !region)}
              onClick={() => void confirmChange()}
            >
              {saving ? 'Salvando...' : 'Confirmar'}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
