import { useEffect, useMemo } from 'react'
import { useOrg } from '@/contexts/OrgContext'
import type { Organization, OrganizationModules, Visit, VisitEventKind } from '@/types'
import { VISIT_EVENT_KINDS, VISIT_EXPERIENCE_KINDS } from '@/lib/visitEvent'

export type ExperienceKindFilter = 'visitas' | 'eventos'

export interface ResolvedOrgModules extends OrganizationModules {
  /** Visitas e Eventos contratados: mostra o seletor entre os dois. */
  both: boolean
}

export function resolveOrgModules(
  org?: Pick<Organization, 'enabledModules'> | null,
): ResolvedOrgModules {
  const visits = org?.enabledModules?.visits !== false
  const events = org?.enabledModules?.events !== false
  // Pasta sem nenhum módulo marcado volta ao padrão para não travar a navegação.
  if (!visits && !events) return { visits: true, events: true, both: true }
  return { visits, events, both: visits && events }
}

export function modulesLabel(org?: Pick<Organization, 'enabledModules'> | null): string {
  const modules = resolveOrgModules(org)
  if (modules.both) return 'Visitas + Eventos'
  return modules.visits ? 'Somente Visitas' : 'Somente Eventos'
}

/** Quando só um módulo está ativo, o tipo de experiência fica fixo nele. */
export function forcedExperienceKind(modules: ResolvedOrgModules): ExperienceKindFilter | null {
  if (modules.both) return null
  return modules.visits ? 'visitas' : 'eventos'
}

export function isEventKindEnabled(
  modules: ResolvedOrgModules,
  kind: VisitEventKind | undefined | null,
): boolean {
  return kind === 'evento' ? modules.events : modules.visits
}

export function isVisitEnabled(
  modules: ResolvedOrgModules,
  visit: Pick<Visit, 'eventKind'>,
): boolean {
  return isEventKindEnabled(modules, visit.eventKind)
}

export function enabledEventKinds(modules: ResolvedOrgModules): VisitEventKind[] {
  if (modules.both) return VISIT_EVENT_KINDS
  return modules.visits ? VISIT_EXPERIENCE_KINDS : ['evento']
}

export function useOrgModules(): ResolvedOrgModules {
  const { activeOrg } = useOrg()
  const visits = activeOrg?.enabledModules?.visits
  const events = activeOrg?.enabledModules?.events
  return useMemo(
    () =>
      resolveOrgModules(
        visits === undefined && events === undefined
          ? null
          : { enabledModules: { visits: visits !== false, events: events !== false } },
      ),
    [visits, events],
  )
}

/** Corrige o seletor Visitas/Eventos de uma tela quando a pasta só tem um módulo. */
export function useEnforcedExperienceKind(
  current: ExperienceKindFilter,
  setKind: (kind: ExperienceKindFilter) => void,
): ResolvedOrgModules {
  const modules = useOrgModules()
  const forced = forcedExperienceKind(modules)
  useEffect(() => {
    if (forced && current !== forced) setKind(forced)
  }, [current, forced, setKind])
  return modules
}
