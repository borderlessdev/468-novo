import type { CargoRegion, EmployeeCargo } from '@/types'

export const EMPLOYEE_CARGOS: readonly EmployeeCargo[] = [
  'ceo',
  'gestao_eventos',
  'gestao_midias',
  'criativos',
  'gestao_pessoas',
  'coordenadora_visitas',
  'co_coordenadora_visitas',
  'adm',
  'nact',
  'finan',
  'analista',
  'analista_pleno',
  'analista_senior',
  'analista_master',
] as const

const ANALYST_CARGOS: readonly EmployeeCargo[] = [
  'analista',
  'analista_pleno',
  'analista_senior',
  'analista_master',
]

/** Analistas (todos os níveis) exigem região. */
export function isAnalystCargo(cargo: EmployeeCargo | string | undefined | null): boolean {
  return typeof cargo === 'string' && (ANALYST_CARGOS as readonly string[]).includes(cargo)
}

export const CARGO_REGIONS: readonly CargoRegion[] = ['ma_pa', 'mg', 'rs'] as const

export type EmployeeCargoOption = {
  value: EmployeeCargo
  label: string
  /** Nível visual na árvore (0 = raiz do grupo). */
  depth: number
}

export type EmployeeCargoGroup = {
  label: string
  options: EmployeeCargoOption[]
}

/** Organograma: grupos e indentação para selects. */
export const EMPLOYEE_CARGO_GROUPS: EmployeeCargoGroup[] = [
  {
    label: 'Direção',
    options: [{ value: 'ceo', label: 'CEO', depth: 0 }],
  },
  {
    label: 'Gestões',
    options: [
      { value: 'gestao_eventos', label: 'Gestão de Eventos', depth: 0 },
      { value: 'gestao_midias', label: 'Gestão de Mídias', depth: 0 },
      { value: 'criativos', label: 'Criativos', depth: 1 },
      { value: 'gestao_pessoas', label: 'Gestão de Pessoas', depth: 0 },
    ],
  },
  {
    label: 'Programa de Visitas',
    options: [
      { value: 'coordenadora_visitas', label: 'Coordenadora Programa de Visitas', depth: 0 },
      { value: 'co_coordenadora_visitas', label: 'Co-coordenadora Programa de Visitas', depth: 1 },
      { value: 'adm', label: 'ADM', depth: 1 },
      { value: 'nact', label: 'NACT', depth: 1 },
      { value: 'finan', label: 'FINAN', depth: 1 },
      { value: 'analista', label: 'Analista', depth: 1 },
      { value: 'analista_pleno', label: 'Analista Pleno', depth: 1 },
      { value: 'analista_senior', label: 'Analista Sênior', depth: 1 },
      { value: 'analista_master', label: 'Analista Master', depth: 1 },
    ],
  },
]

export const EMPLOYEE_CARGO_OPTIONS: { value: EmployeeCargo; label: string }[] =
  EMPLOYEE_CARGO_GROUPS.flatMap((group) =>
    group.options.map(({ value, label }) => ({ value, label })),
  )

const CARGO_SORT_INDEX = new Map(
  EMPLOYEE_CARGOS.map((cargo, index) => [cargo, index] as const),
)

const CARGO_GROUP_LABEL = new Map(
  EMPLOYEE_CARGO_GROUPS.flatMap((group) =>
    group.options.map((option) => [option.value, group.label] as const),
  ),
)

const CARGO_DEPTH = new Map(
  EMPLOYEE_CARGO_GROUPS.flatMap((group) =>
    group.options.map((option) => [option.value, option.depth] as const),
  ),
)

export function cargoGroupLabel(cargo: EmployeeCargo | undefined | null): string {
  if (!cargo) return 'Sem cargo'
  return CARGO_GROUP_LABEL.get(cargo) ?? 'Outros'
}

export function cargoDepth(cargo: EmployeeCargo | undefined | null): number {
  if (!cargo) return 0
  return CARGO_DEPTH.get(cargo) ?? 0
}

export function cargoSortIndex(cargo: EmployeeCargo | undefined | null): number {
  if (!cargo) return EMPLOYEE_CARGOS.length + 1
  return CARGO_SORT_INDEX.get(cargo) ?? EMPLOYEE_CARGOS.length
}

/** Ordem das seções do organograma + “Sem cargo” no fim. */
export const EMPLOYEE_HIERARCHY_SECTION_LABELS = [
  ...EMPLOYEE_CARGO_GROUPS.map((group) => group.label),
  'Sem cargo',
  'Outros',
] as const

