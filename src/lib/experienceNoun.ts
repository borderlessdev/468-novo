import type { ExperienceKindFilter } from '@/lib/orgModules'

/** Textos de painel que variam entre Visitas (feminino) e Eventos (masculino). */
export interface ExperienceNoun {
  one: string
  many: string
  One: string
  Many: string
  /** "Nenhuma visita" / "Nenhum evento". */
  none: string
  /** "Realizadas" / "Realizados". */
  Realized: string
}

export const VISIT_NOUN: ExperienceNoun = {
  one: 'visita',
  many: 'visitas',
  One: 'Visita',
  Many: 'Visitas',
  none: 'Nenhuma visita',
  Realized: 'Realizadas',
}

export const EVENT_NOUN: ExperienceNoun = {
  one: 'evento',
  many: 'eventos',
  One: 'Evento',
  Many: 'Eventos',
  none: 'Nenhum evento',
  Realized: 'Realizados',
}

/** Visitas e eventos juntos (aba "Período" de Experiências). */
export const EXPERIENCE_NOUN: ExperienceNoun = {
  one: 'experiência',
  many: 'experiências',
  One: 'Experiência',
  Many: 'Experiências',
  none: 'Nenhuma experiência',
  Realized: 'Realizadas',
}

export function experienceNoun(kind: ExperienceKindFilter): ExperienceNoun {
  return kind === 'eventos' ? EVENT_NOUN : VISIT_NOUN
}

/** Recorte dos números nos painéis: "Total de visitas do ciclo", "Nenhuma visita no ciclo". */
export interface ChartScope {
  of: string
  in: string
}

export const CYCLE_SCOPE: ChartScope = { of: 'do ciclo', in: 'no ciclo' }

export function countLabel(count: number, noun: ExperienceNoun): string {
  return `${count} ${count === 1 ? noun.one : noun.many}`
}
