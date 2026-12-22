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

export function experienceNoun(kind: ExperienceKindFilter): ExperienceNoun {
  return kind === 'eventos' ? EVENT_NOUN : VISIT_NOUN
}

export function countLabel(count: number, noun: ExperienceNoun): string {
  return `${count} ${count === 1 ? noun.one : noun.many}`
}
