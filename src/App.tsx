import { lazy, Suspense } from 'react'
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { Toaster } from 'sonner'
import { AuthProvider } from '@/contexts/AuthContext'
import { OrgProvider } from '@/contexts/OrgContext'
import { ThemeProvider } from '@/contexts/ThemeContext'
import { AppShell } from '@/components/layout/AppShell'
import { TrashToastNavigator } from '@/components/shared/TrashToastNavigator'
import {
  ProtectedRoute,
  PublicOnlyRoute,
} from '@/components/layout/ProtectedRoute'
import { LoginPage } from '@/pages/LoginPage'
import { RegisterPage } from '@/pages/RegisterPage'
import { ResetPasswordPage } from '@/pages/ResetPasswordPage'
import { GuestPortalPage } from '@/pages/GuestPortalPage'
import { CommunityConfirmationPage } from '@/pages/CommunityConfirmationPage'
import { BudgetEmailConfirmPage } from '@/pages/BudgetEmailConfirmPage'
import { PrivacyPolicyPage } from '@/pages/PrivacyPolicyPage'
import { Skeleton } from '@/components/ui/skeleton'
import { MasterShell } from '@/components/layout/MasterShell'

const DashboardPage = lazy(() =>
  import('@/pages/DashboardPage').then((m) => ({ default: m.DashboardPage })),
)
const OperationsPage = lazy(() =>
  import('@/pages/OperationsPage').then((m) => ({ default: m.OperationsPage })),
)
const VisitDetailPage = lazy(() =>
  import('@/pages/VisitDetailPage').then((m) => ({ default: m.VisitDetailPage })),
)
const VisitsPage = lazy(() =>
  import('@/pages/VisitsPage').then((m) => ({ default: m.VisitsPage })),
)
const VisitorsPage = lazy(() =>
  import('@/pages/VisitorsPage').then((m) => ({ default: m.VisitorsPage })),
)
const AgendaPage = lazy(() =>
  import('@/pages/AgendaPage').then((m) => ({ default: m.AgendaPage })),
)
const PlanningPage = lazy(() =>
  import('@/pages/PlanningPage').then((m) => ({ default: m.PlanningPage })),
)
const BudgetPage = lazy(() =>
  import('@/pages/BudgetPage').then((m) => ({ default: m.BudgetPage })),
)
const FinancePage = lazy(() =>
  import('@/pages/FinancePage').then((m) => ({ default: m.FinancePage })),
)
const RevenuePage = lazy(() =>
  import('@/pages/RevenuePage').then((m) => ({ default: m.RevenuePage })),
)
const ReportsPage = lazy(() =>
  import('@/pages/ReportsPage').then((m) => ({ default: m.ReportsPage })),
)
const EmailLogsPage = lazy(() =>
  import('@/pages/EmailLogsPage').then((m) => ({ default: m.EmailLogsPage })),
)
const NotificationsPage = lazy(() =>
  import('@/pages/NotificationsPage').then((m) => ({ default: m.NotificationsPage })),
)
const SettingsPage = lazy(() =>
  import('@/pages/SettingsPage').then((m) => ({ default: m.SettingsPage })),
)
const PayablesPage = lazy(() =>
  import('@/pages/PayablesPage').then((m) => ({ default: m.PayablesPage })),
)
const ProfilePage = lazy(() => import('@/pages/ProfilePage'))
const TrashPage = lazy(() =>
  import('@/pages/TrashPage').then((m) => ({ default: m.TrashPage })),
)
const HelpPage = lazy(() =>
  import('@/pages/HelpPage').then((m) => ({ default: m.HelpPage })),
)
const OrganizationsPage = lazy(() =>
  import('@/pages/OrganizationsPage').then((m) => ({ default: m.OrganizationsPage })),
)
const OrganizationsPastasPage = lazy(() =>
  import('@/pages/OrganizationsPastasPage').then((m) => ({
    default: m.OrganizationsPastasPage,
  })),
)
const OrganizationDetailPage = lazy(() =>
  import('@/pages/OrganizationDetailPage').then((m) => ({
    default: m.OrganizationDetailPage,
  })),
)
const MasterUsersPage = lazy(() =>
  import('@/pages/MasterUsersPage').then((m) => ({ default: m.MasterUsersPage })),
)
const MasterTrashPage = lazy(() =>
  import('@/pages/MasterTrashPage').then((m) => ({ default: m.MasterTrashPage })),
)
const ClientsPage = lazy(() =>
  import('@/pages/ClientsPage').then((m) => ({ default: m.ClientsPage })),
)
const UsersPage = lazy(() =>
  import('@/pages/UsersPage').then((m) => ({ default: m.UsersPage })),
)

