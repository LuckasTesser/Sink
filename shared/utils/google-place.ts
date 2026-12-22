const PLACE_ID = /^(?:ChIJ|GhIJ)[\w-]{10,}$/
const FEATURE_ID = /0x([0-9a-f]{1,16}):0x([0-9a-f]{1,16})/gi

function littleEndian(hex: string) {
  const padded = hex.padStart(16, '0')
  return Array.from({ length: 8 }, (_, index) => Number.parseInt(padded.slice(14 - index * 2, 16 - index * 2), 16))
}

/** Maps URLs carry a feature ID (0x…:0x…), which holds the same two numbers a Place ID encodes. */
export function featureIdToPlaceId(cell: string, cid: string) {
  const bytes = [0x0A, 0x12, 0x09, ...littleEndian(cell), 0x11, ...littleEndian(cid)]
  return btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')
}

export function isGoogleHost(hostname: string) {
  return /(?:^|\.)google\.(?:com|[a-z]{2}|com?\.[a-z]{2})$/.test(hostname)
    || ['maps.app.goo.gl', 'goo.gl', 'g.co', 'g.page', 'share.google'].includes(hostname)
}

/** Apps share a place as "Name\nhttps://…", so look for the link inside the text. */
export function findUrl(input: string) {
  return /https?:\/\/\S+/.exec(input)?.[0]
}

function decode(value: string) {
  try {
    return decodeURIComponent(value)
  }
  catch {
    return value
  }
}

export interface GooglePlace {
  placeId: string
  name: string
}

export function parseGooglePlace(input: string): GooglePlace | undefined {
  const text = input.trim()
  if (PLACE_ID.test(text))
    return { placeId: text, name: '' }

  const link = findUrl(text)
  if (!link || !URL.canParse(link) || !isGoogleHost(new URL(link).hostname))
    return undefined

  // Consent pages wrap the real address, so it can be encoded twice.
  const href = decode(decode(link))
  const placeId = /place_?id[=:]((?:ChIJ|GhIJ)[\w-]{10,})/i.exec(href)?.[1]
  // Earlier matches can be the surrounding area; the place itself comes last.
  const feature = [...href.matchAll(FEATURE_ID)].at(-1)
  const name = decode(/\/maps\/place\/([^/@?]+)/.exec(link)?.[1] ?? '').replaceAll('+', ' ')
  if (placeId)
    return { placeId, name }
  return feature ? { placeId: featureIdToPlaceId(feature[1]!, feature[2]!), name } : undefined
}

export function createGoogleReviewUrl(placeId: string) {
  return `https://search.google.com/local/writereview?placeid=${placeId}`
}

/** Review links copied from Google Business Profile already open the form and stay untouched. */
export function normalizeGoogleReviewUrl(input: string): string | undefined {
  const link = findUrl(input)
  if (link && URL.canParse(link)) {
    const { hostname, pathname } = new URL(link)
    const code = hostname === 'g.page' ? /^\/r\/([\w-]+)/.exec(pathname)?.[1] : undefined
    if (code)
      return `https://g.page/r/${code}/review`
  }
  const place = parseGooglePlace(input)
  return place ? createGoogleReviewUrl(place.placeId) : undefined
}
