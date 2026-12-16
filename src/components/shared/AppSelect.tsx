import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Check, ChevronDown, Search } from 'lucide-react'
import {
  DEFAULT_SELECT_EMPTY_MESSAGE,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { cn } from '@/lib/utils'

export type AppSelectOption = {
  value: string
  label: ReactNode
  /** Texto usado na busca quando `searchable` está ativo. */
  searchLabel?: string
  disabled?: boolean
}

export type AppSelectProps = {
  value?: string
  onValueChange: (value: string) => void
  options: readonly AppSelectOption[]
  placeholder?: string
  emptyMessage?: ReactNode
  searchPlaceholder?: string
  /** Ativa campo de busca no dropdown (útil com listas longas). */
  searchable?: boolean
  disabled?: boolean
  id?: string
  name?: string
  'aria-label'?: string
  className?: string
  triggerClassName?: string
  contentClassName?: string
  /**
   * Opção extra no topo (ex.: “Todas”, “Selecione…”).
   * Use value sentinela como `_all` / `_unset` e trate no onValueChange.
   */
  leadingOption?: AppSelectOption
}

function optionSearchText(option: AppSelectOption): string {
  if (option.searchLabel) return option.searchLabel
  if (typeof option.label === 'string' || typeof option.label === 'number') {
    return String(option.label)
  }
  return option.value
}

/**
 * Select padronizado do app: placeholder visível, empty state e lista de opções.
 * Preferir este componente em vez de montar Select+Trigger+Content+Item em cada página.
 */
export function AppSelect({
  value,
  onValueChange,
  options,
  placeholder = 'Selecione…',
  emptyMessage = DEFAULT_SELECT_EMPTY_MESSAGE,
  searchPlaceholder = 'Buscar…',
  searchable = false,
  disabled,
  id,
  name,
  'aria-label': ariaLabel,
  className,
  triggerClassName,
  contentClassName,
  leadingOption,
}: AppSelectProps) {
  if (searchable) {
    return (
      <SearchableAppSelect
        value={value}
        onValueChange={onValueChange}
        options={options}
        placeholder={placeholder}
        emptyMessage={emptyMessage}
        searchPlaceholder={searchPlaceholder}
        disabled={disabled}
        id={id}
        name={name}
        aria-label={ariaLabel}
        className={className}
        triggerClassName={triggerClassName}
        contentClassName={contentClassName}
        leadingOption={leadingOption}
      />
    )
  }

  const items = leadingOption ? [leadingOption, ...options] : [...options]

  return (
    <Select
      value={value || undefined}
      onValueChange={onValueChange}
      disabled={disabled}
      name={name}
    >
      <SelectTrigger
        id={id}
        aria-label={ariaLabel}
        className={cn(className, triggerClassName)}
      >
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent className={contentClassName} emptyMessage={emptyMessage}>
        {items.map((option) => (
          <SelectItem
            key={option.value}
            value={option.value}
            disabled={option.disabled}
          >
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

function SearchableAppSelect({
  value,
  onValueChange,
  options,
  placeholder,
  emptyMessage,
  searchPlaceholder,
  disabled,
  id,
  name,
  'aria-label': ariaLabel,
  className,
  triggerClassName,
  contentClassName,
  leadingOption,
}: Omit<AppSelectProps, 'searchable'> & { searchPlaceholder: string }) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [highlight, setHighlight] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)

  const items = useMemo(
    () => (leadingOption ? [leadingOption, ...options] : [...options]),
    [leadingOption, options],
  )

  const selected = items.find((option) => option.value === value)

  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase()
    if (!term) return items
    return items.filter((option) => optionSearchText(option).toLowerCase().includes(term))
  }, [items, query])

  useEffect(() => {
    if (!open) {
      setQuery('')
      setHighlight(0)
      return
    }
    setHighlight(0)
    window.requestAnimationFrame(() => inputRef.current?.focus())
  }, [open])

  useEffect(() => {
    setHighlight((current) => {
      if (filtered.length === 0) return 0
      return Math.min(current, filtered.length - 1)
    })
  }, [filtered.length])

  const pick = (next: string) => {
    onValueChange(next)
    setOpen(false)
  }

  return (
    <Popover open={open} onOpenChange={(next) => !disabled && setOpen(next)}>
      <PopoverTrigger asChild>
        <button
          type="button"
          id={id}
          name={name}
          disabled={disabled}
          aria-label={ariaLabel}
          aria-expanded={open}
          aria-haspopup="listbox"
          className={cn(
            'flex h-10 w-full items-center justify-between rounded-lg border border-input bg-card px-3 py-2 text-sm shadow-sm',
            'focus:outline-none focus:ring-2 focus:ring-ring disabled:cursor-not-allowed disabled:opacity-50',
            !selected && 'text-muted-foreground',
            className,
            triggerClassName,
          )}
        >
          <span className="min-w-0 flex-1 overflow-hidden text-left">
            {selected ? selected.label : placeholder}
          </span>
          <ChevronDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className={cn('w-[var(--radix-popover-trigger-width)] p-0', contentClassName)}
        onOpenAutoFocus={(event) => event.preventDefault()}
      >
        <div className="border-b border-border/70 p-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <input
              ref={inputRef}
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={searchPlaceholder}
              aria-label={searchPlaceholder}
              className={cn(
                'h-9 w-full rounded-md border border-input bg-background py-1.5 pl-8 pr-2 text-sm outline-none',
                'placeholder:text-muted-foreground focus:ring-2 focus:ring-ring',
              )}
              onKeyDown={(event) => {
                if (event.key === 'ArrowDown') {
                  event.preventDefault()
                  setHighlight((current) =>
                    filtered.length === 0 ? 0 : Math.min(current + 1, filtered.length - 1),
                  )
                } else if (event.key === 'ArrowUp') {
                  event.preventDefault()
                  setHighlight((current) => Math.max(current - 1, 0))
                } else if (event.key === 'Enter') {
                  event.preventDefault()
                  const option = filtered[highlight]
                  if (option && !option.disabled) pick(option.value)
                } else if (event.key === 'Escape') {
                  event.preventDefault()
                  setOpen(false)
                }
              }}
            />
          </div>
        </div>
        <div role="listbox" className="max-h-64 overflow-y-auto p-1">
          {filtered.length === 0 ? (
            <div role="status" className="px-3 py-6 text-center text-sm text-muted-foreground">
              {query.trim() ? 'Nenhum resultado' : emptyMessage}
            </div>
          ) : (
            filtered.map((option, index) => {
              const isSelected = option.value === value
              const isHighlighted = index === highlight
              return (
                <button
                  key={option.value}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  disabled={option.disabled}
                  className={cn(
                    'relative flex w-full cursor-default select-none items-center rounded-md py-2 pl-8 pr-2 text-left text-sm outline-none',
                    'disabled:pointer-events-none disabled:opacity-50',
                    isHighlighted ? 'bg-muted' : 'hover:bg-muted/70',
                  )}
                  onMouseEnter={() => setHighlight(index)}
                  onClick={() => {
                    if (!option.disabled) pick(option.value)
                  }}
                >
                  {isSelected ? (
                    <span className="absolute left-2 flex h-3.5 w-3.5 items-center justify-center">
                      <Check className="h-4 w-4" />
                    </span>
                  ) : null}
                  <span className="min-w-0 flex-1 overflow-hidden">{option.label}</span>
                </button>
              )
            })
          )}
        </div>
      </PopoverContent>
    </Popover>
  )
}
