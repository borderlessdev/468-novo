/** Copy visível no log — espelha functions/src/emailLayout.ts e os senders Resend. */
export const EMAIL_COPY_CATALOG: {
  kind: string
  label: string
  from: string
  subject: string
  cta: string
}[] = [
  {
    kind: 'invite',
    label: 'Convite (equipe)',
    from: 'Promover Experience',
    subject: 'Convite para {empresa} — Promover Experience',
    cta: 'Aceitar convite',
  },
  {
    kind: 'invite',
    label: 'Convite (cliente)',
    from: 'Promover Experience',
    subject: 'Convite para o evento: {título} — Promover Experience',
    cta: 'Abrir orçamento da visita',
  },
  {
    kind: 'budget_decision',
    label: 'Orçamento',
    from: 'Promover Experience',
    subject: 'Confirme o orçamento / Orçamento aprovado — {visita}',
    cta: 'Confirmar orçamento ou Abrir orçamento',
  },
  {
    kind: 'notification',
    label: 'Contas a pagar / lembretes',
    from: 'Promover Experience',
    subject: 'Conta pronta para pagamento, Tarefa atrasada, NF atrasada…',
    cta: 'Abrir contas a pagar, planejamento, financeiro…',
  },
  {
    kind: 'visitor_registration_confirm',
    label: 'Cadastro do visitante',
    from: 'Promover Experience',
    subject: 'Cadastro confirmado — {visita}',
    cta: 'Sem botão (só confirmação)',
  },
  {
    kind: 'community_registration',
    label: 'Inscrição comunidade',
    from: 'Promover Experience',
    subject: 'Inscrição aprovada — {visita}',
    cta: 'Confirmar presença',
  },
]
