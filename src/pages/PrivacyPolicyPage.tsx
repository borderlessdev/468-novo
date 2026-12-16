import { Link } from 'react-router-dom'

export function PrivacyPolicyPage() {
  return (
    <div className="min-h-screen bg-background text-foreground">
      <div className="mx-auto max-w-3xl space-y-8 px-4 py-10 sm:px-6">
        <header className="space-y-2">
          <p className="text-sm font-medium text-primary">Promover Experience</p>
          <h1 className="text-3xl font-semibold tracking-tight">Política de Privacidade</h1>
          <p className="text-sm text-muted-foreground">
            Última atualização: 16 de março de 2026
          </p>
        </header>

        <div className="space-y-6 text-sm leading-relaxed text-muted-foreground">
          <section className="space-y-2">
            <h2 className="text-base font-semibold text-foreground">1. Quem somos</h2>
            <p>
              O Promover Experience (“nós”, “nosso”) é uma plataforma de gestão de
              experiências, visitas e operações. Esta política explica como tratamos
              dados pessoais quando você usa o aplicativo em{' '}
              <a
                className="text-primary underline-offset-2 hover:underline"
                href="https://app.promoverexperience.com.br"
              >
                app.promoverexperience.com.br
              </a>
              .
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-semibold text-foreground">2. Dados que coletamos</h2>
            <p>Podemos tratar, conforme o uso da plataforma:</p>
            <ul className="list-disc space-y-1 pl-5">
              <li>Dados de conta: nome, e-mail, foto de perfil e organização.</li>
              <li>Dados operacionais: visitas, visitantes, agenda, tarefas e documentos.</li>
              <li>
                Dados de integração com Google Calendar (quando você conecta a conta):
                e-mail da conta Google e permissão para criar/atualizar/remover eventos
                no calendário, mediante autorização explícita.
              </li>
              <li>Dados técnicos de uso e segurança (logs, autenticação e diagnóstico).</li>
            </ul>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-semibold text-foreground">3. Finalidades</h2>
            <ul className="list-disc space-y-1 pl-5">
              <li>Autenticar usuários e operar a plataforma.</li>
              <li>Organizar experiências, programação, equipes e comunicações.</li>
              <li>
                Sincronizar atividades da programação com o Google Calendar, apenas quando
                a integração for conectada pelo próprio usuário.
              </li>
              <li>Segurança, prevenção a abuso e cumprimento de obrigações legais (LGPD).</li>
            </ul>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-semibold text-foreground">4. Google Calendar</h2>
            <p>
              A conexão com o Google é opcional. Usamos o escopo necessário para gerenciar
              eventos no calendário do usuário autenticado. Não vendemos esses dados.
              Você pode desconectar a integração a qualquer momento em Configurações, e
              também pode revogar o acesso em{' '}
              <a
                className="text-primary underline-offset-2 hover:underline"
                href="https://myaccount.google.com/permissions"
                target="_blank"
                rel="noreferrer"
              >
                myaccount.google.com/permissions
              </a>
              .
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-semibold text-foreground">5. Compartilhamento</h2>
            <p>
              Dados podem ser processados por provedores de infraestrutura necessários ao
              serviço (por exemplo, Firebase/Google Cloud), sob contratos e medidas de
              segurança adequadas. Não compartilhamos dados pessoais com terceiros para
              fins de marketing.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-semibold text-foreground">6. Retenção e direitos</h2>
            <p>
              Mantemos os dados pelo tempo necessário às finalidades acima e às exigências
              legais. Titulares podem solicitar acesso, correção, exclusão, portabilidade
              ou oposição, nos termos da LGPD, pelo e-mail de suporte abaixo.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-semibold text-foreground">7. Contato</h2>
            <p>
              Dúvidas sobre privacidade:{' '}
              <a
                className="text-primary underline-offset-2 hover:underline"
                href="mailto:borderlesspc3@gmail.com"
              >
                borderlesspc3@gmail.com
              </a>
              .
            </p>
          </section>
        </div>

        <p className="text-sm">
          <Link className="text-primary underline-offset-2 hover:underline" to="/login">
            Voltar ao login
          </Link>
        </p>
      </div>
    </div>
  )
}
