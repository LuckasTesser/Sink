import type { PixData, PixKeyType } from './pix'
import { findUrl, normalizeGoogleReviewUrl } from './google-place'
import { createPixUrl, normalizePhone, normalizePixAmount, normalizePixKey, parsePixUrl, toPixText } from './pix'

export const LINK_TEMPLATE_TYPES = ['google', 'pix', 'whatsapp', 'instagram', 'facebook', 'tiktok', 'youtube', 'link'] as const
export type LinkTemplateType = typeof LINK_TEMPLATE_TYPES[number]
export type LinkTemplateError = 'google' | 'phone' | 'profile' | 'pix_key' | 'pix_name' | 'pix_city' | 'pix_amount'

export interface LinkTemplateValues {
  google: string
  phone: string
  message: string
  profile: string
  reviews: boolean
  pixType: PixKeyType
  pixKey: string
  pixName: string
  pixCity: string
  pixAmount: string
  pixDescription: string
}

export function createLinkTemplateValues(): LinkTemplateValues {
  return {
    google: '',
    phone: '',
    message: '',
    profile: '',
    reviews: false,
    pixType: 'cpf',
    pixKey: '',
    pixName: '',
    pixCity: '',
    pixAmount: '',
    pixDescription: '',
  }
}

const PROFILES = {
  instagram: { hosts: ['instagram.com'], name: /^[\w.]{1,30}$/, url: (name: string) => `https://www.instagram.com/${name}/` },
  tiktok: { hosts: ['tiktok.com'], name: /^[\w.]{2,24}$/, url: (name: string) => `https://www.tiktok.com/@${name}` },
  youtube: { hosts: ['youtube.com', 'youtu.be'], name: /^[\w.-]{3,30}$/, url: (name: string) => `https://www.youtube.com/@${name}` },
  facebook: { hosts: ['facebook.com', 'fb.com', 'fb.me'], name: /^[\w.-]{2,80}$/, url: (name: string) => `https://www.facebook.com/${name}` },
} as const
export type ProfileType = keyof typeof PROFILES

export function isProfileType(type: LinkTemplateType): type is ProfileType {
  return type in PROFILES
}

function matchesHost(hostname: string, hosts: readonly string[]) {
  return hosts.some(host => hostname === host || hostname.endsWith(`.${host}`))
}

/** Accepts "@name", "name" or a pasted profile link. */
export function normalizeProfileUrl(type: ProfileType, input: string, reviews = false): string | undefined {
  const { hosts, name, url } = PROFILES[type]
  const text = input.trim()
  const link = findUrl(text) ?? (hosts.some(host => text.replace(/^(?:www|m)\./, '').startsWith(`${host}/`)) ? `https://${text}` : undefined)
  let handle = text.replace(/^@/, '')

  if (link) {
    if (!URL.canParse(link))
      return undefined
    const { hostname, pathname, searchParams } = new URL(link)
    if (!matchesHost(hostname, hosts))
      return undefined
    const parts = pathname.split('/').filter(Boolean)
    const id = searchParams.get('id')
    if (type === 'facebook' && parts[0] === 'profile.php' && id && /^\d+$/.test(id))
      return `https://www.facebook.com/profile.php?id=${id}${reviews ? '&sk=reviews' : ''}`
    const isHandle = type === 'youtube' || type === 'tiktok' ? parts[0]?.startsWith('@') : parts.length === 1 || parts[1] === 'reviews'
    if (!isHandle)
      return parts.length ? link : undefined
    handle = parts[0]!.replace(/^@/, '')
  }

  if (!name.test(handle))
    return undefined
  return `${url(handle)}${type === 'facebook' && reviews ? '/reviews' : ''}`
}

export function getPixData(values: LinkTemplateValues): PixData | LinkTemplateError {
  const key = normalizePixKey(values.pixType, values.pixKey)
  if (!key)
    return 'pix_key'
  if (!toPixText(values.pixName, 25))
    return 'pix_name'
  if (!toPixText(values.pixCity, 15))
    return 'pix_city'
  const amount = normalizePixAmount(values.pixAmount)
  if (amount === undefined)
    return 'pix_amount'
  return {
    type: values.pixType,
    key,
    name: values.pixName.trim(),
    city: values.pixCity.trim(),
    amount,
    description: values.pixDescription.trim(),
  }
}

export function buildTemplateUrl(
  type: Exclude<LinkTemplateType, 'link'>,
  values: LinkTemplateValues,
  origin: string,
): { url: string, error?: LinkTemplateError } {
  if (type === 'google') {
    const url = normalizeGoogleReviewUrl(values.google)
    return url ? { url } : { url: '', error: 'google' }
  }
  if (type === 'whatsapp') {
    const phone = normalizePhone(values.phone)
    if (!phone)
      return { url: '', error: 'phone' }
    const message = values.message.trim()
    return { url: `https://wa.me/${phone}${message ? `?text=${encodeURIComponent(message)}` : ''}` }
  }
  if (type === 'pix') {
    const data = getPixData(values)
    return typeof data === 'string' ? { url: '', error: data } : { url: createPixUrl(origin, data) }
  }
  const url = normalizeProfileUrl(type, values.profile, values.reviews)
  return url ? { url } : { url: '', error: 'profile' }
}

/** Recognizes a stored link so that it can be edited with the same fields that created it. */
export function parseTemplateUrl(url: string): { type: LinkTemplateType, values: LinkTemplateValues } {
  const values = createLinkTemplateValues()
  if (!URL.canParse(url))
    return { type: 'link', values }

  const pix = parsePixUrl(url)
  if (pix) {
    return {
      type: 'pix',
      values: {
        ...values,
        pixType: pix.type,
        pixKey: pix.key,
        pixName: pix.name,
        pixCity: pix.city,
        pixAmount: pix.amount?.replace('.', ',') ?? '',
        pixDescription: pix.description ?? '',
      },
    }
  }

  const { hostname, pathname, searchParams } = new URL(url)
  if (hostname === 'wa.me' && normalizePhone(`+${pathname.slice(1)}`))
    return { type: 'whatsapp', values: { ...values, phone: `+${pathname.slice(1)}`, message: searchParams.get('text') ?? '' } }
  if (normalizeGoogleReviewUrl(url) === url)
    return { type: 'google', values: { ...values, google: url } }

  for (const type of Object.keys(PROFILES) as ProfileType[]) {
    if (!matchesHost(hostname, PROFILES[type].hosts))
      continue
    const reviews = type === 'facebook' && (/\/reviews\/?$/.test(pathname) || searchParams.get('sk') === 'reviews')
    if (normalizeProfileUrl(type, url, reviews) === url)
      return { type, values: { ...values, profile: url, reviews } }
  }
  return { type: 'link', values }
}
