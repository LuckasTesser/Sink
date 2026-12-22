import type { GooglePlace } from '#shared/utils/google-place'
import { z } from 'zod'
import { findUrl, isGoogleHost, parseGooglePlace } from '#shared/utils/google-place'

defineRouteMeta({
  openAPI: {
    description: 'Find a Google Maps place from a shared link or, when a Places API key is configured, by name',
    security: [{ bearerAuth: [] }],
    parameters: [
      {
        name: 'q',
        in: 'query',
        required: true,
        schema: { type: 'string' },
        description: 'A Google Maps link or the name of the place',
      },
    ],
  },
})

const MAX_REDIRECTS = 6
const TIMEOUT = 5000

/** Follows a shared link only while it stays on Google, reading each address on the way. */
async function resolveSharedLink(link: string): Promise<GooglePlace | undefined> {
  let url = new URL(link)
  for (let count = 0; count <= MAX_REDIRECTS; count++) {
    if (url.protocol !== 'https:' || url.port || !isGoogleHost(url.hostname))
      return undefined
    const place = parseGooglePlace(url.href)
    if (place)
      return place

    const response = await globalThis.fetch(url.href, {
      redirect: 'manual',
      headers: { 'accept-language': 'pt-BR,pt;q=0.9' },
      signal: AbortSignal.timeout(TIMEOUT),
    })
    await response.body?.cancel()
    const location = response.headers.get('location')
    if (!location || !URL.canParse(location, url.href))
      return undefined
    url = new URL(location, url.href)
  }
}

async function searchPlaces(query: string, key: string) {
  const response = await globalThis.fetch('https://places.googleapis.com/v1/places:searchText', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-goog-api-key': key,
      // Only Pro fields: asking for more would move every search to a costlier tier.
      'x-goog-fieldmask': 'places.id,places.displayName,places.formattedAddress',
    },
    body: JSON.stringify({ textQuery: query, languageCode: 'pt-BR', regionCode: 'BR', pageSize: 5 }),
    signal: AbortSignal.timeout(TIMEOUT),
  })
  if (!response.ok) {
    console.error({ event: 'google_place.search.failed', status: response.status })
    throw createError({ status: 502, statusText: 'Google Places search failed' })
  }
  const { places = [] } = await response.json() as {
    places?: { id: string, displayName?: { text?: string }, formattedAddress?: string }[]
  }
  return places.map(place => ({
    placeId: place.id,
    name: place.displayName?.text ?? '',
    address: place.formattedAddress ?? '',
  }))
}

export default eventHandler(async (event) => {
  const { q } = await getValidatedQuery(event, z.object({ q: z.string().trim().min(2).max(2048) }).parse)
  const { googlePlacesKey } = useRuntimeConfig(event)
  const link = findUrl(q)

  if (link || parseGooglePlace(q)) {
    const place = parseGooglePlace(q) ?? (URL.canParse(link!) ? await resolveSharedLink(link!).catch(() => undefined) : undefined)
    return { search: Boolean(googlePlacesKey), places: place ? [{ ...place, address: '' }] : [] }
  }

  return {
    search: Boolean(googlePlacesKey),
    places: googlePlacesKey ? await searchPlaces(q, googlePlacesKey) : [],
  }
})
