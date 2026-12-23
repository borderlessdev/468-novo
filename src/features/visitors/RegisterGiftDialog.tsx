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
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { describeGifts, findSameGift } from '@/features/visitors/giftHistory'
import { GiftHistoryList } from '@/features/visitors/GiftHistoryList'
import { parseOptionalNumber } from '@/lib/validations'
import { updateVisitor } from '@/services/visitors'
import type { Visitor, VisitorGift } from '@/types'

interface RegisterGiftDialogProps {
  visitor: Visitor | null
  visit: { id: string; title: string }
  onOpenChange: (open: boolean) => void
  onSaved: (visitorId: string, gifts: VisitorGift[]) => void
}

export function RegisterGiftDialog({
  visitor,
  visit,
  onOpenChange,
  onSaved,
}: RegisterGiftDialogProps) {
  const [name, setName] = useState('')
  const [quantity, setQuantity] = useState('1')
  const [notes, setNotes] = useState('')
  const [givenAt, setGivenAt] = useState('')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!visitor) return
    setName('')
    setQuantity('1')
    setNotes('')
    setGivenAt(new Date().toISOString().slice(0, 10))
  }, [visitor])

  const repeated = findSameGift(visitor?.gifts, name)

  const handleSave = async () => {
    if (!visitor || !name.trim()) return
    setSaving(true)
    const gifts: VisitorGift[] = [
      ...(visitor.gifts ?? []),
      {
        name: name.trim(),
        quantity: parseOptionalNumber(quantity),
        notes: notes.trim() || undefined,
        visitId: visit.id,
        visitTitle: visit.title,
        givenAt: givenAt || undefined,
      },
    ]
    try {
      await updateVisitor(visitor.id, { gifts })
      onSaved(visitor.id, gifts)
      toast.success('Brinde registrado')
      onOpenChange(false)
    } catch (error) {
      console.error(error)
      toast.error('Não foi possível registrar o brinde')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={Boolean(visitor)} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Brinde para {visitor?.name}</DialogTitle>
          <DialogDescription>
            Registra a entrega nesta visita e mantém o histórico do visitante.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3 text-sm">
          <GiftHistoryList gifts={visitor?.gifts} highlightVisitId={visit.id} />

          <div className="space-y-1.5">
            <Label>Brinde *</Label>
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex.: kit café" />
            {repeated.length > 0 ? (
              <p className="text-xs text-amber-700 dark:text-amber-400">
                Atenção: já recebeu este brinde — {describeGifts(repeated)}
              </p>
            ) : null}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1.5">
              <Label>Quantidade</Label>
              <Input value={quantity} inputMode="numeric" onChange={(e) => setQuantity(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label>Data da entrega</Label>
              <Input type="date" value={givenAt} onChange={(e) => setGivenAt(e.target.value)} />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label>Observações</Label>
            <Input value={notes} onChange={(e) => setNotes(e.target.value)} />
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button disabled={saving || !name.trim()} onClick={() => void handleSave()}>
            {saving ? 'Salvando…' : 'Registrar'}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
