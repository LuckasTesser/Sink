export const PIX_KEY_TYPES = ['cpf', 'cnpj', 'phone', 'email', 'random'] as const
export type PixKeyType = typeof PIX_KEY_TYPES[number]

export interface PixData {
  type: PixKeyType
  /** Key in the exact format the central bank directory stores. */
  key: string
  name: string
  city: string
  amount?: string
  description?: string
}

export const PIX_PATH = '/pix'
const MERCHANT_ACCOUNT_MAX_LENGTH = 99

function hasValidCheckDigits(value: string, weights: number[][]) {
  return weights.every((list, index) => {
    const position = value.length - weights.length + index
    // Letters are valid in CNPJ numbers issued since 2026 and count as their ASCII code minus 48.
    const sum = list.reduce((total, weight, i) => total + (value.charCodeAt(i) - 48) * weight, 0)
    const digit = sum % 11 < 2 ? 0 : 11 - sum % 11
    return value.charCodeAt(position) - 48 === digit
  })
}

const CPF_WEIGHTS = [
  [10, 9, 8, 7, 6, 5, 4, 3, 2],
  [11, 10, 9, 8, 7, 6, 5, 4, 3, 2],
]
const CNPJ_WEIGHTS = [
  [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2],
  [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2],
]

/** Returns digits with the country code, or undefined when it cannot be a phone number. */
export function normalizePhone(input: string): string | undefined {
  const international = input.trim().startsWith('+')
  const digits = input.replace(/\D/g, '').replace(/^0+/, '')
  if (!international && (digits.length === 10 || digits.length === 11))
    return `55${digits}`
  if (digits.startsWith('55') && digits.length !== 12 && digits.length !== 13)
    return undefined
  return digits.length >= 8 && digits.length <= 15 && (international || digits.length >= 12) ? digits : undefined
}

export function normalizePixKey(type: PixKeyType, input: string): string | undefined {
  const value = input.trim()
  switch (type) {
    case 'cpf': {
      const digits = value.replace(/\D/g, '')
      return digits.length === 11 && !/^(\d)\1+$/.test(digits) && hasValidCheckDigits(digits, CPF_WEIGHTS) ? digits : undefined
    }
    case 'cnpj': {
      const code = value.replace(/[^0-9a-z]/gi, '').toUpperCase()
      return /^[0-9A-Z]{12}\d{2}$/.test(code) && !/^(.)\1+$/.test(code) && hasValidCheckDigits(code, CNPJ_WEIGHTS) ? code : undefined
    }
    case 'phone': {
      const phone = normalizePhone(value)
      return phone ? `+${phone}` : undefined
    }
    case 'email': {
      const email = value.toLowerCase()
      return email.length <= 77 && /^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/.test(email) ? email : undefined
    }
    case 'random': {
      const uuid = value.toLowerCase()
      return /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(uuid) ? uuid : undefined
    }
  }
}

/** Accepts "10", "10,5", "1.234,50" and "10.50". Returns undefined when invalid, "" when empty. */
export function normalizePixAmount(input: string): string | undefined {
  const value = input.replace(/R\$|\s/gi, '')
  if (!value)
    return ''
  const plain = value.includes(',') ? value.replaceAll('.', '').replace(',', '.') : value
  if (!/^\d{1,9}(?:\.\d{1,2})?$/.test(plain) || Number(plain) <= 0)
    return undefined
  return Number(plain).toFixed(2)
}

export function toPixText(input: string, maxLength: number) {
  return input
    .normalize('NFD')
    .replace(/[^\x20-\x7E]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLength)
    .trim()
}

function field(id: string, value: string) {
  return `${id}${String(value.length).padStart(2, '0')}${value}`
}

function crc16(payload: string) {
  let crc = 0xFFFF
  for (let i = 0; i < payload.length; i++) {
    crc ^= payload.charCodeAt(i) << 8
    for (let bit = 0; bit < 8; bit++)
      crc = (crc & 0x8000 ? (crc << 1) ^ 0x1021 : crc << 1) & 0xFFFF
  }
  return crc.toString(16).toUpperCase().padStart(4, '0')
}

/** Builds the static BR Code that banking apps accept as "Pix copia e cola". */
export function createPixPayload(data: PixData): string {
  const account = field('00', 'br.gov.bcb.pix') + field('01', data.key)
  const room = MERCHANT_ACCOUNT_MAX_LENGTH - account.length - 4
  const description = toPixText(data.description ?? '', Math.max(0, room))
  const payload = [
    field('00', '01'),
    field('26', account + (description ? field('02', description) : '')),
    field('52', '0000'),
    field('53', '986'),
    data.amount ? field('54', data.amount) : '',
    field('58', 'BR'),
    field('59', toPixText(data.name, 25)),
    field('60', toPixText(data.city, 15)),
    field('62', field('05', '***')),
    '6304',
  ].join('')
  return payload + crc16(payload)
}

/** The Pix data travels in the stored target URL, so no extra database column is needed. */
export function createPixUrl(origin: string, data: PixData): string {
  const url = new URL(PIX_PATH, origin)
  url.searchParams.set('type', data.type)
  url.searchParams.set('key', data.key)
  url.searchParams.set('name', data.name)
  url.searchParams.set('city', data.city)
  if (data.amount)
    url.searchParams.set('amount', data.amount)
  if (data.description)
    url.searchParams.set('description', data.description)
  return url.href
}

export function parsePixUrl(input: string): PixData | undefined {
  if (!URL.canParse(input))
    return undefined
  const { pathname, searchParams } = new URL(input)
  const type = PIX_KEY_TYPES.find(item => item === searchParams.get('type'))
  if (pathname !== PIX_PATH || !type)
    return undefined

  const key = normalizePixKey(type, searchParams.get('key') ?? '')
  const name = searchParams.get('name')?.trim() ?? ''
  const city = searchParams.get('city')?.trim() ?? ''
  const amount = normalizePixAmount(searchParams.get('amount') ?? '')
  if (!key || !toPixText(name, 25) || !toPixText(city, 15) || amount === undefined)
    return undefined
  return { type, key, name, city, amount, description: searchParams.get('description')?.trim() ?? '' }
}
