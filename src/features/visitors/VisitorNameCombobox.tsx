import { useMemo, useState } from 'react'
import { UserPlus, UserRound } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { Popover, PopoverAnchor, PopoverContent } from '@/components/ui/popover'
import { cn } from '@/lib/utils'
import type { Visitor } from '@/types'

const MAX_SUGGESTIONS = 6

function normalizeName(value: string): string {
  return value
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}

function visitorDetail(visitor: Visitor): string {
  const doc = visitor.document?.trim() || visitor.passport?.trim()
  return [visitor.company?.trim(), doc].filter(Boolean).join(' · ')
}

/** Nome do visitante com sugestões do CRM: escolher abre o cadastro existente; a última opção segue criando. */
export function VisitorNameCombobox({
  value,
  onChange,
  visitors,
  onPickExisting,
}: {
  value: string
  onChange: (value: string) => void
  visitors: Visitor[]
  onPickExisting: (visitor: Visitor) => void
}) {
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const [dismissedFor, setDismissedFor] = useState<string | null>(null)

  const needle = normalizeName(value)
  const matches = useMemo(() => {
    if (needle.length < 2) return []
    const words = needle.split(' ')
    return visitors
      .filter((visitor) => {
        const name = normalizeName(visitor.name)
        return words.every((word) => name.includes(word))
      })
      .sort((a, b) => {
        const aStarts = normalizeName(a.name).startsWith(needle) ? 0 : 1
        const bStarts = normalizeName(b.name).startsWith(needle) ? 0 : 1
        return aStarts - bStarts || a.name.localeCompare(b.name, 'pt-BR')
      })
      .slice(0, MAX_SUGGESTIONS)
  }, [needle, visitors])

  const showList = open && matches.length > 0 && dismissedFor !== needle
  const optionCount = matches.length + 1

  const keepNew = () => {
    setDismissedFor(needle)
    setOpen(false)
  }
  const pick = (index: number) => {
    if (index < matches.length) {
      setOpen(false)
      onPickExisting(matches[index])
    } else {
      keepNew()
    }
  }

  return (
    <Popover open={showList} onOpenChange={setOpen}>
      <PopoverAnchor asChild>
        <Input
          value={value}
          autoComplete="off"
          role="combobox"
          aria-expanded={showList}
          aria-autocomplete="list"
          onChange={(e) => {
            onChange(e.target.value)
            setActive(0)
            setOpen(true)
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={(e) => {
            if (!showList) return
            if (e.key === 'ArrowDown') {
              e.preventDefault()
              setActive((i) => (i + 1) % optionCount)
            } else if (e.key === 'ArrowUp') {
              e.preventDefault()
              setActive((i) => (i - 1 + optionCount) % optionCount)
            } else if (e.key === 'Enter') {
              e.preventDefault()
              pick(active)
            } else if (e.key === 'Escape') {
              e.preventDefault()
              keepNew()
            }
          }}
        />
      </PopoverAnchor>
      <PopoverContent
        align="start"
        sideOffset={4}
        className="w-[var(--radix-popover-trigger-width)] p-1"
        onOpenAutoFocus={(e) => e.preventDefault()}
        onInteractOutside={(e) => {
          if (e.target instanceof Element && e.target.closest('[role="combobox"]')) {
            e.preventDefault()
          }
        }}
      >
        <p className="px-2 pb-1 pt-1.5 text-xs font-medium text-muted-foreground">
          Já cadastrados no CRM
        </p>
        <ul role="listbox" className="space-y-0.5">
          {matches.map((visitor, index) => (
            <li key={visitor.id} role="option" aria-selected={active === index}>
              <button
                type="button"
                className={cn(
                  'flex w-full items-start gap-2 rounded-lg px-2 py-1.5 text-left text-sm',
                  active === index ? 'bg-muted' : 'hover:bg-muted/60',
                )}
                onMouseEnter={() => setActive(index)}
                onClick={() => pick(index)}
              >
                <UserRound className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                <span className="min-w-0">
                  <span className="block truncate font-medium">{visitor.name}</span>
                  {visitorDetail(visitor) ? (
                    <span className="block truncate text-xs text-muted-foreground">
                      {visitorDetail(visitor)}
                    </span>
                  ) : null}
                </span>
              </button>
            </li>
          ))}
          <li role="option" aria-selected={active === matches.length}>
            <button
              type="button"
              className={cn(
                'flex w-full items-center gap-2 rounded-lg border-t px-2 py-2 text-left text-sm text-primary',
                active === matches.length ? 'bg-muted' : 'hover:bg-muted/60',
              )}
              onMouseEnter={() => setActive(matches.length)}
              onClick={() => pick(matches.length)}
            >
              <UserPlus className="h-4 w-4 shrink-0" />
              <span className="truncate">Criar novo visitante: {value.trim()}</span>
            </button>
          </li>
        </ul>
      </PopoverContent>
    </Popover>
  )
}
