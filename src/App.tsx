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
import { DashboardPage } from '@/pages/DashboardPage'
import { OperationsPage } from '@/pages/OperationsPage'
import { VisitDetailPage } from '@/pages/VisitDetailPage'
import { VisitsPage } from '@/pages/VisitsPage'
import { VisitorsPage } from '@/pages/VisitorsPage'
import { AgendaPage } from '@/pages/AgendaPage'
import { PlanningPage } from '@/pages/PlanningPage'
import { BudgetPage } from '@/pages/BudgetPage'
import { FinancePage } from '@/pages/FinancePage'
import { RevenuePage } from '@/pages/RevenuePage'
import { ReportsPage } from '@/pages/ReportsPage'
import { EmailLogsPage } from '@/pages/EmailLogsPage'
import { NotificationsPage } from '@/pages/NotificationsPage'
import { SettingsPage } from '@/pages/SettingsPage'
import { PlaybooksPage } from '@/pages/PlaybooksPage'
import ProfilePage from '@/pages/ProfilePage'
import { TrashPage } from '@/pages/TrashPage'
import { HelpPage } from '@/pages/HelpPage'
import { OrganizationsPage } from '@/pages/OrganizationsPage'
import { OrganizationsPastasPage } from '@/pages/OrganizationsPastasPage'
import { OrganizationDetailPage } from '@/pages/OrganizationDetailPage'
import { MasterUsersPage } from '@/pages/MasterUsersPage'
import { MasterTrashPage } from '@/pages/MasterTrashPage'
import { ClientsPage } from '@/pages/ClientsPage'
import { UsersPage } from '@/pages/UsersPage'
import { MasterShell } from '@/components/layout/MasterShell'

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
              <Route path="/receitas" element={<RevenuePage />} />
              <Route path="/funcionarios" element={<UsersPage />} />
              <Route path="/clientes" element={<ClientsPage />} />
              <Route path="/membros" element={<Navigate to="/funcionarios" replace />} />
              <Route path="/usuarios" element={<Navigate to="/funcionarios" replace />} />
              <Route path="/relatorios" element={<ReportsPage />} />
              <Route path="/configuracoes" element={<SettingsPage />} />
              <Route path="/configuracoes/playbooks" element={<PlaybooksPage />} />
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
      </BrowserRouter>
      <Toaster richColors closeButton position="top-right" />
      </OrgProvider>
      </AuthProvider>
    </ThemeProvider>
  )
}
