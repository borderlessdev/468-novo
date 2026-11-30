import { Trash2 } from 'lucide-react'
import { toast } from 'sonner'

export const TRASH_PATH = '/configuracoes/lixeira'
export const MASTER_TRASH_PATH = '/empresas/lixeira'

let navigateToTrash: ((path?: string) => void) | null = null

export function setTrashNavigation(navigate: (path?: string) => void) {
  navigateToTrash = navigate
}

export function toastMovedToTrash(
  message = 'Item movido para a lixeira',
  path: string = TRASH_PATH,
) {
  toast.success(message, {
    action: {
      label: (
        <span title="Lixeira" aria-label="Lixeira" className="inline-flex">
          <Trash2 className="h-4 w-4" aria-hidden />
        </span>
      ),
      onClick: () => navigateToTrash?.(path),
    },
    classNames: {
      actionButton:
        '!bg-red-300 !text-black hover:!bg-red-200 focus-visible:!ring-red-300 !px-2',
    },
  })
}
