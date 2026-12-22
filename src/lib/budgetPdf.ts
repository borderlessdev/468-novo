import { jsPDF } from 'jspdf'
import type { BudgetItem } from '@/types'
import { formatCurrency, formatDateTime } from '@/lib/utils'

export interface ApprovedBudgetPdfInput {
  orgName?: string
  visitTitle: string
  clientName: string
  publishedAt?: string
  items: BudgetItem[]
}

function safeFilename(value: string): string {
  return value
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[^\w-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .toLowerCase()
}

/** PDF do orçamento aprovado com a comprovação das duas confirmações (site + e-mail), para a medição. */
export function exportApprovedBudgetPdf(input: ApprovedBudgetPdfInput): void {
  const approved = input.items.filter((item) => item.decision === 'approved')
  const doc = new jsPDF()
  const pageWidth = doc.internal.pageSize.getWidth()
  const pageHeight = doc.internal.pageSize.getHeight()
  const margin = 14
  const textWidth = pageWidth - margin * 2
  let y = 20

  const ensureSpace = (needed: number) => {
    if (y + needed > pageHeight - margin) {
      doc.addPage()
      y = 20
    }
  }

  doc.setFont('helvetica', 'bold')
  doc.setFontSize(15)
  doc.text('Orçamento aprovado', margin, y)
  y += 8
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(10)
  const header = [
    input.orgName ? `Empresa: ${input.orgName}` : undefined,
    `Visita/evento: ${input.visitTitle}`,
    `Cliente: ${input.clientName}`,
    input.publishedAt ? `Orçamento enviado em: ${formatDateTime(input.publishedAt)}` : undefined,
  ].filter((line): line is string => Boolean(line))
  for (const line of header) {
    doc.text(line, margin, y)
    y += 5
  }
  y += 4

  const cols = { desc: margin, qty: margin + 100, unit: margin + 118, total: pageWidth - margin }
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(9)
  doc.text('Item', cols.desc, y)
  doc.text('Qtd', cols.qty, y)
  doc.text('Unitário', cols.unit, y)
  doc.text('Total', cols.total, y, { align: 'right' })
  y += 2
  doc.line(margin, y, pageWidth - margin, y)
  y += 5

  let total = 0
  for (const item of approved) {
    const descLines = doc.splitTextToSize(item.description, 95) as string[]
    const proof = [
      `1ª confirmação (site): ${item.decidedAt ? formatDateTime(item.decidedAt) : '—'}`,
      `2ª confirmação (e-mail): ${
        item.emailConfirmationStatus === 'confirmed' && item.emailConfirmedAt
          ? formatDateTime(item.emailConfirmedAt)
          : 'pendente'
      }`,
    ]
    ensureSpace(descLines.length * 4.5 + proof.length * 4 + 4)
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(9)
    doc.text(descLines, cols.desc, y)
    doc.text(String(item.quantity), cols.qty, y)
    doc.text(formatCurrency(item.unitAmount), cols.unit, y)
    doc.text(formatCurrency(item.lineAmount), cols.total, y, { align: 'right' })
    y += descLines.length * 4.5
    doc.setFontSize(7.5)
    doc.setTextColor(90)
    for (const line of proof) {
      doc.text(line, cols.desc + 2, y)
      y += 4
    }
    doc.setTextColor(0)
    y += 2
    total += item.lineAmount
  }

  ensureSpace(20)
  doc.line(margin, y, pageWidth - margin, y)
  y += 6
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(11)
  doc.text(`Total aprovado: ${formatCurrency(total)}`, cols.total, y, { align: 'right' })
  y += 10

  const allConfirmed = approved.every((item) => item.emailConfirmationStatus === 'confirmed')
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(8)
  const note = allConfirmed
    ? 'Todos os itens acima foram aprovados pelo cliente no site e confirmados pelo link enviado por e-mail.'
    : 'Atenção: há itens aprovados no site ainda sem a 2ª confirmação por e-mail.'
  const noteLines = doc.splitTextToSize(note, textWidth) as string[]
  ensureSpace(noteLines.length * 4 + 6)
  doc.text(noteLines, margin, y)
  y += noteLines.length * 4 + 2
  doc.setTextColor(120)
  doc.text(`Gerado em ${formatDateTime(new Date())}`, margin, y)

  doc.save(`orcamento-aprovado-${safeFilename(input.visitTitle) || 'visita'}.pdf`)
}
