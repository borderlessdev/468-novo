export function escapeEmailHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

/** Display name na caixa de entrada (não usar o local-part `convites`). */
export function formatResendFrom(): string {
  const raw = (process.env.RESEND_FROM || 'convites@app.promoverexperience.com.br').trim()
  const name = (process.env.RESEND_FROM_NAME || 'Promover Experience').trim()
  if (raw.includes('<')) return raw
  return `${name} <${raw}>`
}

export function ctaLabelForHref(href: string): string {
  const path = href.replace(/^https?:\/\/[^/]+/i, '').split('?')[0] ?? href
  if (path.includes('/cadastro')) return 'Aceitar convite'
  if (path.includes('/confirmar-presenca')) return 'Confirmar presença'
  if (path.includes('/contas-a-pagar')) return 'Abrir contas a pagar'
  if (path.includes('/orcamento')) return 'Abrir orçamento'
  if (path.includes('/planejamento')) return 'Abrir planejamento'
  if (path.includes('/financeiro')) return 'Abrir financeiro'
  if (path.includes('/programacao')) return 'Abrir programação'
  if (path.includes('/crm')) return 'Abrir CRM'
  if (path.includes('/experiencias')) return 'Abrir experiência'
  return 'Abrir no Promover Experience'
}

export function emailCtaHtml(href: string, label: string): string {
  return `<p style="margin:24px 0 8px"><a href="${escapeEmailHtml(href)}" style="display:inline-block;padding:12px 18px;background:#003d3a;color:#ffffff;border-radius:6px;text-decoration:none;font-weight:600">${escapeEmailHtml(label)}</a></p>`
}

export function textToHtml(text: string): string {
  return text
    .split(/\n{2,}/)
    .map((block) => `<p style="margin:0 0 12px;line-height:1.5">${escapeEmailHtml(block).replace(/\n/g, '<br/>')}</p>`)
    .join('')
}

export function wrapTransactionalEmail(input: {
  title: string
  preheader?: string
  bodyHtml: string
  cta?: { href: string; label: string }
}): string {
  const preheader = input.preheader ?? input.title
  const cta = input.cta ? emailCtaHtml(input.cta.href, input.cta.label) : ''
  return `<!DOCTYPE html>
<html lang="pt-BR">
<body style="margin:0;background:#f4f4f5;padding:24px">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0">${escapeEmailHtml(preheader)}</div>
  <div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;background:#ffffff;padding:28px 24px;border-radius:12px;color:#111111">
    <p style="margin:0 0 16px;font-size:11px;letter-spacing:.06em;text-transform:uppercase;color:#0f766e">Promover Experience</p>
    <h1 style="margin:0 0 16px;font-size:20px;line-height:1.3;color:#003d3a">${escapeEmailHtml(input.title)}</h1>
    ${input.bodyHtml}
    ${cta}
    <p style="margin:28px 0 0;font-size:12px;color:#737373">E-mail automático. Respostas a este endereço não são monitoradas.</p>
  </div>
</body>
</html>`
}
