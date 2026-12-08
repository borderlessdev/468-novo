# Funcionários da empresa

Rota Admin da empresa: `/funcionarios` (menu lateral **Funcionários**).
Rota Admin Master: `/empresas/administradores` (console Master → **Administradores**).

## Distinção importante
- **Funcionário / usuário da empresa** = conta de login da equipe (convite em **Funcionários**).
- **Cliente** = conta de acesso do cliente da pasta (menu **Clientes** `/clientes`; convite de login sai de Clientes ou do painel de editores da experiência).
- **Visitante** = convidado da experiência / cadastro CRM (`/crm` ou portal). Não tem login de cliente.
- Ao criar experiência, adicionar visitante **não** cria convite de cliente.
- Se alguém perguntar “como criar um funcionário?”, NUNCA oriente o fluxo de Visitantes/CRM nem o de Clientes.

## Admin Master convida Admin da empresa
1. No console Master, abra **Administradores** na barra lateral.
2. Escolha a pasta do cliente.
3. Informe o e-mail do admin → **Enviar convite**.
4. Copie o link do convite se quiser enviar por outro canal (WhatsApp, etc.).
5. A pessoa abre o link, cria senha (ou entra com a senha já existente) e a empresa é vinculada.

Também é possível convidar admin na pasta: **Pastas de clientes** → **Abrir pasta** → Administrador da empresa.

## Admin da empresa convida funcionários
1. Entre no sistema da pasta (como Admin da empresa).
2. Menu **Funcionários**.
3. Informe o e-mail → escolha o cargo do organograma → **Enviar convite**.
4. Use **Copiar link** se o e-mail não for necessário — o link funciona sozinho.
5. A pessoa aceita o convite e passa a aparecer em Funcionários da empresa.

## Quem pode convidar
- Só **Admin da empresa** ou **Admin Master**.
- Funcionário/equipe/cliente: diga que não têm permissão e peçam ao Admin da empresa.
