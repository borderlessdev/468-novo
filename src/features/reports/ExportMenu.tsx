import { ChevronDown, Download } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import type { TableExportFormat } from '@/lib/export'

const FORMAT_LABELS: Record<TableExportFormat, string> = {
  csv: 'CSV (.csv)',
  pdf: 'PDF (.pdf)',
  xlsx: 'Excel (.xlsx)',
  docx: 'Word (.docx)',
}

type Props = {
  disabled?: boolean
  formats?: TableExportFormat[]
  onExport: (format: TableExportFormat) => void | Promise<void>
  label?: string
  size?: 'default' | 'sm'
  variant?: 'outline' | 'default' | 'secondary' | 'ghost'
}

export function ExportMenu({
  disabled,
  formats = ['csv', 'pdf', 'xlsx', 'docx'],
  onExport,
  label = 'Exportar',
  size = 'default',
  variant = 'outline',
}: Props) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button type="button" variant={variant} size={size} disabled={disabled}>
          <Download className="h-4 w-4" />
          {label}
          <ChevronDown className="h-4 w-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {formats.map((format) => (
          <DropdownMenuItem
            key={format}
            onClick={() => {
              void onExport(format)
            }}
          >
            {FORMAT_LABELS[format]}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
