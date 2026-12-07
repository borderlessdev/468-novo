import type { ReactNode } from 'react'
import {
  DEFAULT_SELECT_EMPTY_MESSAGE,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { cn } from '@/lib/utils'

export type AppSelectOption = {
  value: string
  label: ReactNode
  disabled?: boolean
}

export type AppSelectProps = {
  value?: string
  onValueChange: (value: string) => void
  options: readonly AppSelectOption[]
  placeholder?: string
  emptyMessage?: ReactNode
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
  disabled,
  id,
  name,
  'aria-label': ariaLabel,
  className,
  triggerClassName,
  contentClassName,
  leadingOption,
}: AppSelectProps) {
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
