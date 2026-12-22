# Spec — Feedback da reunião com André (22/12/2026)

Fonte: notas organizadas da reunião + transcrição. Itens já confirmados como prontos (convite para coordenar visita, dupla aprovação do orçamento, PV editável, filtro Minhas/Todas, sidebar agrupada, white label) ficam fora desta entrega.

## Escopo

### Desenvolvimento (esta entrega)

| ID | Área | Pedido | Critério de aceite |
| --- | --- | --- | --- |
| MOD-001 | Módulos | Visitas e Eventos independentes | Pasta contrata só Visitas, só Eventos ou os dois. Módulo não contratado some do menu/abas e a URL correspondente não abre. Master configura na pasta. Padrão das pastas atuais: os dois ligados. |
| CLI-001 | Área do cliente | Dashboard com totais | Cliente vê o mesmo dashboard de totais, gráficos e painel financeiro do admin da empresa. |
| CLI-002 | Área do cliente | Orçamento e planejamento | Cliente continua vendo Orçamento e o kanban de Planejamento. Home do cliente passa a ser o Dashboard. |
| DASH-001 | Dashboards | Dashboard de Eventos | Mesmos indicadores de Visitas com o termo “evento”: realizados, do ciclo, por VP, por mês, por demandante, por estado. |
| DASH-002 | Dashboards | Clique nos gráficos | Com dados, o clique leva à lista/página correspondente (já previsto; manter e aplicar também em Eventos). |
| CARGO-001 | Cargos | Analista Pleno, Sênior e Master | Os três entram no organograma. O cargo Analista permanece. Região MA/PA, MG ou RS vale para todos os níveis de analista. |
| BUG-001 | Equipe | Carla Mafra “aguardando acesso” | Convite pendente cujo e-mail já é membro da pasta não aparece como aguardando acesso. |
| CRM-001 | CRM | RG ou CPF + Passaporte | Um campo “RG ou CPF” detecta o tipo ao digitar; ao lado, “Passaporte”. Nenhum é obrigatório sozinho; pelo menos um dos dois é exigido. |
| CRM-002 | CRM | Histórico de brindes | Ao cadastrar/editar visitante, o sistema avisa se a mesma pessoa já recebeu brinde em visita anterior e lista o que recebeu. |
| ORC-001 | Orçamento | Aprovação → Financeiro | Já existe por item aprovado. Recusa e reavaliação continuam fora do Financeiro. |
| ORC-002 | Orçamento | E-mail do orçamento total | Quando todas as linhas do orçamento estão aprovadas, o responsável pela visita recebe e-mail. |
| ORC-003 | Orçamento | Baixar orçamento aprovado | PDF com itens, totais e comprovação da aprovação (site + e-mail) para anexar na medição. |
| FIN-001 | Financeiro | Menor dos orçamentos 1/2/3 | “Valor do serviço” recebe o menor dos três. “Valor realizado” copia o valor do serviço. Empresa vencedora continua manual. |
| FIN-002 | Financeiro | Contas a pagar | Tela com visita/evento, origem do pagamento, vencimento e NF (a NF vem do Financeiro; não se envia arquivo nessa tela). |
| FIN-003 | Financeiro | Notificações | Documentação + NF completas: aviso no sino e e-mail para o cargo FINAN. NF paga: aviso às responsáveis pelos orçamentos. |
| FIN-004 | Relatórios | NFs pendentes | O card/lista de NFs pendentes aponta para Contas a pagar. |

### Fora desta entrega

| ID | Motivo |
| --- | --- |
| ASAAS-001 | Integração Asaas depende da chave de API e o André não definiu se é agora. |
| AND-001 | Troca da logo Vale no white label: o André fará. |
| AND-002 | Organograma atualizado: aguardando envio. |
| AND-003 | Tarefas detalhadas do kanban: aguardando as responsáveis pelo planejamento. |
| AND-004 | Avaliação dos Playbooks: conversa interrompida. |
| FUT-001 | WhatsApp Business: depois. |
| PUB-001 | Publicação nos dois domínios: depois da implementação, quando pedido. |

## Decisões de produto

1. **Pelo menos um documento.** Estrangeiro pode ter só passaporte; brasileiro, só RG/CPF. Os dois campos ficam opcionais isoladamente; o cadastro exige um deles.
2. **Detecção RG/CPF.** Só dígitos, 11 caracteres → CPF. Qualquer outro preenchimento → RG. O valor continua em `document`; se for CPF, também grava `cpf`.
3. **Cliente no dashboard.** Leitura das visitas e do financeiro da pasta, só para os totais. Sem escrita e sem acesso a CRM, Financeiro operacional ou Experiências.
4. **Contas a pagar.** Entram linhas com NF ainda não paga: pendentes (como nos relatórios) e recebidas aguardando pagamento. A Liliane é identificada pelo cargo `finan`; se não houver, caem os admins da empresa.
5. **Orçamento total.** “Total aprovado” = todas as linhas com `decision === 'approved'`. O e-mail do total sai uma vez por orçamento.

## Arquivos principais

- Módulos: `Organization.contractedModules`, pasta Master, abas Visitas/Eventos, `VisitDetailPage`.
- Cliente: `access.ts`, `CLIENT_NAV_GROUPS`, `DashboardPage`, regras Firestore de leitura.
- Eventos: `ValeCostOverviewPanel`, `ValeBreakdownCards`, `DashboardPage`.
- Cargos: `src/lib/cargo.ts`, `functions/src/cargo.ts`, tipos.
- Bug convite: `OrganizationDetailPage`, `UsersPage`.
- CRM: `VisitorProfileFields`, `visitorProfileModel`, `visitors` service, `VisitorsPage`.
- Orçamento: `functions/src/budget.ts`, `BudgetPage`.
- Financeiro: `FinancePage`, nova `PayablesPage`, callable de notificação.

## Verificação

- Typecheck do app e das functions.
- Cliente: Dashboard, Orçamento, Planejamento; demais rotas bloqueadas.
- Pasta só com Visitas: aba Eventos some.
- Cadastro CRM sem documento e sem passaporte é recusado; com um dos dois passa.
- Orçamentos 1/2/3 preenchem valor do serviço e realizado com o menor.
- Contas a pagar lista NFs não pagas e o relatório de NFs pendentes leva até lá.
