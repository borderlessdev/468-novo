# Spec — assuntos e corpos dos e-mails (Resend)

**Data:** 23/12/2026  
**Área:** Functions (Resend) + log de e-mails no app  
**Problema:** a caixa de entrada trata quase tudo como “convite”. O remetente padrão é `convites@…` (o Gmail/Outlook mostram “convites” no lugar do nome). Alguns corpos/botões ainda falam em convite ou “abrir no sistema” mesmo quando o e-mail é orçamento, NF, tarefa ou cadastro.

---

## Objetivo

Todo e-mail transacional sai pelo Resend com:

1. **Remetente visível** `Promover Experience <endereço verificado>` — nunca o local-part `convites` como nome.
2. **Assunto** específico do tipo (convite só quando for convite de conta).
3. **Título, texto e botão** alinhados: o CTA descreve a ação real da URL.
4. **HTML** no mesmo envelope (marca + preheader = assunto), inclusive nos envios que hoje vão só em texto.

## Fora de escopo

- Trocar o domínio/verificação do Resend.
- Novo provedor além do Resend.
- Redesign visual pesado / marca Vale no template.
- WhatsApp / SMS.
- Reenviar e-mails antigos.

## Tipos e copy

| `kind` | Assunto (padrão) | Botão |
|---|---|---|
| `invite` (equipe/admin) | `Convite para {empresa} — Promover Experience` | Aceitar convite |
| `invite` (cliente + visita) | `Convite para o evento: {título} — Promover Experience` | Abrir orçamento da visita |
| `budget_decision` | Confirme / atualização / aprovado / confirmado por e-mail — `{visita}` | Confirmar orçamento **ou** Abrir orçamento (e PDF quando for o caso) |
| `notification` (NF, conta, lembrete) | Título do evento (`Conta pronta para pagamento`, `Tarefa atrasada`, …) | Label da rota (`Abrir contas a pagar`, `Abrir planejamento`, …) |
| `visit_summary` | Assunto informado na tela de resumo | Sem CTA, a menos que venha URL no corpo |
| `visitor_registration_confirm` | `Cadastro confirmado — {visita}` | Sem botão (confirmação informativa) |
| `visitor_registration_owner` | `Portal: {status} — {visita}` | Abrir experiência |
| `community_registration` aprovada | `Inscrição aprovada — {visita}` | Confirmar presença |
| `community_registration` recusada | `Atualização da inscrição — {visita}` | Sem botão |

Nunca usar “Aceitar convite” / título “Convite” fora de `kind: invite`.

## Remetente

- `RESEND_FROM` continua o endereço verificado (`convites@app.promoverexperience.com.br` hoje).
- `RESEND_FROM_NAME` (default `Promover Experience`) vira o **display name**.
- Se `RESEND_FROM` já vier no formato `Nome <email>`, respeitar.

## App

Na tela **Configurações → Log de e-mails**, um quadro estático lista tipo → assunto → botão, para a equipe conferir a copy sem abrir o Resend.

## Aceite

- Inbox mostra **Promover Experience**, não “convites”.
- Orçamento/NF/tarefa/cadastro **não** usam assunto “Convite”.
- O botão do HTML aponta para a URL certa e o rótulo descreve essa URL.
- Convite de conta continua dizendo convite.