function RouteFallback() {
  return (
    <div className="flex min-h-[40vh] items-center justify-center p-6">
      <div className="w-full max-w-md space-y-3">
        <Skeleton className="h-10 w-2/3" />
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-24 w-full" />
      </div>
    </div>
  )
}

function LegacyAgendaRedirect() {
  const { search } = useLocation()
  return <Navigate to={`/programacao${search}`} replace />
}

function LegacyVisitorsRedirect() {
  const { search } = useLocation()
  return <Navigate to={`/crm${search}`} replace />
}

function LegacyVisitsRedirect() {
  const { pathname, search } = useLocation()
  const rest = pathname.replace(/^\/visitas/, '') || ''
  return <Navigate to={`/experiencias${rest}${search}`} replace />
}

export default function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
      <OrgProvider>
      <BrowserRouter>
        <TrashToastNavigator />
        <Suspense fallback={<RouteFallback />}>
        <Routes>
          <Route element={<PublicOnlyRoute />}>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/cadastro" element={<RegisterPage />} />
            <Route path="/recuperar-senha" element={<ResetPasswordPage />} />
          </Route>

          <Route path="/privacidade" element={<PrivacyPolicyPage />} />
          <Route path="/portal/:token" element={<GuestPortalPage />} />
          <Route path="/confirmar-presenca/:token" element={<CommunityConfirmationPage />} />
          <Route path="/confirmar-orcamento/:token" element={<BudgetEmailConfirmPage />} />
          <Route
            path="/portal/:token/cracha"
            element={<GuestPortalPage mode="badge" />}
          />

          <Route element={<ProtectedRoute />}>
            <Route path="/empresas" element={<MasterShell />}>
              <Route index element={<OrganizationsPage />} />
              <Route path="pastas" element={<OrganizationsPastasPage />} />
              <Route path="administradores" element={<MasterUsersPage />} />
              <Route path="usuarios" element={<Navigate to="/empresas/administradores" replace />} />
              <Route path="perfil" element={<ProfilePage />} />
              <Route path="lixeira" element={<MasterTrashPage />} />
              <Route path="configuracoes" element={<SettingsPage />} />
              <Route path=":orgId" element={<OrganizationDetailPage />} />
            </Route>
            <Route element={<AppShell />}>
              <Route path="/" element={<DashboardPage />} />
              <Route path="/operacoes" element={<OperationsPage />} />
              <Route path="/experiencias" element={<VisitsPage />} />
              <Route path="/experiencias/:id" element={<VisitDetailPage />} />
              <Route path="/visitas" element={<LegacyVisitsRedirect />} />
              <Route path="/visitas/:id" element={<LegacyVisitsRedirect />} />
              <Route path="/programacao" element={<AgendaPage />} />
              <Route path="/agenda" element={<LegacyAgendaRedirect />} />
              <Route path="/crm" element={<VisitorsPage />} />
              <Route path="/visitantes" element={<LegacyVisitorsRedirect />} />
              <Route path="/planejamento" element={<PlanningPage />} />
              <Route path="/orcamento" element={<BudgetPage />} />
              <Route path="/financeiro" element={<FinancePage />} />
              <Route path="/contas-a-pagar" element={<PayablesPage />} />
              <Route path="/receitas" element={<RevenuePage />} />
              <Route path="/funcionarios" element={<UsersPage />} />
              <Route path="/clientes" element={<ClientsPage />} />
              <Route path="/membros" element={<Navigate to="/funcionarios" replace />} />
              <Route path="/usuarios" element={<Navigate to="/funcionarios" replace />} />
              <Route path="/relatorios" element={<ReportsPage />} />
              <Route path="/configuracoes" element={<SettingsPage />} />
              <Route path="/configuracoes/playbooks" element={<Navigate to="/" replace />} />
              <Route path="/configuracoes/notificacoes" element={<NotificationsPage />} />
              <Route path="/configuracoes/emails" element={<EmailLogsPage />} />
              <Route path="/perfil" element={<ProfilePage />} />
              <Route path="/configuracoes/lixeira" element={<TrashPage />} />
              <Route path="/assistente" element={<HelpPage />} />
              <Route path="/ajuda" element={<HelpPage />} />
            </Route>
          </Route>

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
        </Suspense>
      </BrowserRouter>
      <Toaster richColors closeButton position="top-right" />
      </OrgProvider>
      </AuthProvider>
    </ThemeProvider>
  )
}
