import { useEffect, useState } from 'react'
import { Copy, UserPlus } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { AppSelect } from '@/components/shared/AppSelect'
import { Input } from '@/components/ui/input'
import { CLIENT_INVITE_SECTORS } from '@/lib/constants'
import { Label } from '@/components/ui/label'
import {
  createInvite,
  subscribePendingClientInvitesByVisit,
  cancelInvite,
} from '@/services/invites'
import type { Invite, Organization } from '@/types'

interface ClientInviteCardProps {
  orgId: string
  org: Organization | null
  createdBy: string
  /** Convite de cliente só é válido com visita/evento. */
  visitId: string
  visitTitle?: string
}

function whatsappStatusLabel(invite: Invite): string {
  if (invite.status === 'declined') return 'Recusado'
  switch (invite.whatsappSendStatus) {
    case 'sent':
      return 'WhatsApp enviado'
    case 'pending':
      return 'WhatsApp pendente'
    case 'skipped_no_provider':
      return 'WhatsApp não configurado'
    case 'skipped_no_phone':
      return 'Sem telefone'
    case 'error':
      return 'Falha no WhatsApp'
    default:
      return 'Aguardando aceite'
  }
}

export function ClientInviteCard({
  orgId,
  org: _org,
  createdBy,
  visitId,
  visitTitle,
}: ClientInviteCardProps) {
  const [email, setEmail] = useState('')
  const [phone, setPhone] = useState('')
  const [department, setDepartment] = useState('')
  const [inviting, setInviting] = useState(false)
  const [lastInvite, setLastInvite] = useState<{ id: string; link: string } | null>(null)
  const [pending, setPending] = useState<Invite[]>([])

  useEffect(() => {
    if (!orgId || !visitId) return
    const unsubscribe = subscribePendingClientInvitesByVisit(
      orgId,
      visitId,
      (invites) => {
        setPending(invites)
      },
      (error) => console.error('Não foi possível acompanhar os convites de cliente', error),
    )
    return () => {
      unsubscribe()
    }
  }, [orgId, visitId])

  const handleInvite = async () => {
    if (!email.trim() || !phone.trim() || !visitId) return
    setInviting(true)
    try {
      const created = await createInvite({
        email,
        phone,
        role: 'client',
        createdBy,
        orgId,
        visitId,
        department: department.trim() || undefined,
      })
      setLastInvite({ id: created.id, link: created.link })

      const channels: string[] = []
      if (created.emailSent) channels.push('e-mail')
      if (created.whatsappSent) channels.push('WhatsApp')
      if (channels.length > 0) {
        toast.success(`Convite enviado por ${channels.join(' e ')} para ${created.email}`)
      } else {
        toast.message('Convite criado', {
          description: [
            created.emailError ? `E-mail: ${created.emailError}` : null,
            created.whatsappError
              ? `WhatsApp: ${created.whatsappError}`
              : created.whatsappStatus === 'skipped_no_provider'
                ? 'WhatsApp Meta ainda não configurado — use o link abaixo'
                : null,
          ]
            .filter(Boolean)
            .join(' · ') || 'Copie o link abaixo',
        })
      }
      setEmail('')
      setPhone('')
      setDepartment('')
    } catch (error) {
      console.error(error)
      toast.error(error instanceof Error ? error.message : 'Não foi possível convidar')
    } finally {
      setInviting(false)
    }
  }

  const handleCancel = async (inviteId: string) => {
    try {
      await cancelInvite(inviteId)
      toast.success('Convite cancelado')
      if (lastInvite?.id === inviteId) setLastInvite(null)
    } catch (error) {
      console.error(error)
      toast.error('Não foi possível cancelar o convite')
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <UserPlus className="size-5" />
          Convidar cliente deste evento
        </CardTitle>
        <CardDescription>
          {visitTitle
            ? `Enviamos e-mail e WhatsApp. O cliente aceita pelo chat ou cria a conta pelo link e entra em “${visitTitle}”.`
            : 'Enviamos e-mail e WhatsApp. O cliente aceita pelo chat ou cria a conta pelo link e fica vinculado a este evento.'}{' '}
          Clientes não consomem o limite de usuários da empresa. Acesso somente a Orçamento e
          Planejamento.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <form
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault()
            void handleInvite()
          }}
        >
          <div className="space-y-2">
            <Label htmlFor="client-invite-email">E-mail *</Label>
            <Input
              id="client-invite-email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="cliente@empresa.com"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="client-invite-phone">WhatsApp *</Label>
            <Input
              id="client-invite-phone"
              type="tel"
              required
              autoComplete="tel"
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
              placeholder="(11) 98765-4321"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="client-invite-department">Setor (opcional)</Label>
            <AppSelect
              id="client-invite-department"
              value={department || '_none'}
              onValueChange={(val) => setDepartment(val === '_none' ? '' : val)}
              placeholder="Selecione o setor"
              leadingOption={{ value: '_none', label: 'Não informar' }}
              contentClassName="max-h-64"
              options={CLIENT_INVITE_SECTORS.map((sector) => ({
                value: sector,
                label: sector,
              }))}
            />
          </div>
          <Button
            type="submit"
            disabled={inviting || !email.trim() || !phone.trim() || !visitId}
          >
            {inviting ? 'Enviando…' : 'Enviar convite'}
          </Button>
        </form>

        {lastInvite ? (
          <div className="space-y-2 rounded-lg border bg-muted/40 p-3" role="status">
            <Label htmlFor="client-invite-link">Link do convite</Label>
            <div className="flex gap-2">
              <Input
                id="client-invite-link"
                readOnly
                value={lastInvite.link}
                className="font-mono text-xs"
              />
              <Button
                type="button"
                variant="outline"
                size="icon"
                onClick={() => {
                  void navigator.clipboard.writeText(lastInvite.link)
                  toast.success('Link copiado')
                }}
              >
                <Copy className="size-4" />
              </Button>
            </div>
          </div>
        ) : null}

        {pending.length > 0 ? (
          <div className="space-y-2">
            <p className="text-xs font-medium text-muted-foreground">
              Convites pendentes ({pending.length})
            </p>
            {pending.map((invite) => (
              <div
                key={invite.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 text-sm"
              >
                <div className="min-w-0">
                  <p className="truncate font-medium">{invite.email}</p>
                  <p className="text-xs text-muted-foreground">{whatsappStatusLabel(invite)}</p>
                </div>
                <Button type="button" variant="ghost" size="sm" onClick={() => void handleCancel(invite.id)}>
                  Cancelar
                </Button>
              </div>
            ))}
          </div>
        ) : null}
      </CardContent>
    </Card>
  )
}
