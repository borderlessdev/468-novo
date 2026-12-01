import { EMPLOYEE_CARGO_GROUPS } from '@/lib/cargo'
import { SelectGroup, SelectItem, SelectLabel, SelectSeparator } from '@/components/ui/select'

/** Opções de cargo agrupadas e indentadas conforme o organograma. */
export function CargoSelectItems() {
  return (
    <>
      {EMPLOYEE_CARGO_GROUPS.map((group, groupIndex) => (
        <SelectGroup key={group.label}>
          {groupIndex > 0 ? <SelectSeparator /> : null}
          <SelectLabel>{group.label}</SelectLabel>
          {group.options.map((option) => (
            <SelectItem
              key={option.value}
              value={option.value}
              style={option.depth > 0 ? { paddingLeft: `${1.75 + option.depth * 0.75}rem` } : undefined}
            >
              {option.depth > 0 ? `↳ ${option.label}` : option.label}
            </SelectItem>
          ))}
        </SelectGroup>
      ))}
    </>
  )
}
