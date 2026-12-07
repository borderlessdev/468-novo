import { useEffect, useRef } from 'react'
import { Link, NavLink } from 'react-router-dom'
import {
  BarChart3,
  BookOpen,
  Building2,
  Calendar,
  CircleHelp,
  ClipboardList,
  Contact,
  DollarSign,
  LayoutDashboard,
  ListTodo,
  MapPin,
  PanelLeft,
  Receipt,
  Settings,
  Users,
  Wallet,
  X,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { canManageOrgUsers, clientHomePath, isNavAllowed } from '@/lib/access'
import { SafeLogo } from '@/components/SafeLogo'
import { useOrg } from '@/contexts/OrgContext'
import { VALE_BRAND } from '@/lib/valeBrand'
import { CLIENT_NAV_GROUPS, NAV_GROUPS } from '@/lib/constants'
import type { ModulePermissions, UserRole } from '@/types'

const icons = {
  LayoutDashboard,
  ClipboardList,
  BookOpen,
  MapPin,
  Calendar,
  Users,
  ListTodo,
  DollarSign,
  Receipt,
  Wallet,
  BarChart3,
  CircleHelp,
  Settings,
} as const

interface AppSidebarProps {
  open: boolean
  onClose: () => void
  collapsed: boolean
  onToggleCollapse: () => void
  onExpand: () => void
  role: UserRole
  isAdmin: boolean
  isOrgAdmin?: boolean
  modulePermissions?: Partial<ModulePermissions> | null
}

export function AppSidebar({
  open,
  onClose,
  collapsed,
  onToggleCollapse,
  onExpand,
  role,
  isAdmin,
  isOrgAdmin = false,
  modulePermissions,
}: AppSidebarProps) {
  const { activeOrg } = useOrg()
  const isClientNav = !isAdmin && role === 'client'
  const showUsersNav = canManageOrgUsers(isAdmin, isOrgAdmin)
  const showSettingsNav =
    !isClientNav &&
    (isAdmin ||
      isOrgAdmin ||
      isNavAllowed('/configuracoes', role, isAdmin, modulePermissions, isOrgAdmin))
  const navGroups = isClientNav ? CLIENT_NAV_GROUPS : NAV_GROUPS
  const closeButtonRef = useRef<HTMLButtonElement>(null)

  // Collapsed: mark Vale (quadrado). Expandido: logo da pasta (whitelabel) ou Vale.
  const sidebarLogoSrc = collapsed
    ? activeOrg?.logoUrl || '/vale-mark.svg'
    : activeOrg?.logoUrl || VALE_BRAND.logoSrc
  const sidebarFallback = collapsed ? '/vale-mark.svg' : VALE_BRAND.logoSrc

  useEffect(() => {
    if (!open) return

    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    closeButtonRef.current?.focus()

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKeyDown)

    return () => {
      document.body.style.overflow = previousOverflow
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [open, onClose])

  const expandIfCollapsed = () => {
    if (collapsed) onExpand()
  }

  return (
    <>
      <div
        className={cn(
          'fixed inset-0 z-40 bg-black/50 backdrop-blur-[2px] transition-opacity lg:hidden',
          open ? 'opacity-100' : 'pointer-events-none opacity-0',
        )}
        onClick={onClose}
        aria-hidden={!open}
      />
      <aside
        aria-label="Navegação principal"
        className={cn(
          'fixed top-0 bottom-0 left-0 z-50 flex h-dvh min-h-dvh flex-col border-r border-border/70 bg-sidebar text-sidebar-foreground shadow-[4px_0_24px_rgba(0,0,0,0.12)] transition-all duration-200',
          collapsed ? 'w-[72px]' : 'w-64',
          open ? 'translate-x-0' : '-translate-x-full lg:translate-x-0',
        )}
        onClick={expandIfCollapsed}
      >
        <div
          className={cn(
            'flex h-16 shrink-0 items-center border-b border-white/8 px-2.5',
            collapsed ? 'justify-center' : 'gap-2',
          )}
        >
          <Link
            to={isClientNav ? clientHomePath() : '/'}
            onClick={(event) => {
              event.stopPropagation()
              if (collapsed) onExpand()
              onClose()
            }}
            className={cn(
              'inline-flex shrink-0 items-center overflow-hidden rounded-lg transition-opacity hover:opacity-90',
              collapsed
                ? 'h-9 w-9 justify-center'
                : 'h-12 max-w-[calc(100%-2.75rem)]',
            )}
            aria-label="Ir para a página inicial"
            title="Página inicial"
          >
            <SafeLogo
              src={sidebarLogoSrc}
              fallbackSrc={
                activeOrg?.logoUrl && sidebarLogoSrc === activeOrg.logoUrl
                  ? sidebarFallback
                  : undefined
              }
              alt=""
              className={cn(
                'block rounded-lg object-contain',
                collapsed ? 'h-9 w-9' : 'h-12 w-auto max-h-12 max-w-full',
              )}
            />
          </Link>
          <button
            ref={closeButtonRef}
            type="button"
            className="cursor-pointer rounded-md p-1 text-sidebar-foreground/80 lg:hidden"
            onClick={(event) => {
              event.stopPropagation()
              onClose()
            }}
            aria-label="Fechar menu"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <nav className="scrollbar-thin min-h-0 flex-1 space-y-4 overflow-y-auto px-2.5 py-4">
          {isAdmin && !isClientNav ? (
            <div className="space-y-1">
              {!collapsed ? (
                <p className="px-3 pb-1 text-[10px] font-semibold uppercase tracking-wider text-sidebar-foreground/45">
                  Admin
                </p>
              ) : null}
              <NavLink
                to="/empresas/pastas"
                onClick={() => {
                  if (collapsed) onExpand()
                  onClose()
                }}
                className={({ isActive }) =>
                  cn(
                    'group relative flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-all duration-150',
                    collapsed && 'justify-center px-2',
                    isActive
                      ? 'bg-sidebar-accent text-sidebar-accent-foreground shadow-sm'
                      : 'text-sidebar-foreground/70 hover:bg-sidebar-accent/50 hover:text-white',
                  )
                }
                title="Pastas de clientes"
              >
                <Building2 className="h-4 w-4 shrink-0" />
                {!collapsed ? <span className="truncate">Pastas de clientes</span> : null}
              </NavLink>
            </div>
          ) : null}
          {navGroups.map((group, groupIndex) => {
            const visibleItems = group.items.filter(
              (item) =>
                isClientNav ||
                isNavAllowed(item.to, role, isAdmin, modulePermissions, isOrgAdmin),
            )
            if (visibleItems.length === 0) return null

            return (
              <div
                key={group.label ?? `group-${groupIndex}`}
                className={cn(
                  'space-y-1',
                  collapsed && groupIndex > 0 && 'border-t border-white/8 pt-3',
                )}
              >
                {!collapsed && group.label ? (
                  <p className="px-3 pb-1 text-[10px] font-semibold uppercase tracking-wider text-sidebar-foreground/45">
                    {group.label}
                  </p>
                ) : null}
                {visibleItems.map((item) => {
                  const Icon = icons[item.icon]
                  return (
                    <div key={item.to} className="contents">
                      <NavLink
                        to={item.to}
                        end={item.to === '/'}
                        onClick={() => {
                          if (collapsed) onExpand()
                          onClose()
                        }}
                        className={({ isActive }) =>
                          cn(
                            'group relative flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-all duration-150',
                            collapsed && 'justify-center px-2',
                            isActive
                              ? 'bg-sidebar-accent text-sidebar-accent-foreground shadow-sm'
                              : 'text-sidebar-foreground/70 hover:bg-sidebar-accent/50 hover:text-white',
                          )
                        }
                        title={item.label}
                      >
                        {({ isActive }) => (
                          <>
                            {isActive ? (
                              <span className="absolute top-1/2 left-0 h-5 w-0.5 -translate-y-1/2 rounded-r-full bg-brand" />
                            ) : null}
                            <Icon
                              className={cn(
                                'h-4 w-4 shrink-0 transition-colors',
                                isActive ? 'text-brand' : 'group-hover:text-white/90',
                              )}
                            />
                            {!collapsed ? <span className="truncate">{item.label}</span> : null}
                          </>
                        )}
                      </NavLink>
                      {item.to === '/' && showUsersNav && !isClientNav ? (
                        <>
                          <NavLink
                            to="/funcionarios"
                            onClick={() => {
                              if (collapsed) onExpand()
                              onClose()
                            }}
                            className={({ isActive }) =>
                              cn(
                                'group relative flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-all duration-150',
                                collapsed && 'justify-center px-2',
                                isActive
                                  ? 'bg-sidebar-accent text-sidebar-accent-foreground shadow-sm'
                                  : 'text-sidebar-foreground/70 hover:bg-sidebar-accent/50 hover:text-white',
                              )
                            }
                            title="Funcionários"
                          >
                            {({ isActive }) => (
                              <>
                                {isActive ? (
                                  <span className="absolute top-1/2 left-0 h-5 w-0.5 -translate-y-1/2 rounded-r-full bg-brand" />
                                ) : null}
                                <Users
                                  className={cn(
                                    'h-4 w-4 shrink-0 transition-colors',
                                    isActive ? 'text-brand' : 'group-hover:text-white/90',
                                  )}
                                />
                                {!collapsed ? (
                                  <span className="truncate">Funcionários</span>
                                ) : null}
                              </>
                            )}
                          </NavLink>
                          <NavLink
                            to="/clientes"
                            onClick={() => {
                              if (collapsed) onExpand()
                              onClose()
                            }}
                            className={({ isActive }) =>
                              cn(
                                'group relative flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-all duration-150',
                                collapsed && 'justify-center px-2',
                                isActive
                                  ? 'bg-sidebar-accent text-sidebar-accent-foreground shadow-sm'
                                  : 'text-sidebar-foreground/70 hover:bg-sidebar-accent/50 hover:text-white',
                              )
                            }
                            title="Clientes"
                          >
                            {({ isActive }) => (
                              <>
                                {isActive ? (
                                  <span className="absolute top-1/2 left-0 h-5 w-0.5 -translate-y-1/2 rounded-r-full bg-brand" />
                                ) : null}
                                <Contact
                                  className={cn(
                                    'h-4 w-4 shrink-0 transition-colors',
                                    isActive ? 'text-brand' : 'group-hover:text-white/90',
                                  )}
                                />
                                {!collapsed ? (
                                  <span className="truncate">Clientes</span>
                                ) : null}
                              </>
                            )}
                          </NavLink>
                        </>
                      ) : null}
                    </div>
                  )
                })}
              </div>
            )
          })}
          {showSettingsNav ? (
            <div className="space-y-1">
              <NavLink
                to="/configuracoes"
                end
                onClick={(event) => {
                  event.stopPropagation()
                  if (collapsed) onExpand()
                  onClose()
                }}
                className={({ isActive }) =>
                  cn(
                    'group relative flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-all duration-150',
                    collapsed && 'justify-center px-2',
                    isActive
                      ? 'bg-sidebar-accent text-sidebar-accent-foreground shadow-sm'
                      : 'text-sidebar-foreground/70 hover:bg-sidebar-accent/50 hover:text-white',
                  )
                }
                title="Configurações"
              >
                {({ isActive }) => (
                  <>
                    {isActive ? (
                      <span className="absolute top-1/2 left-0 h-5 w-0.5 -translate-y-1/2 rounded-r-full bg-brand" />
                    ) : null}
                    <Settings
                      className={cn(
                        'h-4 w-4 shrink-0 transition-colors',
                        isActive ? 'text-brand' : 'group-hover:text-white/90',
                      )}
                    />
                    {!collapsed ? <span className="truncate">Configurações</span> : null}
                  </>
                )}
              </NavLink>
            </div>
          ) : null}
        </nav>

        <div className="shrink-0 border-t border-white/8 p-2.5">
          <button
            type="button"
            className={cn(
              'hidden w-full cursor-pointer items-center justify-center gap-2 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors lg:flex',
              'text-sidebar-foreground/70 hover:bg-sidebar-accent/50 hover:text-white',
              collapsed && 'px-2',
            )}
            onClick={(event) => {
              event.stopPropagation()
              onToggleCollapse()
            }}
            aria-label={collapsed ? 'Expandir menu' : 'Recolher menu'}
            title={collapsed ? 'Expandir menu' : 'Recolher menu'}
          >
            <PanelLeft
              className={cn('h-4 w-4 shrink-0 transition-transform', collapsed && 'rotate-180')}
            />
            {!collapsed ? <span>Recolher menu</span> : null}
          </button>
        </div>
      </aside>
    </>
  )
}
