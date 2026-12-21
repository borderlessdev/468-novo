# Spec — Auditoria de segurança, performance e UX

**Produto:** Promover Experience (gestão de visitas / experiências)  
**Data:** 2026-12-21  
**Escopo:** código local + sessão autenticada em produção e revisão do preview  
**Não implementar nesta spec.** É o backlog priorizado para o próximo ciclo. Não inclui senhas nem tokens.

## Ambientes testados

| Ambiente | URL | Observação |
|---|---|---|
| Produção | https://app.promoverexperience.com.br | Apache; HTML `Last-Modified: 2026-12-14` |
| Preview | https://programa-visitas-72be9.web.app | Firebase Hosting; HTML `Last-Modified: 2026-12-21` |
| Perfis | Admin Master e Cliente (contas de teste fornecidas) | Master entra em `/empresas`; Cliente em `/orcamento` |

**Drift:** produção está ~7 dias atrás do preview. Qualquer correção só no Firebase Hosting não aparece no domínio customizado até o publish no Apache.

---

## Resumo executivo

A UI do cliente está bem isolada (rotas `/financeiro`, `/crm`, `/empresas` redirecionam). O risco está nas **regras de Firestore/Storage**, que são mais largas que a UI: um cliente autenticado na mesma pasta pode ler (e no Storage, escrever) dados de visitas às quais não foi vinculado.

O JS de produção é um **único bundle de ~4,3 MB** sem code-splitting. Headers de segurança existem no preview (HSTS) e **não** no Apache de produção. Há inconsistência de produto: o cliente vê orçamento aprovado e planejamento vazio para a mesma visita.

---

## Segurança

### SEC-001 — Cliente lê filhos de qualquer visita da pasta (IDOR)

**Severidade:** High  
**Impacto:** Cliente autenticado na org lê atividades, documentos, placeholders, visitantes vinculados, receitas e guest links de visitas de outros clientes / da operação. A coleção `visits` exige `clientUserIds`, mas `canReadVisit()` nas rules **não**.

**Evidência:** `firestore.rules` — `canReadVisit` só checa `canAccessOrg`; usado em `activities`, `documents`, `documentPlaceholders`, `visitVisitors`, `revenueItems`, `visitGuestLinks` (list). `financeItems` e `visits` estão mais restritos.

```54:57:firestore.rules
    function canReadVisit(visitId) {
      let visit = visitData(visitId);
      return canAccessOrg(visit.orgId);
    }
```

Compare com leitura de visita para cliente:

```299:302:firestore.rules
      allow read: if isClientUser()
        && canAccessOrg(resource.data.orgId)
        && request.auth.uid in resource.data.clientUserIds;
```

**Fix:** alinhar `canReadVisit` (e queries filhas) a `clientLinkedToVisit` quando `isClientUser()`. Incluir `clientUserIds` nas queries do cliente. Teste: cliente lista `activities` de visita de outro cliente da mesma org → `permission-denied`.

---

### SEC-002 — Storage: qualquer membro da org lê e escreve arquivos de qualquer visita

**Severidade:** High  
**Impacto:** Cliente (e qualquer `user`/`team` da pasta) sobe, baixa ou apaga PDF/imagem em `visits/{visitId}/**` sem ser editor da visita.

**Evidência:** `storage.rules` — `canWriteVisit` = só `canAccessOrg`; sem exclusão de cliente, sem `teamMemberIds` / owner.

```43:62:storage.rules
    function canWriteVisit(visitId) {
      let visit = visitData(visitId);
      return canAccessOrg(visit.orgId);
    }
    match /visits/{visitId}/{allPaths=**} {
      allow read: if isSignedIn() && canReadVisit(visitId);
      allow write: if isSignedIn() && canWriteVisit(visitId) && ...
      allow delete: if isSignedIn() && canWriteVisit(visitId);
    }
```

**Fix:** espelhar `firestore.rules` `canWriteVisit` (não cliente; owner / org_admin / master / `teamMemberIds`). Leitura de cliente só se `uid in visit.clientUserIds`.

---

### SEC-003 — Lookup público do portal devolve PII sensível

**Severidade:** High  
**Impacto:** Quem tiver o token do portal (`/portal/:token`) e o nome completo do visitante recebe CPF, documento, telefone, e-mail, saúde (comorbidade, mobilidade, restrição alimentar), hotel, etc. Rate limit é **in-memory por instância** (12/min/token), fácil de contornar com várias instâncias.

**Evidência:** `functions/src/guestLookup.ts` (`guestLookupVisitorByName`, `invoker: 'public'`). Varre **todos** os visitantes da org (custo + vazamento se o nome colidir).

**Fix:** devolver só campos do pré-cadastro (nome, empresa, cargo) ou exigir dígitos do documento. Rate limit no Firestore/Redis. Busca por hash normalizado, não scan da coleção.

---

### SEC-004 — Fotos de perfil legíveis por qualquer usuário logado

