# Reunião com o André — 22/12/2026

Próximos passos da reunião de revisão do sistema, organizados por área. Cada item indica se a ação é nossa (**Dev**) ou do André e da equipe dele (**André**).

> Situação em 22/12/2026: itens marcados [x] foram implementados (falta publicar as Functions e o front). Notas de implementação em itálico.

---

## 1. Módulos e comercialização

- [x] **Dev — Separar Visitas e Eventos em módulos independentes.**
  - O cliente pode contratar só Visitas, só Eventos ou os dois.
  - O módulo não contratado não aparece no menu nem nos filtros de visita/evento, e o acesso fica bloqueado também por rota/API.
  - Modelo comercial: Visitas = X, Eventos = X, Visitas + Eventos = 2X.
  - *O Admin Master liga e desliga os módulos em Empresas → detalhe → "Módulos contratados". Com só um módulo, o seletor Visitas/Eventos some e as telas ficam travadas no módulo contratado (Dashboard, Experiências, Programação, CRM, Planejamento, Orçamento, Financeiro, Contas a pagar). Ainda não há bloqueio no servidor (regras do Firestore): é só na interface.*
- [ ] **Dev — Integrar com o Asaas** (na transcrição aparece como "Asus"), o sistema de pagamentos que o André já usa.
  - Depende da chave de API, que o André vai enviar.
  - O prazo (agora ou mais para frente) não foi definido.

## 2. Área do cliente (o André reforçou duas vezes)

O cliente precisa ver:
- [x] **Dev — O dashboard com os resumos totais**, com os mesmos gráficos e o mesmo painel financeiro que hoje só aparecem no dashboard do admin da empresa.
  - *O cliente agora entra pelo Dashboard. Ele vê só as visitas às quais está vinculado. Os totais de contratado, gasto e visitantes vêm da callable `getClientDashboardSummary`, porque o cliente não tem leitura direta do financeiro.*
- [x] **Dev — O orçamento.** *(já existia)*
- [x] **Dev — O planejamento** (o kanban). *(já existia)*

## 3. Dashboards

- [x] **Dev — Criar o dashboard de Eventos equivalente ao de Visitas**, trocando "visita" por "evento" nos indicadores:
  - total de eventos realizados;
  - total de eventos do ciclo;
  - eventos por VP;
  - eventos por mês, por demandante e por estado.
  - *Seletor Visitas/Eventos no Dashboard. Os textos dos painéis da Vale mudam conforme o tipo.*
- [ ] **Dev — Navegação pelos gráficos:** quando houver dados, clicar em um gráfico leva à página correspondente. Isso já estava previsto.

## 4. Cargos e equipe

- [x] **Dev — Adicionar os cargos Analista Pleno, Analista Sênior e Analista Master**, mantendo o cargo Analista.
  - O organograma atual está desatualizado por causa do novo plano de cargos e salários. Ajustar quando o André enviar a versão nova.
  - *Os novos cargos exigem região, como o Analista.*
- [x] **Dev — Bug: a Carla Mafra aparece como "aguardando acesso"**, mas já está liberada e entra no sistema.
  - Provavelmente há um registro ou convite duplicado com o mesmo e-mail, criado durante o desenvolvimento.
  - Limpar o registro duplicado e impedir convite pendente para um e-mail que já tem vínculo ativo.
  - *Convites pendentes de quem já é membro não aparecem mais, e o sistema bloqueia novo convite para um e-mail que já tem acesso. O convite antigo continua no banco; dá para cancelá-lo se quiser limpar.*

## 5. CRM: cadastro de visitante

- [x] **Dev — Documentos:**
  - Campo "RG ou CPF", que detecta o tipo automaticamente conforme a pessoa digita.
  - Ao lado, o campo "Passaporte".
  - Nenhum dos dois é obrigatório individualmente, porque estrangeiro só tem passaporte e brasileiro só tem RG/CPF.
  - Sugestão: exigir pelo menos um dos dois (confirmar com o André).
  - *Implementado com "ao menos um dos dois" no CRM, no portal do convidado e na importação por planilha. Um CPF válido é formatado e também é salvo no campo CPF. Cadastros antigos com passaporte no campo "documento" continuam como estão.*
- [x] **Dev — Histórico de brindes:**
  - Se o visitante já recebeu algum brinde (por exemplo, o kit café) em qualquer visita anterior, o sistema avisa **se recebeu e o que recebeu**, para não repetir o brinde.
  - A busca considera todas as visitas da empresa, não só a atual.
  - *Cada brinde passa a registrar a visita e a data da entrega. Na visita, o visitante mostra "Já recebeu: …" e tem o botão de brinde para registrar a entrega. Se o brinde for repetido, aparece um aviso. Brindes antigos não têm visita nem data.*
