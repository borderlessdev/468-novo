/** Públicos pré-definidos da visita VIP (cadastro + filtros). */
export const VALE_AUDIENCES = [
  'Institucional',
  'Comercial',
  'Investidores',
  'Governamental',
  'Imprensa',
  'Influenciadores',
  'Comunidade',
  'Executivos',
  'Parceiros',
  'Academia',
] as const

export type ValeAudience = (typeof VALE_AUDIENCES)[number]

export function isValeAudience(value: unknown): value is ValeAudience {
  return typeof value === 'string' && (VALE_AUDIENCES as readonly string[]).includes(value)
}
