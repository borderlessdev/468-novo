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
  ASSIGNABLE_ACCOUNT_TYPE_OPTIONS,
  accountTypeLabel,
  type AccountType,
} from '@/lib/accountType'
import { changeUserAccountType } from '@/services/accountType'

interface ChangeAccountTypeControlProps {
  uid: string
  name: string
  orgId?: string
  currentType: AccountType
  open: boolean
  onOpenChange: (open: boolean) => void
  onChanged: () => void
}

export function ChangeAccountTypeControl({
  uid,
  name,
  orgId,
  currentType,
  open,
  onOpenChange,
  onChanged,
}: ChangeAccountTypeControlProps) {
  const [selected, setSelected] = useState<AccountType>(currentType)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!open) return
    setSelected(currentType)
  }, [open, currentType])

  const confirmChange = async () => {
    if (selected === currentType) return
    setSaving(true)
    try {
      await changeUserAccountType({
        uid,
        accountType: selected,
        orgId,
      })
      toast.success(`Tipo de ${name} atualizado para ${accountTypeLabel(selected)}.`)
      onOpenChange(false)
      onChanged()
    } catch (error) {
      console.error(error)
      const message =
        error instanceof Error && error.message
          ? error.message.replace(/^FirebaseError:\s*/i, '')
          : 'Não foi possível alterar o tipo de usuário.'
      toast.error(message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Alterar tipo de usuário</DialogTitle>
          <DialogDescription>
            {name} está como {accountTypeLabel(currentType)}. A conta e os demais dados
            permanecem. Administrador master não fica vinculado a uma empresa. Se o acesso
            de master mudar, a pessoa precisa atualizar a página ou entrar de novo.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-4">
          <AppSelect
            value={selected}
            onValueChange={(value) => setSelected(value as AccountType)}
            disabled={saving}
            aria-label={`Tipo de ${name}`}
            placeholder="Selecione o tipo"
            emptyMessage="Nenhum tipo de conta disponível."
            options={ASSIGNABLE_ACCOUNT_TYPE_OPTIONS.map((option) => ({
              value: option.value,
              label: option.label,
            }))}
          />
          {selected !== currentType ? (
            <p className="text-xs text-muted-foreground">
              Novo tipo:{' '}
              <span className="font-medium text-foreground">{accountTypeLabel(selected)}</span>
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
              disabled={saving || selected === currentType}
              onClick={() => void confirmChange()}
            >
              {saving ? 'Salvando...' : 'Confirmar alteração'}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
