# Relatório — o que foi implementado hoje

**Data:** 21/12/2026  
**Commit:** `22676d3` (`feat: fecha IDOR de cliente, reduz PII do portal e parte o bundle`)  
**Push:** `origin/main`  
**Deploy Firebase:** hosting + `firestore.rules` + `storage.rules` + functions `ensureClientVisitLinks` e `guestLookupVisitorByName`

| Ambiente | URL | Status após o deploy |
|---|---|---|
| Preview (Firebase Hosting) | https://programa-visitas-72be9.web.app | Atualizado agora |
| Produção (Apache) | https://app.promoverexperience.com.br | **Ainda no build de 14/12** — o domínio customizado não é o Firebase Hosting. Precisa republicar o `dist/` no Apache (ou apontar o DNS para o Hosting). |

Os prints abaixo foram tirados no **preview**, que já serve este commit.

---

## Prints

### 1. Cadastro só com convite (SEC-007)

`/cadastro` sem token deixa de abrir formulário público.

![Cadastro exige convite](screenshots/01-cadastro-convite.png)

### 2. Login — copy (UX-005)

Subtítulo passou de “gerenciar as operações” para “Acesse sua conta para continuar.”

![Tela de login](screenshots/02-login.png)

### 3. Planejamento do cliente — copy alinhada (UX-001)

Empty state deixa de dizer que o quadro aparece “quando a equipe publica um orçamento” (o orçamento já estava publicado).

![Planejamento do cliente](screenshots/03-planejamento-cliente.png)

### 4. Orçamento do cliente após as rules (SEC-001)

Com as rules novas, o cliente **continua** vendo o orçamento publicado da VALE (R$ 500 / 23/10). A UI permitida não quebrou.

![Orçamento do cliente](screenshots/04-orcamento-cliente.png)

---

## Segurança

| ID | O que mudou |
|---|---|
| **SEC-001** | `canReadVisit` no Firestore exige `clientUserIds` quando o papel é `client`. Filhos da visita (atividades, docs, receitas, etc.) seguem essa função. |
| **SEC-002** | Storage: cliente não lê/grava pasta de visita alheia. Write só owner / org_admin / master / `teamMemberIds`. Fotos de perfil: leitura só dono, mesma org ou master. |
| **SEC-003** | `guestLookupVisitorByName` devolve só nome, empresa e cargo — sem CPF, saúde, telefones. Function redeployed. |
| **SEC-005** | Create de notificação: destinatário = eu, mesma org, ou master. `actorId` não pode ser forjado. Cliente grava `actorId` do usuário logado. |
| **SEC-006** | `firebase.json` headers: HSTS, `nosniff`, `X-Frame-Options: DENY`, Referrer-Policy; assets `/assets/**` com cache imutável 1 ano. Vale no **Hosting**; Apache de prod ainda sem isso. |
| **SEC-007** | Cadastro só com convite válido. Senha de registro mín. 10. `generatePassword` usa `crypto.getRandomValues` (12 chars). |
| **SEC-008** | Cliente não lista `organizationMembers`. Planejamento não chama essa query para cliente. |
| **SEC-010a** | OG/Twitter image aponta para `app.promoverexperience.com.br`. |

**Function nova:** `ensureClientVisitLinks` — no load de orçamento/planejamento do cliente, une o uid em `visits.clientUserIds` para orçamentos já publicados.

**Observação:** neste teste o planejamento do cliente ainda veio vazio (print 3) mesmo com orçamento visível (print 4). A function foi criada e o front chama; se a visita não aparecer após um reload, o próximo passo é logar o retorno `{ updated }` e conferir `eventKind` vs aba Visitas/Eventos.

---

## Performance

| ID | O que mudou |
|---|---|
| **PERF-001** | `React.lazy` por página autenticada + `manualChunks` (`firebase`, `echarts`, `export`). Entry JS ~676 kB (antes um único ~4,3 MB). ECharts e xlsx/jspdf/docx saíram do first load. |
| **PERF-002** | Cache longo só em `/assets/**` no Hosting. HTML continua rewrite SPA. |

---

## UX

| ID | O que mudou |
|---|---|
| **UX-001** | Repair `ensureClientVisitLinks` + copy do empty state. |
| **UX-002** | Dashboard: se o ciclo está vazio mas há visitas, botão “Mostrar experiências fora do ciclo” amplia o período. |
| **UX-003** | Filtros de data em Experiências usam `DatePicker` (`dd/mm/aaaa`), não o `type="date"` nativo US. |
| **UX-004** | Overlay do menu mobile `hidden` quando fechado (sai da árvore a11y / não intercepta clique). |

---

## Fora deste ciclo (ainda na spec)

- Headers HSTS/CSP no **Apache** de produção (não está neste repo).
- Drift prod 14/12 vs preview de hoje — republicar `dist/` no Apache.
- Rate limit persistente do lookup (SEC-003 restante).
- Troca de `xlsx` (SEC-010b).
- Isolar contas `*.promover.test` de produção (SEC-009).

---

## Como validar

1. Preview: https://programa-visitas-72be9.web.app/cadastro → “Convite necessário”.
2. Cliente: `/orcamento` lista o item; `/financeiro` redireciona.
3. Master na pasta VALE: Experiências com datas em calendário pt-BR; dashboard com CTA se o ciclo estiver vazio.
4. DevTools Network: JS inicial não baixa `echarts-*.js` até abrir o dashboard Vale.
