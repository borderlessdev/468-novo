import { useEffect, useMemo, useState } from 'react'
import { Navigate } from 'react-router-dom'
import { Bot, ChevronLeft, ChevronRight, Mail } from 'lucide-react'
import { PageHeader, EmptyState } from '@/components/shared/PageHeader'
import { AppSelect } from '@/components/shared/AppSelect'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Label } from '@/components/ui/label'
import { Skeleton } from '@/components/ui/skeleton'
import { useAuth } from '@/contexts/AuthContext'
import { cn, formatDateTime } from '@/lib/utils'
import { EMAIL_COPY_CATALOG } from '@/lib/emailCopyCatalog'
import { listEmailLogs } from '@/services/emailLogs'
import { findUserByEmail, getUsersByIds } from '@/services/users'
import type { EmailLog, EmailLogKind, UserProfile } from '@/types'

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

function isSystemSender(uid: string | undefined): boolean {
  return !uid || uid === 'system'
}

function initialsOf(name: string): string {
  const base = name.includes('@') ? name.split('@')[0].replace(/[._-]+/g, ' ') : name
  const letters = base
    .split(' ')
    .filter(Boolean)
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase()
  return letters || '?'
}

function PersonCircle({
  name,
  photoURL,
  system,
  title,
  className,
  extraCount = 0,
}: {
  name: string
  photoURL?: string
  system?: boolean
  title: string
  className?: string
  extraCount?: number
}) {
  return (
    <span className={cn('relative', className)} title={title}>
      <Avatar className="h-9 w-9 ring-2 ring-background">
        {photoURL ? <AvatarImage src={photoURL} alt={name} className="object-cover" /> : null}
        <AvatarFallback
          className={cn(
            'text-xs font-semibold',
            system ? 'bg-primary/10 text-primary' : 'bg-muted text-muted-foreground',
          )}
        >
          {system ? <Bot className="h-4 w-4" /> : initialsOf(name)}
        </AvatarFallback>
      </Avatar>
      {extraCount > 0 ? (
        <span className="absolute -bottom-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-foreground px-1 text-[10px] font-semibold text-background ring-2 ring-background">
          +{extraCount}
        </span>
      ) : null}
    </span>
  )
}

export function EmailLogsPage() {
  const { user, isAdmin, isClient } = useAuth()
  const [logs, setLogs] = useState<EmailLog[]>([])
  const [loading, setLoading] = useState(true)
  const [kindFilter, setKindFilter] = useState<EmailLogKind | 'todos'>('todos')
  const [page, setPage] = useState(0)
  const [profilesByUid, setProfilesByUid] = useState<Record<string, UserProfile | null>>({})
  const [profilesByEmail, setProfilesByEmail] = useState<Record<string, UserProfile | null>>({})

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
  const pageItems = useMemo(
    () => filtered.slice(currentPage * PAGE_SIZE, currentPage * PAGE_SIZE + PAGE_SIZE),
    [filtered, currentPage],
  )

  useEffect(() => {
    const missingUids = [
      ...new Set(
        pageItems
          .map((log) => log.createdBy)
          .filter((uid) => uid && !isSystemSender(uid) && !(uid in profilesByUid)),
      ),
    ]
    const missingEmails = [
      ...new Set(
        pageItems
          .map((log) => log.to[0]?.trim().toLowerCase())
          .filter((email): email is string => Boolean(email) && !(email! in profilesByEmail)),
      ),
    ]
    if (missingUids.length === 0 && missingEmails.length === 0) return
    let cancelled = false
    void (async () => {
      const [senders, recipients] = await Promise.all([
        getUsersByIds(missingUids).catch(() => [] as UserProfile[]),
        Promise.all(
          missingEmails.map((email) =>
            findUserByEmail(email)
              .then((profile) => [email, profile] as const)
              .catch(() => [email, null] as const),
          ),
        ),
      ])
      if (cancelled) return
      setProfilesByUid((current) => {
        const next = { ...current }
        missingUids.forEach((uid) => {
          next[uid] = senders.find((profile) => profile.uid === uid) ?? null
        })
        return next
      })
      setProfilesByEmail((current) => {
        const next = { ...current }
        recipients.forEach(([email, profile]) => {
          next[email] = profile
        })
        return next
      })
    })()
    return () => {
      cancelled = true
    }
  }, [pageItems, profilesByUid, profilesByEmail])

  if (isClient) {
    return <Navigate to="/configuracoes" replace />
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Log de e-mails"
        description="Histórico de envios. O remetente visível é Promover Experience — o assunto e o botão seguem o tipo, não “convite”."
      />

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Assuntos e botões (Resend)</CardTitle>
          <CardDescription>
            Remetente: Promover Experience. Só o convite de conta usa a palavra “convite” no
            assunto e no botão Aceitar convite.
          </CardDescription>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead>
              <tr className="border-b text-xs text-muted-foreground">
                <th className="pb-2 pr-3 font-medium">Tipo</th>
                <th className="pb-2 pr-3 font-medium">De</th>
                <th className="pb-2 pr-3 font-medium">Assunto</th>
                <th className="pb-2 font-medium">Botão</th>
              </tr>
            </thead>
            <tbody>
              {EMAIL_COPY_CATALOG.map((row) => (
                <tr key={`${row.kind}-${row.label}`} className="border-b last:border-0">
                  <td className="py-2.5 pr-3 align-top font-medium">{row.label}</td>
                  <td className="py-2.5 pr-3 align-top">{row.from}</td>
                  <td className="py-2.5 pr-3 align-top text-muted-foreground">{row.subject}</td>
                  <td className="py-2.5 align-top">{row.cta}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>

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
                {pageItems.map((log) => {
                  const sender = log.createdBy ? profilesByUid[log.createdBy] : undefined
                  const recipientEmail = log.to[0]?.trim().toLowerCase() ?? ''
                  const recipient = recipientEmail ? profilesByEmail[recipientEmail] : undefined
                  const systemSender = !sender && isSystemSender(log.createdBy)
                  const senderName = sender?.name || (systemSender ? 'Sistema' : 'Remetente')
                  const recipientName = recipient?.name || log.to[0] || 'Destinatário'
                  return (
                    <li
                      key={log.id}
                      className="flex items-center gap-3 rounded-lg border px-3 py-2.5"
                    >
                      <div className="flex shrink-0 items-center">
                        <PersonCircle
                          name={senderName}
                          photoURL={sender?.photoURL}
                          system={systemSender}
                          title={`De: ${senderName}`}
                        />
                        <PersonCircle
                          name={recipientName}
                          photoURL={recipient?.photoURL}
                          title={`Para: ${log.to.join(', ') || recipientName}`}
                          className="-ml-3"
                          extraCount={log.to.length - 1}
                        />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-medium">{log.subject}</p>
                        <p className="mt-1 text-xs text-muted-foreground">
                          {senderName} → {log.to.join(', ') || '—'}
                          {' · '}
                          {emailLogKindLabel(log.kind)}
                          {' · '}
                          {emailLogStatusLabel(log.status)}
                          {' · '}
                          {formatLogDate(log.createdAt)}
                        </p>
                      </div>
                    </li>
                  )
                })}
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
