import { useEffect, useMemo, useState } from 'react'
import { Navigate } from 'react-router-dom'
import { ChevronLeft, ChevronRight, Mail } from 'lucide-react'
import { PageHeader, EmptyState } from '@/components/shared/PageHeader'
import { AppSelect } from '@/components/shared/AppSelect'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Label } from '@/components/ui/label'
import { Skeleton } from '@/components/ui/skeleton'
import { useAuth } from '@/contexts/AuthContext'
import { formatDateTime } from '@/lib/utils'
import { listEmailLogs } from '@/services/emailLogs'
import type { EmailLog, EmailLogKind } from '@/types'

const PAGE_SIZE = 20

const EMAIL_LOG_KIND_OPTIONS: { value: EmailLogKind | 'todos'; label: string }[] = [
  { value: 'todos', label: 'Todos os tipos' },
  { value: 'invite', label: 'Convite' },
  { value: 'visit_summary', label: 'Resumo de visita' },
  { value: 'visitor_registration_confirm', label: 'Confirmação de visitante' },
  { value: 'visitor_registration_owner', label: 'Cadastro (organizador)' },
  { value: 'notification', label: 'Notificação' },
  { value: 'community_registration', label: 'Inscrição comunidade' },
  { value: 'budget_decision', label: 'Decisão de orçamento' },
]

function emailLogKindLabel(kind: EmailLogKind | string): string {
  return EMAIL_LOG_KIND_OPTIONS.find((option) => option.value === kind)?.label ?? kind
}

function emailLogStatusLabel(status: string): string {
  switch (status) {
    case 'sent':
      return 'Enviado'
    case 'queued':
      return 'Na fila'
    case 'mailto':
      return 'Mailto'
    case 'failed':
      return 'Falhou'
    default:
      return status
  }
}

function formatLogDate(value: unknown): string {
  if (value && typeof value === 'object' && 'toDate' in value) {
    return formatDateTime((value as { toDate: () => Date }).toDate())
  }
  if (typeof value === 'string' || value instanceof Date) {
    return formatDateTime(value)
  }
  return '—'
}

export function EmailLogsPage() {
  const { user, isAdmin, isClient } = useAuth()
  const [logs, setLogs] = useState<EmailLog[]>([])
  const [loading, setLoading] = useState(true)
  const [kindFilter, setKindFilter] = useState<EmailLogKind | 'todos'>('todos')
  const [page, setPage] = useState(0)

  useEffect(() => {
    if (!user || isClient) return
    setLoading(true)
    void listEmailLogs(user.uid, isAdmin)
      .then(setLogs)
      .catch(console.error)
      .finally(() => setLoading(false))
  }, [user, isAdmin, isClient])

  useEffect(() => {
    setPage(0)
  }, [kindFilter])

  const filtered = useMemo(
    () => (kindFilter === 'todos' ? logs : logs.filter((log) => log.kind === kindFilter)),
    [kindFilter, logs],
  )

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))
  const currentPage = Math.min(page, pageCount - 1)
  const pageItems = filtered.slice(
    currentPage * PAGE_SIZE,
    currentPage * PAGE_SIZE + PAGE_SIZE,
  )

  if (isClient) {
    return <Navigate to="/configuracoes" replace />
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Log de e-mails"
        description="Histórico de envios (resumo, convites e outros alertas)."
      />

      <Card>
        <CardHeader className="gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="space-y-1.5">
            <CardTitle className="flex items-center gap-2 text-base">
              <Mail className="h-5 w-5" />
              Envios registrados
            </CardTitle>
            <CardDescription>
              {loading
                ? 'Carregando…'
                : `${filtered.length} ${filtered.length === 1 ? 'registro' : 'registros'}`}
            </CardDescription>
          </div>
          <div className="w-full space-y-1.5 sm:w-64">
            <Label htmlFor="email-logs-kind" className="text-xs text-muted-foreground">
              Tipo
            </Label>
            <AppSelect
              id="email-logs-kind"
              value={kindFilter}
              onValueChange={(value) => setKindFilter(value as EmailLogKind | 'todos')}
              placeholder="Filtrar por tipo"
              emptyMessage="Nenhum tipo disponível."
              options={EMAIL_LOG_KIND_OPTIONS.map((option) => ({
                value: option.value,
                label: option.label,
              }))}
            />
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {loading ? (
            <div className="space-y-2">
              {Array.from({ length: 5 }).map((_, i) => (
                <Skeleton key={i} className="h-14 w-full rounded-lg" />
              ))}
            </div>
          ) : filtered.length === 0 ? (
            <EmptyState
              icon={Mail}
              title="Nenhum envio registrado"
              description={
                kindFilter === 'todos'
                  ? 'Quando e-mails forem enviados, eles aparecem aqui.'
                  : `Nenhum registro do tipo “${emailLogKindLabel(kindFilter)}”.`
              }
              compact
            />
          ) : (
            <>
              <ul className="space-y-2 text-sm">
                {pageItems.map((log) => (
                  <li key={log.id} className="rounded-lg border px-3 py-2.5">
                    <p className="font-medium">{log.subject}</p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {log.to.join(', ') || '—'}
                      {' · '}
                      {emailLogKindLabel(log.kind)}
                      {' · '}
                      {emailLogStatusLabel(log.status)}
                      {' · '}
                      {formatLogDate(log.createdAt)}
                    </p>
                  </li>
                ))}
              </ul>

              <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
                <p className="text-xs text-muted-foreground">
                  Página {currentPage + 1} de {pageCount}
                  {' · '}
                  {PAGE_SIZE} por página
                </p>
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={currentPage <= 0}
                    onClick={() => setPage((value) => Math.max(0, value - 1))}
                  >
                    <ChevronLeft className="h-4 w-4" />
                    Anterior
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={currentPage >= pageCount - 1}
                    onClick={() =>
                      setPage((value) => Math.min(pageCount - 1, value + 1))
                    }
                  >
                    Próxima
                    <ChevronRight className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
