import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { CheckCircle2, Globe, Loader2, MailCheck } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { SafeLogo } from '@/components/SafeLogo'
import { formatCurrency, formatDateTime } from '@/lib/utils'
import {
  confirmBudgetItemEmail,
  getBudgetEmailConfirmation,
  type BudgetEmailConfirmationPreview,
} from '@/services/budgets'

type PageState = 'loading' | 'ready' | 'confirming' | 'confirmed' | 'error'

export function BudgetEmailConfirmPage() {
  const { token = '' } = useParams<{ token: string }>()
  const [state, setState] = useState<PageState>('loading')
  const [data, setData] = useState<BudgetEmailConfirmationPreview | null>(null)
  const [confirmedAt, setConfirmedAt] = useState<string | undefined>(undefined)
  const [message, setMessage] = useState('')

  useEffect(() => {
    void (async () => {
      try {
        const loaded = await getBudgetEmailConfirmation(token)
        setData(loaded)
        if (loaded.emailConfirmationStatus === 'confirmed') {
          setConfirmedAt(loaded.emailConfirmedAt)
          setState('confirmed')
        } else {
          setState('ready')
        }
      } catch (error) {
        setMessage(
          error instanceof Error ? error.message : 'Link de confirmação indisponível ou expirado.',
        )
        setState('error')
      }
    })()
  }, [token])

  const handleConfirm = async () => {
    setState('confirming')
    try {
      const result = await confirmBudgetItemEmail(token)
      setConfirmedAt(result.emailConfirmedAt)
      setState('confirmed')
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : 'Não foi possível concluir a confirmação.',
      )
      setState('error')
    }
  }

  return (
    <main className="vale-portal-shell flex min-h-dvh items-center justify-center p-4">
      <Card className="w-full max-w-lg">
        <CardHeader className="items-center text-center">
          {data?.orgLogoUrl ? (
            <SafeLogo
              src={data.orgLogoUrl}
              alt={data.orgName}
              className="h-12 w-auto max-w-40 object-contain"
            />
          ) : null}
          <CardTitle>Confirmação de orçamento por e-mail</CardTitle>
          <CardDescription>
            2ª etapa de confirmação para validar sua aprovação junto à empresa.
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-5">
          {state === 'loading' ? (
            <div className="flex items-center justify-center gap-2 py-6 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" />
              Carregando orçamento…
            </div>
          ) : null}

          {state === 'error' ? (
            <div className="space-y-4 text-center">
              <p className="text-sm text-destructive">{message}</p>
              <Button asChild variant="outline" className="w-full">
                <Link to="/orcamento">Ir para Orçamentos</Link>
              </Button>
            </div>
          ) : null}

          {data && state !== 'error' ? (
            <>
              <div className="space-y-2 rounded-xl border border-border/70 bg-muted/30 p-4 text-sm">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-muted-foreground">Empresa</span>
                  <span className="font-medium text-foreground">{data.orgName}</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-muted-foreground">Visita</span>
                  <span className="font-medium text-foreground">{data.visitTitle}</span>
                </div>
                <div className="border-t border-border/60 pt-2">
                  <p className="text-xs text-muted-foreground">Item</p>
                  <p className="mt-0.5 whitespace-pre-wrap font-medium text-foreground">
                    {data.description}
                  </p>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-2 text-xs text-muted-foreground">
                  <span>
                    Qtd.: <strong className="text-foreground">{data.quantity}</strong> · Unit.:{' '}
                    <strong className="text-foreground">{formatCurrency(data.unitAmount)}</strong>
                  </span>
                  <span className="text-sm font-semibold text-foreground">
                    {formatCurrency(data.lineAmount)}
                  </span>
                </div>
              </div>

              <div className="grid gap-2 sm:grid-cols-2">
                <div className="flex items-start gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-800 dark:text-emerald-200">
                  <Globe className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <div>
                    <p className="font-semibold">1ª confirmação · Pelo site</p>
                    <p className="opacity-85">
                      {data.siteApprovedAt ? formatDateTime(data.siteApprovedAt) : 'Confirmado'}
                    </p>
                  </div>
                </div>
                <div
                  className={
                    state === 'confirmed'
                      ? 'flex items-start gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-800 dark:text-emerald-200'
                      : 'flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-200'
                  }
                >
                  <MailCheck className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <div>
                    <p className="font-semibold">2ª confirmação · Pelo e-mail</p>
                    <p className="opacity-85">
                      {state === 'confirmed'
                        ? confirmedAt
                          ? formatDateTime(confirmedAt)
                          : 'Confirmado'
                        : 'Aguardando seu clique abaixo'}
                    </p>
                  </div>
                </div>
              </div>

              {state === 'confirmed' ? (
                <div className="space-y-3 text-center">
                  <div className="flex flex-col items-center gap-1.5 text-emerald-700 dark:text-emerald-300">
                    <CheckCircle2 className="h-10 w-10" />
                    <p className="font-semibold">Orçamento confirmado por e-mail!</p>
                    <p className="text-xs text-muted-foreground">
                      A empresa foi notificada e o status foi atualizado.
                    </p>
                  </div>
                  <Button asChild variant="outline" className="w-full">
                    <Link to="/orcamento">Abrir meus orçamentos</Link>
                  </Button>
                </div>
              ) : (
                <Button
                  className="w-full"
                  disabled={state === 'confirming'}
                  onClick={() => void handleConfirm()}
                >
                  {state === 'confirming' ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      Confirmando…
                    </>
                  ) : (
                    'Confirmar orçamento novamente'
                  )}
                </Button>
              )}
            </>
          ) : null}
        </CardContent>
      </Card>
    </main>
  )
}