export const CARGO_REGION_OPTIONS: { value: CargoRegion; label: string }[] = [
  { value: 'ma_pa', label: 'MA/PA' },
  { value: 'mg', label: 'MG' },
  { value: 'rs', label: 'RS' },
]

export function isEmployeeCargo(value: unknown): value is EmployeeCargo {
  return typeof value === 'string' && (EMPLOYEE_CARGOS as readonly string[]).includes(value)
}

export function isCargoRegion(value: unknown): value is CargoRegion {
  return typeof value === 'string' && (CARGO_REGIONS as readonly string[]).includes(value)
}

export function cargoLabel(cargo: EmployeeCargo | undefined | null): string {
  if (!cargo) return 'Sem cargo'
  return EMPLOYEE_CARGO_OPTIONS.find((option) => option.value === cargo)?.label ?? cargo
}

export function cargoRegionLabel(region: CargoRegion | undefined | null): string {
  if (!region) return ''
  return CARGO_REGION_OPTIONS.find((option) => option.value === region)?.label ?? region
}

/** Ex.: "Analista · MG" ou "FINAN". */
export function formatMemberCargo(
  cargo: EmployeeCargo | undefined | null,
  region?: CargoRegion | null,
): string {
  const label = cargoLabel(cargo)
  if (!cargo) return label
  if (isAnalystCargo(cargo) && region) {
    return `${label} · ${cargoRegionLabel(region)}`
  }
  return label
}

/** Classes de badge por cargo (cor estável no organograma). */
export function cargoBadgeClassName(cargo: EmployeeCargo | undefined | null): string {
  switch (cargo) {
    case 'ceo':
      return 'border-transparent bg-amber-100 text-amber-900 dark:bg-amber-500/20 dark:text-amber-200'
    case 'gestao_eventos':
      return 'border-transparent bg-violet-100 text-violet-900 dark:bg-violet-500/20 dark:text-violet-200'
    case 'gestao_midias':
      return 'border-transparent bg-fuchsia-100 text-fuchsia-900 dark:bg-fuchsia-500/20 dark:text-fuchsia-200'
    case 'criativos':
      return 'border-transparent bg-pink-100 text-pink-900 dark:bg-pink-500/20 dark:text-pink-200'
    case 'gestao_pessoas':
      return 'border-transparent bg-sky-100 text-sky-900 dark:bg-sky-500/20 dark:text-sky-200'
    case 'coordenadora_visitas':
      return 'border-transparent bg-teal-100 text-teal-900 dark:bg-teal-500/20 dark:text-teal-200'
    case 'co_coordenadora_visitas':
      return 'border-transparent bg-cyan-100 text-cyan-900 dark:bg-cyan-500/20 dark:text-cyan-200'
    case 'adm':
      return 'border-transparent bg-slate-100 text-slate-800 dark:bg-slate-500/20 dark:text-slate-200'
    case 'nact':
      return 'border-transparent bg-indigo-100 text-indigo-900 dark:bg-indigo-500/20 dark:text-indigo-200'
    case 'finan':
      return 'border-transparent bg-emerald-100 text-emerald-900 dark:bg-emerald-500/20 dark:text-emerald-200'
    case 'analista':
      return 'border-transparent bg-orange-100 text-orange-900 dark:bg-orange-500/20 dark:text-orange-200'
    case 'analista_pleno':
      return 'border-transparent bg-amber-100 text-amber-900 dark:bg-amber-500/20 dark:text-amber-200'
    case 'analista_senior':
      return 'border-transparent bg-rose-100 text-rose-900 dark:bg-rose-500/20 dark:text-rose-200'
    case 'analista_master':
      return 'border-transparent bg-red-100 text-red-900 dark:bg-red-500/20 dark:text-red-200'
    default:
      return 'border-transparent bg-muted text-muted-foreground'
  }
}

export function normalizeCargoInput(
  cargo: unknown,
  region: unknown,
): { cargo: EmployeeCargo; cargoRegion: CargoRegion | null } | { error: string } {
  if (!isEmployeeCargo(cargo)) {
    return { error: 'Cargo inválido.' }
  }
  if (isAnalystCargo(cargo)) {
    if (!isCargoRegion(region)) {
      return { error: 'Selecione a região do analista (MA/PA, MG ou RS).' }
    }
    return { cargo, cargoRegion: region }
  }
  return { cargo, cargoRegion: null }
}
