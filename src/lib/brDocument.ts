export type BrDocumentKind = 'cpf' | 'rg' | 'empty'

function onlyDigits(value: string): string {
  return value.replace(/\D/g, '')
}

export function isValidCpf(value: string): boolean {
  const digits = onlyDigits(value)
  if (digits.length !== 11 || /^(\d)\1{10}$/.test(digits)) return false
  const calc = (length: number) => {
    let sum = 0
    for (let i = 0; i < length; i += 1) sum += Number(digits[i]) * (length + 1 - i)
    const rest = (sum * 10) % 11
    return rest === 10 ? 0 : rest
  }
  return calc(9) === Number(digits[9]) && calc(10) === Number(digits[10])
}

export function formatCpf(value: string): string {
  const d = onlyDigits(value).slice(0, 11)
  return d.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4')
}

/** Campo único "RG ou CPF": CPF válido (11 dígitos) é reconhecido; o resto é tratado como RG. */
export function detectBrDocument(value: string): BrDocumentKind {
  const trimmed = value.trim()
  if (!trimmed) return 'empty'
  if (/^[\d.\-\s]+$/.test(trimmed) && isValidCpf(trimmed)) return 'cpf'
  return 'rg'
}

/** Normaliza o valor salvo: CPF formatado; RG como digitado. */
export function normalizeBrDocument(value: string): string {
  return detectBrDocument(value) === 'cpf' ? formatCpf(value) : value.trim()
}
