# Relatório — feedback da reunião com André

**Data:** 22/12/2026  
**Spec:** `docs/specs/2026-12-22-feedback-reuniao-andre.md`  
**Código neste ciclo:** `b7471ac` (produto) + `d1acb0e` (spec/relatório)  
**Deploy preview:** 22/12/2026 — Firebase Hosting (`https://programa-visitas-72be9.web.app`) + `firestore.rules` (já estavam atuais).  
**Functions:** não publicadas — a conta do CLI não tem `iam.serviceAccounts.ActAs` em `programa-visitas-72be9@appspot.gserviceaccount.com`. Owner precisa dar o papel **Service Account User**.

| Ambiente | URL | Status |
|---|---|---|
| Preview (Firebase Hosting) | https://programa-visitas-72be9.web.app | Hosting atualizado |
| Produção (Apache) | https://app.promoverexperience.com.br | Mesmo banco; HTML oficial só muda se o Apache for republicado |

Os prints abaixo foram tirados no **preview**.

---

## Prints

### 1. Dashboard Vale — Visitas e Eventos

Seletor Visitas/Eventos no dashboard. Em Eventos, os indicadores usam o termo “evento”.

![Dashboard Visitas/Eventos](screenshots/01-dashboard-eventos.png)

### 2. CRM — RG ou CPF e Passaporte

Cadastro de visitante com detecção de RG/CPF e campo de passaporte ao lado.

![CRM documentos](screenshots/02-crm-documentos.png)

### 3. Contas a pagar

Nova tela no menu Financeiro: visita/evento, origem, vencimento e NF vinda do Financeiro.

![Contas a pagar](screenshots/03-contas-a-pagar.png)

---

## O que entrou

| ID | Entrega |
|---|---|
| **MOD-001** | Módulos Visitas e Eventos contratáveis na pasta (Admin Master). O não contratado some das abas. |
| **CLI-001 / CLI-002** | Cliente entra pelo Dashboard, vê totais/gráficos/painel financeiro (callable `getClientDashboardSummary`), Orçamento e Planejamento. |
| **DASH-001** | Dashboard de Eventos equivalente ao de Visitas. |
| **CARGO-001** | Cargos Analista Pleno, Sênior e Master, sem remover Analista. |
| **BUG-001** | Convite pendente com o mesmo e-mail de um membro da pasta deixa de aparecer como “Aguardando acesso”. |
| **CRM-001** | Campo “RG ou CPF” (detecta o tipo) + “Passaporte”. Exige pelo menos um. |
| **CRM-002** | Histórico de brindes no cadastro do visitante. |
| **ORC-001** | Aprovação do cliente gera o Financeiro; recusa/reavaliação não. |
| **ORC-002** | E-mail ao responsável da visita quando o orçamento inteiro está aprovado. |
| **ORC-003** | Download do PDF do orçamento aprovado, com comprovação. |
| **FIN-001** | Valor do serviço e valor realizado recebem o menor dos orçamentos 1/2/3. Empresa vencedora continua manual. |
| **FIN-002** | Tela `/contas-a-pagar` (prontas, aguardando NF, pagas). |
| **FIN-003** | NF pronta avisa o cargo FINAN; NF paga avisa as responsáveis pelo orçamento. |
| **FIN-004** | Card de NFs pendentes nos relatórios abre Contas a pagar. |

Checklist detalhado: `docs/reuniao-andre-2026-12-22.md`.

## Fora desta entrega

Asaas (chave pendente), logo Vale (André), organograma atualizado, tarefas detalhadas do kanban, Playbooks e WhatsApp Business.

## Verificação

- Build do app e das functions: ok neste ciclo.
- Telas conferidas no preview após o deploy (prints acima).
- Domínio Apache oficial não foi republicado neste passo.