**Severidade:** Medium  
**Evidência:** `storage.rules` `match /profiles/{userId}/{fileName} { allow read: if isSignedIn(); }`

**Fix:** leitura só do dono, da mesma org, ou master.

---

### SEC-005 — Notificações: qualquer autenticado cria para qualquer `recipientId`

**Severidade:** Medium  
**Impacto:** spam / phishing interno (título e corpo livres).

**Evidência:** `firestore.rules` `match /notifications` `allow create` se `isSignedIn()` + campos mínimos. Sem checar se o destinatário é da mesma org nem se o tipo é válido.

**Fix:** só Cloud Functions / Admin SDK criam notificações; cliente só `update` (marcar lida) e `delete` próprias.

---

### SEC-006 — Produção sem headers de segurança (Apache)

**Severidade:** Medium  
**Evidência (HEAD produção):** `Server: Apache`; **ausentes** `Strict-Transport-Security`, `Content-Security-Policy`, `X-Content-Type-Options`, `X-Frame-Options` / `frame-ancestors`, `Referrer-Policy`. Preview Firebase tem `Strict-Transport-Security: max-age=31556926; includeSubDomains; preload`.

**Fix:** no Apache (ou `firebase.json` `headers` se o domínio passar a apontar para Hosting): HSTS, `nosniff`, `frame-ancestors 'self'`, Referrer-Policy, CSP compatível com Firebase Auth + fonts.

---

### SEC-007 — Cadastro aberto + senha mínima 6

**Severidade:** Medium  
**Evidência:** `/cadastro` público; `registerSchema` / `loginSchema` `password.min(6)`. `generatePassword` em `src/lib/password.ts` usa `Math.random()` (não CSPRNG).

**Fix:** cadastro só com `?invite=`; Firebase Auth *blocking function* rejeita signup sem convite. Senha 10+ com complexidade. `crypto.getRandomValues` para temporárias.

---

### SEC-008 — Membros da pasta visíveis ao cliente via rules

**Severidade:** Medium  
**Evidência:** `organizationMembers` `allow list` se `canAccessOrg`. `PlanningPage` chama `listOrganizationMembers` mesmo para cliente.

**Fix:** list só `org_admin` / `team` / master / próprio `uid`. Cliente não lista a equipe.

---

### SEC-009 — Senhas e dados de teste em produção

**Severidade:** Medium (operacional)  
**Impacto:** contas `*.promover.test` e master de homologação no mesmo projeto de produção.

**Fix:** projeto Firebase separado (prod vs staging). Rotacionar senhas após a auditoria. Desativar usuários de fluxo E2E em prod.

---

### SEC-010 — Outros (Low / defense-in-depth)

| ID | Item |
|---|---|
| SEC-010a | OG/Twitter image aponta para `programa-visitas-72be9.web.app` no HTML de produção |
| SEC-010b | `xlsx` no bundle (CVE históricas de prototype pollution) — isolar import em worker ou trocar parser |
| SEC-010c | Logos de org `allow read: if true` — ok para white-label; não listar paths enumeráveis |
| SEC-010d | Token do portal = ID do documento (get público). Manter entropy alta; nunca `list` anônimo (já ok) |
| SEC-010e | `activityLogs` create pelo cliente autenticado (não impersona `actorId`, mas polui auditoria) |
| SEC-010f | Source map pedido em prod cai no SPA (`index.html`) — ok; não publicar `.map` |

---

## Performance

### PERF-001 — Bundle único ~4,3 MB

**Severidade:** High  
**Evidência:** `GET /assets/index-D1eFaMXk.js` `Content-Length: 4268792`. `src/App.tsx` importa **todas** as páginas estaticamente. Sem `React.lazy`. Dependências pesadas no main: `echarts`, `xlsx`, `jspdf`, `docx`, `firebase`.

**Fix:** `React.lazy` + `Suspense` por rota. Chunks: dashboard/vale, relatórios/export, editor docx, assistente. Medir com `vite build --analyze`. Meta: LCP login < 2,5 s em 4G.

---

### PERF-002 — Sem cache de assets no Apache

**Severidade:** Medium  
**Evidência:** JS hashed sem `Cache-Control` visível no HEAD. HTML prod: `no-cache, no-store, must-revalidate` (bom). Preview HTML: `max-age=3600` (SPA pode servir JS antigo por 1 h).

**Fix:** hashed assets `Cache-Control: public, max-age=31536000, immutable`. HTML `no-cache`. Alinhar preview.

---

### PERF-003 — Sessão: skeleton em todo hard reload

**Severidade:** Medium  
**Evidência:** cada `browser_navigate` mostra “Carregando sua sessão…” 3–6 s. `AuthContext` faz até 3 retries de perfil + `getIdTokenResult(true)` (força refresh).

**Fix:** cache de perfil em memória/session; `getIdTokenResult(false)` no boot; skeleton só no shell, não tela cheia após o primeiro paint.

---

### PERF-004 — Dashboard N+1

