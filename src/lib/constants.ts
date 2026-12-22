import {
  addMonths,
  endOfDay,
  format,
  setDate,
  startOfDay,
  subMonths,
} from 'date-fns'

/** Ciclo de medição: dia 20 até dia 19 do mês seguinte. */
export function getCurrentCycle(reference = new Date()) {
  const day = reference.getDate()
  const cycleStart =
    day >= 20
      ? startOfDay(setDate(reference, 20))
      : startOfDay(setDate(subMonths(reference, 1), 20))
  const cycleEnd = endOfDay(setDate(addMonths(cycleStart, 1), 19))

  return {
    start: cycleStart,
    end: cycleEnd,
    label: `${format(cycleStart, 'dd/MM')} a ${format(cycleEnd, 'dd/MM')}`,
    startIso: format(cycleStart, 'yyyy-MM-dd'),
    endIso: format(cycleEnd, 'yyyy-MM-dd'),
  }
}

export const BRAZILIAN_STATES = [
  'AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA',
  'MT', 'MS', 'MG', 'PA', 'PB', 'PR', 'PE', 'PI', 'RJ', 'RN',
  'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO',
] as const

export const VISIT_STATUSES = [
  'planejamento',
  'em_andamento',
  'concluida',
  'cancelada',
] as const

export const TASK_STATUSES = ['backlog', 'in_progress', 'completed'] as const

export const PLAYBOOK_PHASES = [
  { value: 'preparacao', label: 'Preparação' },
  { value: 'durante', label: 'Durante' },
  { value: 'encerramento', label: 'Encerramento' },
] as const

export const PLAYBOOK_ITEM_KINDS = [
  { value: 'task', label: 'Tarefa' },
  { value: 'activity', label: 'Atividade' },
  { value: 'document', label: 'Documento' },
] as const

export const DOCUMENT_CATEGORIES = [
  { value: 'contrato', label: 'Contrato' },
  { value: 'boarding', label: 'Boarding pass' },
  { value: 'briefing', label: 'Briefing' },
  { value: 'comprovante', label: 'Comprovante' },
  { value: 'programacao', label: 'Programação' },
  { value: 'outro', label: 'Outro' },
] as const

export const DEFAULT_CHECKLIST = [
  'Confirmar transporte',
  'Reservar hotel',
  'Enviar convites formais',
  'Organizar apresentação institucional',
  'Verificar acessibilidade do local',
  'Reservar restaurante para jantar',
  'Preparar materiais de boas-vindas',
  'Confirmar agenda com stakeholders',
] as const

/** Navegação exclusiva do perfil cliente. Ícones e estrutura iguais à sidebar padrão. */
export const CLIENT_NAV_GROUPS = [
  {
    label: 'Menu',
    items: [
      { to: '/', label: 'Dashboard', icon: 'LayoutDashboard' },
      { to: '/orcamento', label: 'Orçamento', icon: 'Receipt' },
      { to: '/planejamento', label: 'Planejamento', icon: 'ListTodo' },
    ],
  },
] as const

export const NAV_GROUPS = [
  {
    label: 'Geral',
    items: [
      { to: '/', label: 'Dashboard', icon: 'LayoutDashboard' },
      { to: '/operacoes', label: 'Operações', icon: 'ClipboardList' },
    ],
  },
  {
    label: 'Experiências',
    items: [
      { to: '/experiencias', label: 'Experiências', icon: 'MapPin' },
      { to: '/programacao', label: 'Programação', icon: 'Calendar' },
      { to: '/crm', label: 'CRM', icon: 'Users' },
      { to: '/planejamento', label: 'Planejamento', icon: 'ListTodo' },
    ],
  },
  {
    label: 'Financeiro',
    items: [
      { to: '/orcamento', label: 'Orçamento', icon: 'Receipt' },
      { to: '/financeiro', label: 'Financeiro', icon: 'DollarSign' },
      { to: '/contas-a-pagar', label: 'Contas a pagar', icon: 'Banknote' },
      { to: '/receitas', label: 'Receitas', icon: 'Wallet' },
    ],
  },
  {
    label: 'Sistema',
    items: [
      { to: '/relatorios', label: 'Relatórios', icon: 'BarChart3' },
      { to: '/assistente', label: 'Assistente', icon: 'CircleHelp' },
    ],
  },
] as const

/** Lista plana (compat / filtros). */
export const NAV_ITEMS = NAV_GROUPS.flatMap((group) => [...group.items])
export const CLIENT_NAV_ITEMS = CLIENT_NAV_GROUPS.flatMap((group) => [...group.items])

/** Setores padrão para o dropdown "Setor" em convites de cliente. */
export const CLIENT_INVITE_SECTORS = [
  'Comercial',
  'Comunicação',
  'Diretoria',
  'Eventos',
  'Financeiro',
  'Institucional',
  'Jurídico',
  'Marketing',
  'Operações',
  'Relações Institucionais',
  'RH / Pessoas',
  'Suprimentos',
  'Sustentabilidade',
  'TI',
  'Outro',
] as const