- Os demais campos foram aprovados como estão.

## 6. Orçamento

- [x] **Dev — Quando aprovado, o orçamento entra automaticamente no Financeiro**, com vínculo entre os dois. *(já existia)*
  - Vale só para aprovação. Recusa ou pedido de reavaliação não vão para o Financeiro.
- [x] **Dev — Enviar um e-mail ao responsável pela visita** (por exemplo, a Roberta) quando o cliente aprovar o orçamento total.
  - *Quando todas as linhas estão decididas (as aprovadas já confirmadas no site e por e-mail), o responsável pela visita e quem criou o orçamento recebem um e-mail e um aviso no sininho com a lista dos itens aprovados.*
- [x] **Dev — Permitir baixar o orçamento aprovado** com a comprovação da aprovação (data, quem aprovou e confirmação por e-mail), para anexar na medição.
  - O André não pediu isso literalmente, mas foi a necessidade que ele descreveu.
  - *Botão "PDF do aprovado" no detalhe do orçamento, para a equipe e para o cliente.*

## 7. Financeiro

- [x] **Dev — Preenchimento automático a partir dos orçamentos 1, 2 e 3:**
  - O "Valor do serviço" recebe automaticamente o menor dos três.
  - O "Valor realizado" vem preenchido com o mesmo valor do serviço e pode ser editado.
  - A empresa vencedora continua manual.
  - *Os dois valores acompanham automaticamente até alguém editar à mão.*
- [x] **Dev — Nova tela "Contas a pagar"** com:
  - a visita ou evento;
  - a origem do pagamento;
  - o vencimento;
  - a nota fiscal, que vem do próprio Financeiro e não é enviada nessa tela.
  - *Menu Financeiro → Contas a pagar, com as abas "Prontas para pagar", "Aguardando NF" e "Pagas", e o botão "Marcar como pago". Pode pagar: admin da empresa ou cargo FINAN.*
- [x] **Dev — Notificações do pagamento:**
  - Quando a documentação e a NF estiverem completas, a Liliane é avisada no sininho e/ou por e-mail.
  - Quando ela marcar como pago, as responsáveis pelos orçamentos são avisadas.
  - *"Pronta" significa NF recebida, com anexo e ainda não paga. O aviso vai para quem tem cargo FINAN na empresa ou, se não houver ninguém, para os admins. Confirmar se a Liliane está com o cargo FINAN.*
- [x] **Dev — As NFs pendentes dos relatórios também aparecem em "Contas a pagar".** *(aba "Aguardando NF")*

## 8. Pendências do André e da equipe dele

- [ ] **André — Trocar a logo da Vale** pelo white label em Configurações. A logo é toda branca, feita para o fundo verde. Ele quer fazer isso sozinho para aprender.
- [ ] **André — Enviar o organograma atualizado.**
- [ ] **André — Enviar a chave de API do Asaas.**
- [ ] **Equipe do André — Enviar as tarefas básicas detalhadas do planejamento.**
- [x] **André — Avaliar se os Playbooks fazem sentido** para ele (a conversa foi cortada nesse ponto).
  - *Playbooks foram removidos da interface: menu, tela, seletor na nova visita e as ações "Aplicar/Salvar como playbook". Os dados e o código de serviço continuam no projeto.*

## 9. Futuro e entrega

- A integração com o WhatsApp Business ficou para depois.
- A previsão é publicar em um ou dois dias, tanto no domínio oficial (`app.promoverexperience.com.br`) quanto no preview. Os dois usam o mesmo banco.
- *Para publicar: deploy das Functions novas (`getClientDashboardSummary`, `markFinanceItemPaid`, `onFinanceItemPayableUpdated`) e das alteradas (`budget`, `cargo`, portal do convidado), além do front.*

---

## Já está pronto (confirmado na reunião)

- E-mail de convite para coordenar uma visita.
- Dupla aprovação do orçamento, no site e por e-mail.
- Número da PV editável.
- Filtro "Minhas / Todas" nas tarefas.
- Sidebar agrupada e recolhível.
- White label com troca de logo.
- Métricas por cargo no painel do admin master.
- Tabela de membros com paginação e as ações de editar, cancelar convite e remover vínculo.
- Convites de funcionário e de cliente.
- Lixeira com exclusão após 30 dias.
- Configurações de aparência, notificações e perfil.
