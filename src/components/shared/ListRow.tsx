import { Link } from 'react-router-dom'
import type { LucideIcon } from 'lucide-react'
import { cn } from '@/lib/utils'

interface ListRowLinkProps {
  to: string
  title: string
  meta?: string
  trailing?: React.ReactNode
  className?: string
}

/** Linha clicável padronizada para listas de operação/dashboard. */
export function ListRowLink({ to, title, meta, trailing, className }: ListRowLinkProps) {
  return (
    <Link
      to={to}
      className={cn(
        'group flex flex-col gap-2 rounded-xl border border-border/70 bg-muted/10 px-4 py-3 transition-all',
        'hover:border-border hover:bg-muted/35 hover:shadow-[0_1px_2px_rgba(15,47,42,0.04)]',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/30',
        'sm:flex-row sm:items-center sm:justify-between sm:gap-3',
        className,
      )}
    >
      <div className="min-w-0">
        <p className="truncate text-sm font-medium transition-opacity group-hover:opacity-90">
          {title}
        </p>
        {meta ? (
          <p className="mt-0.5 truncate text-xs leading-relaxed text-muted-foreground">{meta}</p>
        ) : null}
      </div>
      {trailing ? <div className="flex shrink-0 flex-wrap items-center gap-1.5">{trailing}</div> : null}
    </Link>
  )
}

type SectionCardTone = 'default' | 'critical' | 'attention'

interface SectionCardHeaderProps {
  title: string
  icon?: LucideIcon
  count?: number
  /** Destaque visual do contador/ícone (ex.: central de operações). */
  tone?: SectionCardTone
  action?: React.ReactNode
  className?: string
}

const SECTION_TONE = {
  default: {
    icon: 'bg-muted/70 text-muted-foreground ring-border/60',
    count: 'bg-muted text-muted-foreground',
  },
  critical: {
    icon: 'bg-destructive/10 text-destructive ring-destructive/20',
    count: 'bg-destructive/15 text-destructive',
  },
  attention: {
    icon: 'bg-amber-500/10 text-amber-700 ring-amber-500/20 dark:text-amber-300',
    count: 'bg-amber-500/15 text-amber-800 dark:text-amber-300',
  },
} as const

export function SectionCardHeader({
  title,
  icon: Icon,
  count,
  tone = 'default',
  action,
  className,
}: SectionCardHeaderProps) {
  const hasItems = typeof count === 'number' && count > 0
  const palette = hasItems ? SECTION_TONE[tone] : SECTION_TONE.default

  return (
    <div
      className={cn(
        'flex flex-row items-center justify-between gap-3 space-y-0 p-5 pb-3',
        className,
      )}
    >
      <div className="flex min-w-0 items-center gap-2.5">
        {Icon ? (
          <div
            className={cn(
              'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ring-1',
              palette.icon,
            )}
          >
            <Icon className="h-3.5 w-3.5" aria-hidden />
          </div>
        ) : null}
        <h3 className="truncate text-base font-semibold leading-none">{title}</h3>
        {typeof count === 'number' ? (
          <span
            className={cn(
              'inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-[11px] font-semibold tabular-nums',
              palette.count,
            )}
          >
            {count}
          </span>
        ) : null}
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  )
}
