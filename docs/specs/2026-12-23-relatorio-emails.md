# Relatório — e-mails Resend (23/12/2026)

**Spec:** `docs/specs/2026-12-23-emails-resend.md`  
**Commit:** `2e31822`  
**Preview:** https://programa-visitas-72be9.web.app/configuracoes/emails

## O que mudou

- Remetente visível: **Promover Experience**, não o local-part `convites@`.
- Assunto de convite só no convite de conta (`Convite para {empresa}` ou `Convite para o evento: …`). Orçamento, NF, tarefa, cadastro e inscrição usam o próprio título.
- Botão HTML alinhado à URL (Aceitar convite / Confirmar orçamento / Abrir contas a pagar / Confirmar presença / Abrir experiência…). Nunca “Aceitar convite” fora do convite.
- Envelope HTML único (marca + preheader = assunto) em todos os envios Resend, inclusive os que iam só em texto.
- Tela de log de e-mails mostra a tabela de copy.

## Prints

### 1. Copy por tipo

![Assuntos e botões](screenshots/2026-12-23-01-email-copy.png)

### 2. Log de envios

![Log de e-mails](screenshots/2026-12-23-02-email-logs.png)

## Deploy

- Firebase Hosting + functions `sendInviteEmail`, `dispatchNotificationEmail`, `sendVisitSummaryEmail`, `decideBudgetItem`, `reviseBudgetItem`, `confirmBudgetItemEmail`, `onFinanceItemPayableUpdated`, `onVisitGuestLinkWritten`, `reviewCommunityRegistration`, `sendDailyOperationalReminders`.
- Apache oficial não republicado neste passo.
