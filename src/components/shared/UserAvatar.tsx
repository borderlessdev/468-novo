import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { cn } from '@/lib/utils'

export function userInitials(name: string): string {
  return (
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0] ?? '')
      .join('')
      .toUpperCase() || '?'
  )
}

const SIZE_CLASS = {
  xs: 'h-4 w-4 text-[7px]',
  sm: 'h-6 w-6 text-[10px]',
  md: 'h-8 w-8 text-[11px]',
  lg: 'h-9 w-9 text-xs',
} as const

export function UserAvatar({
  name,
  photoURL,
  size = 'sm',
  className,
}: {
  name: string
  photoURL?: string | null
  size?: keyof typeof SIZE_CLASS
  className?: string
}) {
  return (
    <Avatar className={cn('shrink-0 ring-1 ring-border/60', SIZE_CLASS[size], className)}>
      {photoURL ? (
        <AvatarImage src={photoURL} alt={`Foto de ${name}`} className="object-cover" />
      ) : null}
      <AvatarFallback className="bg-primary/10 font-semibold text-primary">
        {userInitials(name)}
      </AvatarFallback>
    </Avatar>
  )
}
