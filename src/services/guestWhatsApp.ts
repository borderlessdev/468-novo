import { httpsCallable } from 'firebase/functions'
import { functions } from '@/lib/firebase'
import type { VisitVisitorWhatsAppStatus } from '@/types'

export interface SendGuestWhatsAppSingleResult {
  status: VisitVisitorWhatsAppStatus
  detail?: string
  messageId?: string
}

export interface SendGuestWhatsAppBulkResult {
  sent: number
  skippedNoPhone: number
  skippedNoProvider: number
  failed: number
}

export async function sendGuestInviteWhatsAppSingle(
  visitVisitorId: string,
): Promise<SendGuestWhatsAppSingleResult> {
  const fn = httpsCallable<
    { visitVisitorId: string },
    SendGuestWhatsAppSingleResult
  >(functions, 'sendGuestInviteWhatsApp')
  const { data } = await fn({ visitVisitorId })
  return data
}

export async function sendGuestInviteWhatsAppBulk(
  visitId: string,
  onlyPending = true,
): Promise<SendGuestWhatsAppBulkResult> {
  const fn = httpsCallable<
    { visitId: string; onlyPending: boolean },
    SendGuestWhatsAppBulkResult
  >(functions, 'sendGuestInviteWhatsApp')
  const { data } = await fn({ visitId, onlyPending })
  return data
}