**Severidade:** Medium  
**Evidência:** `DashboardPage` `listVisitVisitors` **por visita** do ciclo (`Promise.all` no array). Vale dashboard lista todas as VPs mesmo zeradas.

**Fix:** uma query `visitVisitors` por `orgId` + filtro em memória, ou campo `visitorCount` na visita. Empty state compacto quando ciclo = 0.

---

### PERF-005 — Fontes Google + echarts no first paint

**Severidade:** Low  
**Evidência:** `index.html` Google Fonts (DM Sans + Fraunces). Dashboard Vale puxa ECharts no mesmo chunk.

**Fix:** self-host subset; `font-display: swap` (já no URL). Lazy do painel Vale.

---

## UX

### UX-001 — Cliente: orçamento existe, planejamento vazio

**Severidade:** High (produto)  
**Evidência:** Cliente em `/orcamento` vê “Visita / VALE / Aprovado / 23/10/2026 / R$ 500”. `/planejamento` mostra “Nenhuma experiência vinculada” e copy *“quando a equipe publica um orçamento”* — o orçamento **já está publicado**.

**Causa provável:** orçamento filtra `clientUserId`; visitas filtram `clientUserIds`. Publicar orçamento não sincroniza o array da visita.

**Fix:** no `publishBudget`, garantir `clientUserIds` na visita. Planejamento: se há orçamento publicado, mostrar a experiência. Copy honesta se não houver tarefas.

---

### UX-002 — Ciclo padrão esconde a operação

**Severidade:** Medium  
**Evidência:** Master na pasta VALE, ciclo `20/12/2026 – 19/01/2027`: dashboard e `/experiencias` = 0. O cliente tem visita em **23/10/2026**. Empty state não sugere “ver todos os períodos”.

**Fix:** default “todas” ou último ciclo com dados. Empty: CTA “Mostrar experiências fora do ciclo”.

---

### UX-003 — Datas `mm/dd/yyyy` em app pt-BR

**Severidade:** Medium  
**Evidência:** `/experiencias` inputs `type="date"` com placeholder nativo US. Browser de auditoria em locale en-US.

**Fix:** `DatePicker` já existe (`src/components/ui/date-picker.tsx`) — usar em filtros. `lang="pt-BR"` não basta para o picker nativo em OS inglês.

---

### UX-004 — Dois controles de menu no header

**Severidade:** Medium  
**Evidência:** a11y: `Fechar menu` e `Abrir menu` simultâneos (viewport ~646×692). Sidebar overlay intercepta cliques (falha ao clicar “Experiências”).

**Fix:** um hamburger; `inert` no overlay quando fechado; fechar ao navegar.

---

### UX-005 — Login e empty states

**Severidade:** Low  

- Copy do login: “gerenciar as operações” também para cliente.  
- Master: “Abrir pasta” vs “Entrar no sistema” sem diferença clara.  
- Cadastro público na tela de login incentiva contas órfãs (“Conta sem empresa”).  
- Toast de permissão em `/financeiro` como cliente é correto, mas some rápido; a URL já redirecionou.  
- Preferências no perfil só apontam para Configurações (cliente **não** tem esse item no nav — só `/perfil`).

---

### UX-006 — Acessibilidade (parcialmente ok)

- Há “Pular para o conteúdo”.  
- Login tem `autoComplete` email/senha.  
- Falta `autocomplete` em cadastro (`new-password`).  
- Contraste do toast de erro sobre o header está ok; skip-link visível só no foco.

---

## Matriz de aceite (quando for implementar)

1. Cliente da pasta A **não** lê `activities`/`documents`/`revenueItems` de visita sem o seu uid em `clientUserIds`.  
2. Cliente **não** faz upload em Storage de visita alheia.  
3. `guestLookupVisitorByName` não devolve CPF/saúde; rate limit persistente.  
4. HEAD em produção inclui HSTS + `X-Content-Type-Options`.  
5. `vite build` gera >1 chunk JS; entry < 500 kB gzip.  
6. Cliente com orçamento aprovado vê a mesma visita em Planejamento (ou copy alinhada).  
7. Filtro de datas em Experiências em formato `dd/mm/aaaa`.  
8. Um único botão de menu no mobile; navegação da sidebar clicável.

---

## Ordem sugerida de execução

1. SEC-001 + SEC-002 (rules) — bloquear vazamento.  
2. UX-001 (vínculo visita ↔ orçamento).  
3. SEC-003, SEC-005, SEC-008.  
4. PERF-001 (lazy routes).  
5. SEC-006 + PERF-002 (Apache / headers).  
6. Deploy produção = preview (resolver drift 14 vs 21/12).  
7. Restante UX/PERF.

---

## Fora de escopo desta auditoria

- Teste de penetração com payloads XSS/CSRF automatizados.  
- Revisão de IAM GCP / secrets das Functions (Twilio, Meta, SMTP).  
- Mobile nativo.  
- Conformidade LGPD formal (DPIA). SEC-003 e SEC-001 são os pontos mais relevantes para dados pessoais.
