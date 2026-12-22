import { httpsCallable } from 'firebase/functions'
import { functions } from '@/lib/firebase'

export interface ClientDashboardSummary {
  contractTotal: number
  spendTotal: number
  visitorCount: number
}

const callGetClientDashboardSummary = httpsCallable<
  { orgId: string; visitIds: string[] },
  ClientDashboardSummary
>(functions, 'getClientDashboardSummary')

export async function getClientDashboardSummary(
  orgId: string,
  visitIds: string[],
): Promise<ClientDashboardSummary> {
  const { data } = await callGetClientDashboardSummary({ orgId, visitIds })
  return data
}
