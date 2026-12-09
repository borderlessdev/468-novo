import { useEffect, useMemo, useState } from 'react'
import {
  addMonths,
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  format,
  isSameDay,
  isSameMonth,
  isToday,
  parseISO,
  startOfMonth,
  startOfWeek,
  subMonths,
} from 'date-fns'
import { ptBR } from 'date-fns/locale'
import { Calendar as CalendarIcon, ChevronLeft, ChevronRight, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { cn } from '@/lib/utils'

const WEEKDAYS = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S']

function parseSafeIso(value?: string): Date | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null
  const parsed = parseISO(value)
  return Number.isNaN(parsed.getTime()) ? null : parsed
}

interface DatePickerProps {
  value?: string
  onChange: (value: string) => void
  placeholder?: string
  min?: string
  max?: string
  disabled?: boolean
  id?: string
  className?: string
  'aria-label'?: string
}

export function DatePicker({
  value,
  onChange,
  placeholder = 'dd/mm/aaaa',
  min,
  max,
  disabled,
  id,
  className,
  'aria-label': ariaLabel,
}: DatePickerProps) {
  const selected = useMemo(() => parseSafeIso(value), [value])
  const minDate = useMemo(() => parseSafeIso(min), [min])
  const maxDate = useMemo(() => parseSafeIso(max), [max])
  const [open, setOpen] = useState(false)
  const [viewMonth, setViewMonth] = useState<Date>(() => selected ?? new Date())

  useEffect(() => {
    if (open) {
      setViewMonth(selected ?? new Date())
    }
  }, [open, selected])

  const days = useMemo(() => {
    const start = startOfWeek(startOfMonth(viewMonth), { weekStartsOn: 0 })
    const end = endOfWeek(endOfMonth(viewMonth), { weekStartsOn: 0 })
    return eachDayOfInterval({ start, end })
  }, [viewMonth])

  const isDisabledDay = (day: Date) => {
    const iso = format(day, 'yyyy-MM-dd')
    if (minDate && iso < format(minDate, 'yyyy-MM-dd')) return true
    if (maxDate && iso > format(maxDate, 'yyyy-MM-dd')) return true
    return false
  }

  const pickDate = (day: Date) => {
    onChange(format(day, 'yyyy-MM-dd'))
    setOpen(false)
  }

  return (
    <Popover open={open} onOpenChange={(next) => !disabled && setOpen(next)}>
      <PopoverTrigger asChild>
        <button
          type="button"
          id={id}
          disabled={disabled}
          aria-label={ariaLabel}
          className={cn(
            'flex h-10 w-full items-center justify-between rounded-lg border border-input bg-card px-3 py-2 text-sm shadow-sm transition-all',
            'focus-visible:border-ring/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/30',
            'disabled:cursor-not-allowed disabled:opacity-50',
            !selected && 'text-muted-foreground',
            className,
          )}
        >
          <span className="truncate tabular-nums">
            {selected ? format(selected, 'dd/MM/yyyy') : placeholder}
          </span>
          <CalendarIcon className="ml-2 h-4 w-4 shrink-0 text-muted-foreground" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-[280px] p-3">
        <div className="mb-2 flex items-center justify-between">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-7 w-7"
            aria-label="Mês anterior"
            onClick={() => setViewMonth((prev) => subMonths(prev, 1))}
          >
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <span className="text-sm font-medium capitalize">
            {format(viewMonth, 'MMMM yyyy', { locale: ptBR })}
          </span>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-7 w-7"
            aria-label="Próximo mês"
            onClick={() => setViewMonth((prev) => addMonths(prev, 1))}
          >
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>

        <div className="mb-1 grid grid-cols-7 text-center">
          {WEEKDAYS.map((day, idx) => (
            <span
              key={`${day}-${idx}`}
              className="py-1 text-[11px] font-medium text-muted-foreground"
            >
              {day}
            </span>
          ))}
        </div>

        <div className="grid grid-cols-7 gap-0.5">
          {days.map((day) => {
            const outside = !isSameMonth(day, viewMonth)
            const isSelected = selected ? isSameDay(day, selected) : false
            const today = isToday(day)
            const dayDisabled = isDisabledDay(day)

            return (
              <button
                key={day.toISOString()}
                type="button"
                disabled={dayDisabled}
                onClick={() => pickDate(day)}
                className={cn(
                  'flex h-8 w-8 items-center justify-center rounded-md text-xs tabular-nums transition-colors',
                  'hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  'disabled:pointer-events-none disabled:opacity-35',
                  outside && !isSelected && 'text-muted-foreground/50',
                  today && !isSelected && 'border border-primary/50 font-semibold text-primary',
                  isSelected &&
                    'bg-primary font-semibold text-primary-foreground hover:bg-primary/90',
                )}
              >
                {format(day, 'd')}
              </button>
            )
          })}
        </div>

        <div className="mt-2.5 flex items-center justify-between border-t border-border/70 pt-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 px-2 text-xs text-muted-foreground"
            onClick={() => {
              onChange('')
              setOpen(false)
            }}
            disabled={!selected}
          >
            <X className="mr-1 h-3 w-3" />
            Limpar
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 px-2 text-xs font-medium text-primary"
            onClick={() => pickDate(new Date())}
            disabled={isDisabledDay(new Date())}
          >
            Hoje
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  )
}
