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

/** Separadores só entre grupos já iniciados, para o backspace não travar num "." ou "-". */
function applyGroups(chars: string, sizes: number[], separators: string[]): string {
  let out = ''
  let index = 0
  sizes.forEach((size, group) => {
    const part = chars.slice(index, index + size)
    if (!part) return
    out += (group > 0 ? separators[group - 1] : '') + part
    index += size
  })
  return out
}

/**
 * Máscara do campo "RG ou CPF" enquanto digita: até 9 caracteres segue o RG
 * (12.345.678-9, aceita X no final); a partir do 10º dígito, o CPF (123.456.789-01).
 * Valores com letras (ex.: "MG-12.345.678") ficam como digitados.
 */
export function formatBrDocumentInput(value: string): string {
  if (/[^\d.\-\s/xX]/.test(value)) return value
  const chars = value.replace(/[^\dxX]/g, '').toUpperCase()
  if (/X./.test(chars)) return value
  if (chars.length <= 9) return applyGroups(chars, [2, 3, 3, 1], ['.', '.', '-'])
  if (chars.includes('X')) return value
  return applyGroups(chars.slice(0, 11), [3, 3, 3, 2], ['.', '.', '-'])
}

/** Normaliza o valor salvo: CPF formatado; RG como digitado (só dígitos se passou de 9). */
export function normalizeBrDocument(value: string): string {
  if (detectBrDocument(value) === 'cpf') return formatCpf(value)
  const trimmed = value.trim()
  const digits = onlyDigits(trimmed)
  return /^[\d.\-\s]+$/.test(trimmed) && digits.length > 9 ? digits : trimmed
}
