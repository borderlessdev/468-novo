import { Gift } from 'lucide-react'
import { sortGiftsByDate } from '@/features/visitors/giftHistory'
import { cn, formatDate } from '@/lib/utils'
import type { VisitorGift } from '@/types'

/** Brindes já entregues ao visitante, só leitura. */
export function GiftHistoryList({
  gifts,
  highlightVisitId,
  className,
}: {
  gifts: VisitorGift[] | undefined
  /** Marca os brindes desta visita como "Nesta visita". */
  highlightVisitId?: string
  className?: string
}) {
  const sorted = sortGiftsByDate(gifts)

  return (
    <div className={cn('rounded-lg border bg-muted/30 px-3 py-2', className)}>
      <p className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
        <Gift className="h-3.5 w-3.5" />
        Brindes já recebidos{sorted.length > 0 ? ` (${sorted.length})` : ''}
      </p>
      {sorted.length === 0 ? (
        <p className="mt-1 text-xs text-muted-foreground">Nenhum brinde recebido.</p>
      ) : (
        <ul className="mt-1.5 max-h-48 divide-y overflow-y-auto text-xs">
          {sorted.map((gift, index) => (
            <li key={index} className="flex items-start justify-between gap-3 py-1.5">
              <div className="min-w-0">
                <p className="font-medium text-foreground">
                  {gift.quantity && gift.quantity > 1 ? `${gift.quantity}× ` : ''}
                  {gift.name}
                  {highlightVisitId && gift.visitId === highlightVisitId ? (
                    <span className="ml-1.5 rounded bg-primary/10 px-1.5 py-0.5 text-[10px] font-medium text-primary">
                      Nesta visita
                    </span>
                  ) : null}
                </p>
                <p className="truncate text-muted-foreground">
                  {gift.visitTitle || 'Sem visita vinculada'}
                  {gift.notes ? ` · ${gift.notes}` : ''}
                </p>
              </div>
              <span className="shrink-0 tabular-nums text-muted-foreground">
                {gift.givenAt ? formatDate(gift.givenAt) : 'Sem data'}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
