import { useMemo, useRef, useState } from 'react'
import { X } from 'lucide-react'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Popover, PopoverAnchor, PopoverContent } from '@/components/ui/popover'
import { cn } from '@/lib/utils'

export interface NameChipOption {
  id: string
  label: string
  secondary?: string
  photoURL?: string | null
}

interface NameChipInputProps {
  value: string[]
  onChange: (names: string[]) => void
  options: NameChipOption[]
  placeholder?: string
  emptyMessage?: string
  className?: string
}

function initials(name: string): string {
  return name
    .split(' ')
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase()
}

function PersonAvatar({
  name,
  photoURL,
  size = 'sm',
}: {
  name: string
  photoURL?: string | null
  size?: 'sm' | 'md'
}) {
  return (
    <Avatar className={cn(size === 'sm' ? 'h-5 w-5' : 'h-8 w-8', 'ring-1 ring-border/50')}>
      {photoURL ? <AvatarImage src={photoURL} alt="" /> : null}
      <AvatarFallback
        className={cn(
          'bg-primary/10 font-semibold text-primary',
          size === 'sm' ? 'text-[9px]' : 'text-[11px]',
        )}
      >
        {initials(name) || '?'}
      </AvatarFallback>
    </Avatar>
  )
}

export function NameChipInput({
  value,
  onChange,
  options,
  placeholder = 'Pesquisar…',
  emptyMessage = 'Nenhum resultado',
  className,
}: NameChipInputProps) {
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const [highlight, setHighlight] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)

  const optionByLabel = useMemo(() => {
    const map = new Map<string, NameChipOption>()
    for (const option of options) {
      map.set(option.label.trim().toLowerCase(), option)
    }
    return map
  }, [options])

  const selected = useMemo(
    () => new Set(value.map((name) => name.trim().toLowerCase()).filter(Boolean)),
    [value],
  )

  const results = useMemo(() => {
    const term = query.trim().toLowerCase()
    const available = options.filter((option) => !selected.has(option.label.trim().toLowerCase()))
    if (!term) return available
    return available.filter(
      (option) =>
        option.label.toLowerCase().includes(term) ||
        (option.secondary?.toLowerCase().includes(term) ?? false),
    )
  }, [options, query, selected])

  const addName = (name: string) => {
    const trimmed = name.trim()
    if (!trimmed) return
    if (!selected.has(trimmed.toLowerCase())) {
      onChange([...value, trimmed])
    }
    setQuery('')
    setHighlight(0)
    setOpen(true)
    window.requestAnimationFrame(() => inputRef.current?.focus())
  }

  const removeName = (name: string) => {
    onChange(value.filter((item) => item !== name))
    inputRef.current?.focus()
  }

  return (
    <Popover modal={false} open={open} onOpenChange={setOpen}>
      <PopoverAnchor asChild>
        <div
          className={cn(
            'flex min-h-10 w-full cursor-text flex-wrap items-center gap-1.5 rounded-lg border border-input bg-card px-2.5 py-1.5 shadow-sm outline-none',
            'focus-within:outline-none focus-within:ring-0',
            '[&_input]:outline-none [&_input]:ring-0 [&_input]:focus:outline-none [&_input]:focus-visible:!outline-none [&_input]:focus-visible:!outline-offset-0',
            className,
          )}
          onClick={() => {
            inputRef.current?.focus()
            setOpen(true)
          }}
        >
          {value.map((name) => {
            const option = optionByLabel.get(name.trim().toLowerCase())
            return (
              <span
                key={name}
                className="group inline-flex max-w-full items-center gap-1.5 rounded-full bg-primary/10 py-0.5 pl-0.5 pr-1 text-xs text-primary"
              >
                <PersonAvatar name={name} photoURL={option?.photoURL} size="sm" />
                <span className="max-w-[10rem] truncate font-medium">{name}</span>
                <button
                  type="button"
                  className="inline-flex h-4 w-4 items-center justify-center rounded-full opacity-0 transition-opacity hover:bg-primary/15 group-hover:opacity-100 focus-visible:opacity-100"
                  aria-label={`Remover ${name}`}
                  onClick={(event) => {
                    event.stopPropagation()
                    removeName(name)
                  }}
                >
                  <X className="h-3 w-3" />
                </button>
              </span>
            )
          })}

          <input
            ref={inputRef}
            value={query}
            placeholder={value.length === 0 ? placeholder : 'Adicionar…'}
            autoComplete="off"
            className="min-w-[8rem] flex-1 bg-transparent py-1 text-sm placeholder:text-muted-foreground focus-visible:!outline-none focus-visible:!outline-offset-0"
            onFocus={() => setOpen(true)}
            onChange={(event) => {
              setQuery(event.target.value)
              setOpen(true)
              setHighlight(0)
            }}
            onKeyDown={(event) => {
              if (event.key === 'ArrowDown') {
                event.preventDefault()
                setOpen(true)
                setHighlight((prev) => Math.min(prev + 1, Math.max(results.length - 1, 0)))
                return
              }
              if (event.key === 'ArrowUp') {
                event.preventDefault()
                setHighlight((prev) => Math.max(prev - 1, 0))
                return
              }
              if (event.key === 'Enter') {
                event.preventDefault()
                event.stopPropagation()
                if (results[highlight]) {
                  addName(results[highlight].label)
                  return
                }
                if (query.trim()) addName(query)
                return
              }
              if (event.key === 'Backspace' && !query && value.length > 0) {
                removeName(value[value.length - 1]!)
              }
              if (event.key === 'Escape') {
                setOpen(false)
              }
            }}
          />
        </div>
      </PopoverAnchor>

      <PopoverContent
        align="start"
        side="bottom"
        sideOffset={4}
        className="z-[80] w-[var(--radix-popover-anchor-width)] max-w-[calc(100vw-2rem)] p-0"
        onOpenAutoFocus={(event) => event.preventDefault()}
        onCloseAutoFocus={(event) => event.preventDefault()}
        onPointerDownOutside={(event) => {
          // Mantém aberto se o clique for no próprio campo.
          const target = event.target
          if (target instanceof Node && inputRef.current?.closest('div')?.contains(target)) {
            event.preventDefault()
          }
        }}
      >
        {results.length === 0 ? (
          <p className="px-3 py-2.5 text-sm text-muted-foreground">
            {options.length === 0
              ? emptyMessage
              : query.trim()
                ? `${emptyMessage}. Pressione Enter para adicionar “${query.trim()}”.`
                : emptyMessage}
          </p>
        ) : (
          <ul className="max-h-72 overflow-y-auto py-1" role="listbox">
            {results.map((option, index) => (
              <li key={option.id}>
                <button
                  type="button"
                  role="option"
                  aria-selected={index === highlight}
                  className={cn(
                    'flex w-full cursor-pointer items-center gap-2.5 px-3 py-2 text-left text-sm transition-colors',
                    index === highlight ? 'bg-muted' : 'hover:bg-muted/70',
                  )}
                  onMouseEnter={() => setHighlight(index)}
                  onMouseDown={(event) => {
                    event.preventDefault()
                    event.stopPropagation()
                    addName(option.label)
                  }}
                >
                  <PersonAvatar name={option.label} photoURL={option.photoURL} size="md" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{option.label}</span>
                    {option.secondary ? (
                      <span className="block truncate text-xs text-muted-foreground">
                        {option.secondary}
                      </span>
                    ) : null}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </PopoverContent>
    </Popover>
  )
}
