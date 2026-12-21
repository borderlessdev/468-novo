function randomIndex(max: number): number {
  const bytes = new Uint32Array(1)
  crypto.getRandomValues(bytes)
  return bytes[0]! % max
}

function pick(chars: string): string {
  return chars[randomIndex(chars.length)]!
}

/** Gera senha temporária com CSPRNG (padrão: 12 caracteres). */
export function generatePassword(length = 12): string {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ'
  const lower = 'abcdefghijkmnopqrstuvwxyz'
  const digits = '23456789'
  const symbols = '!@#$%'
  const all = upper + lower + digits + symbols
  const size = Math.max(length, 4)
  const required = [pick(upper), pick(lower), pick(digits), pick(symbols)]
  const rest = Array.from({ length: size - required.length }, () => pick(all))
  const chars = [...required, ...rest]
  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = randomIndex(i + 1)
    const current = chars[i]!
    chars[i] = chars[j]!
    chars[j] = current
  }
  return chars.join('')
}
