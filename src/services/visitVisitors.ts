import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  serverTimestamp,
} from 'firebase/firestore'
import { db } from '@/lib/firebase'
import { getVisitChildDocs } from '@/lib/firestore-visit-query'
import { listVisits } from '@/services/visits'
import type { UserRole, VisitVisitor } from '@/types'

const col = collection(db, 'visitVisitors')

export async function listVisitVisitors(
  visitId: string,
  ownerId?: string,
  isAdmin?: boolean,
): Promise<VisitVisitor[]> {
  return getVisitChildDocs(col, visitId, ownerId, isAdmin, (d) => {
    const data = d.data()
    return {
      id: d.id,
      visitId: String(data.visitId),
      visitorId: String(data.visitorId),
      ownerId: String(data.ownerId),
      registrationStatus:
        data.registrationStatus === 'pending_review' ||
        data.registrationStatus === 'approved_pending_confirmation' ||
        data.registrationStatus === 'confirmed' ||
        data.registrationStatus === 'rejected'
          ? data.registrationStatus
          : undefined,
      registrationDate: data.registrationDate ? String(data.registrationDate) : undefined,
      registrationLinkId: data.registrationLinkId ? String(data.registrationLinkId) : undefined,
      rsvpStatus:
        data.rsvpStatus === 'pending' ||
        data.rsvpStatus === 'confirmed' ||
        data.rsvpStatus === 'declined'
          ? data.rsvpStatus
          : undefined,
      rsvpRespondedAt: data.rsvpRespondedAt ? String(data.rsvpRespondedAt) : undefined,
      rsvpVia:
        data.rsvpVia === 'whatsapp' || data.rsvpVia === 'portal'
          ? data.rsvpVia
          : undefined,
      whatsappSendStatus:
        data.whatsappSendStatus === 'sent' ||
        data.whatsappSendStatus === 'skipped_no_phone' ||
        data.whatsappSendStatus === 'skipped_no_provider' ||
        data.whatsappSendStatus === 'error'
          ? data.whatsappSendStatus
          : undefined,
      whatsappSentAt: data.whatsappSentAt ? String(data.whatsappSentAt) : undefined,
      whatsappMessageId: data.whatsappMessageId ? String(data.whatsappMessageId) : undefined,
      whatsappError: data.whatsappError ? String(data.whatsappError) : undefined,
      whatsappPhoneE164: data.whatsappPhoneE164 ? String(data.whatsappPhoneE164) : undefined,
      createdAt: data.createdAt,
    }
  })
}

export async function linkVisitorToVisit(
  ownerId: string,
  visitId: string,
  visitorId: string,
): Promise<string> {
  const existing = await listVisitVisitors(visitId, ownerId, false)
  if (existing.some((item) => item.visitorId === visitorId)) {
    return existing.find((item) => item.visitorId === visitorId)!.id
  }
  const ref = await addDoc(col, {
    visitId,
    visitorId,
    ownerId,
    createdAt: serverTimestamp(),
  })
  return ref.id
}

export async function listVisitIdsForVisitor(
  visitorId: string,
  orgId: string,
  ownerId: string,
  isPlatformAdmin: boolean,
  role: UserRole = 'user',
): Promise<string[]> {
  const visits = await listVisits(orgId, ownerId, isPlatformAdmin, role)
  const visitIds: string[] = []

  await Promise.all(
    visits.map(async (visit) => {
      const links = await listVisitVisitors(visit.id, visit.ownerId, isPlatformAdmin)
      if (links.some((link) => link.visitorId === visitorId)) {
        visitIds.push(visit.id)
      }
    }),
  )

  return visitIds
}

export async function unlinkVisitVisitor(id: string): Promise<void> {
  await deleteDoc(doc(col, id))
}
