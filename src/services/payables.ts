import { httpsCallable } from 'firebase/functions'
import { functions } from '@/lib/firebase'
import type { FinanceItem } from '@/types'

const callMarkFinanceItemPaid = httpsCallable<
  { financeItemId: string; paid: boolean },
  { ok: true }
>(functions, 'markFinanceItemPaid')

export async function markFinanceItemPaid(financeItemId: string, paid = true): Promise<void> {
  await callMarkFinanceItemPaid({ financeItemId, paid })
}

export type PayableStatus = 'ready' | 'awaiting_nf' | 'paid'

export function payableStatus(item: FinanceItem): PayableStatus {
  if (item.nfPaid === true) return 'paid'
  if (item.nfReceived) return 'ready'
  return 'awaiting_nf'
}

/** Itens que viram conta a pagar: não recusados e com valor ou vencimento de NF. */
export function isPayable(item: FinanceItem): boolean {
  if (item.isDeleted || item.approvalStatus === 'rejected') return false
  return payableAmount(item) > 0 || Boolean(item.nfDueDate)
}

export function payableAmount(item: FinanceItem): number {
  if (item.actualValue != null && item.actualValue > 0) return item.actualValue
  return item.serviceValue ?? 0
}

export function payableInvoice(item: FinanceItem): { name: string; storagePath: string } | null {
  if (item.invoiceAttachment?.storagePath) return item.invoiceAttachment
  if (item.attachmentPath) {
    return { name: item.attachmentName ?? 'NF', storagePath: item.attachmentPath }
  }
  return null
}
