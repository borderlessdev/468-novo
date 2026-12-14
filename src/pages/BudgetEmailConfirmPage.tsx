import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { BUDGET_EMAIL_CONFIRMED_KEY, confirmBudgetItemEmail } from '@/services/budgets'

/**
 * Link do e-mail: confirma o orçamento e redireciona para /orcamento com modal de sucesso.
 */
export function BudgetEmailConfirmPage() {
  const { token = '' } = useParams<{ token: string }>()
  const navigate = useNavigate()
  const [error, setError] = useState('')

  useEffect(() => {
    let cancelled = false
    void (async () => {
      try {
        const result = await confirmBudgetItemEmail(token)
        if (cancelled) return
        try {
          sessionStorage.setItem(
            BUDGET_EMAIL_CONFIRMED_KEY,
            JSON.stringify({
              budgetId: result.budgetId || '',
              at: Date.now(),
            }),
          )
        } catch {
          /* ignore */
        }
        const params = new URLSearchParams({ emailConfirmed: '1' })
        if (result.budgetId) params.set('budgetId', result.budgetId)
        navigate(`/orcamento?${params.toString()}`, { replace: true })
      } catch (err) {
        if (cancelled) return
        setError(
          err instanceof Error ? err.message : 'Não foi possível confirmar o orçamento por e-mail.',
        )
      }
    })()
    return () => {
      cancelled = true
    }
  }, [token, navigate])

  return (
    <main className="vale-portal-shell flex min-h-dvh items-center justify-center p-4">
      <Card className="w-full max-w-md">
        <CardHeader className="text-center">
          <CardTitle>Confirmação de orçamento</CardTitle>
          <CardDescription>
            {error
              ? 'Não foi possível concluir a confirmação.'
              : 'Confirmando seu orçamento por e-mail…'}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {error ? (
            <div className="space-y-4 text-center">
              <p className="text-sm text-destructive">{error}</p>
              <Button asChild variant="outline" className="w-full">
                <Link to="/orcamento">Ir para Orçamentos</Link>
              </Button>
            </div>
          ) : (
            <div className="flex items-center justify-center gap-2 py-6 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" />
              Aguarde um momento
            </div>
          )}
        </CardContent>
      </Card>
    </main>
  )
}
