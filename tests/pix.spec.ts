import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { deleteStoredLinks, fetch, fetchWithAuth, postJson, setLinkStoreD1Mode } from './utils'

const slug = `pix-page-${crypto.randomUUID().slice(0, 8)}`

beforeAll(async () => {
  await setLinkStoreD1Mode()
})

afterAll(async () => {
  vi.restoreAllMocks()
  await deleteStoredLinks([slug])
})

describe.sequential('pix payment page', () => {
  it('renders the stored receiver and ignores data sent by the visitor', async () => {
    const { origin } = new URL((await fetch('/robots.txt')).url || 'http://localhost')
    const query = new URLSearchParams({ type: 'email', key: 'loja@exemplo.com', name: '<b>Loja</b>', city: 'São Paulo', amount: '10.00' })
    const created = await postJson('/api/link/create', { url: `${origin}/pix?${query}`, slug, redirectWithQuery: true })
    expect(created.status).toBe(201)

    const response = await fetch(`/${slug}?key=golpe@exemplo.com&name=Golpista`, { redirect: 'manual' })
    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toBe('no-store')
    const html = await response.text()
    expect(html).toContain('0116loja@exemplo.com')
    expect(html).toContain('&lt;b&gt;Loja&lt;/b&gt;')
    expect(html).not.toContain('<b>Loja')
    expect(html).not.toContain('olpista')
    expect(html).not.toContain('golpe@')
  })

  it('never renders payment data straight from the address', async () => {
    const response = await fetch('/pix?type=email&key=golpe@exemplo.com&name=Golpista&city=Rio', { redirect: 'manual' })
    expect(response.status).toBe(302)
    expect(response.headers.get('location')).not.toContain('golpe')
  })
})

describe.sequential('google place lookup', () => {
  it('requires authentication', async () => {
    expect((await fetch('/api/link/google-place?q=padaria')).status).toBe(401)
  })

  it('follows shared links on Google and stops at any other site', async () => {
    const targets: Record<string, string> = {
      'https://maps.app.goo.gl/ok': 'https://maps.google.com/?q=Rua+A&ftid=0x6b12ae37b47f5b37:0x8eaddfcd1b32ca52',
      'https://maps.app.goo.gl/away': 'https://evil.example/?ftid=0x6b12ae37b47f5b37:0x8eaddfcd1b32ca52',
    }
    const requested: string[] = []
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input instanceof Request ? input.url : input)
      requested.push(url)
      return new Response(null, { status: 302, headers: { location: targets[url] ?? '/' } })
    })

    const ok = await fetchWithAuth(`/api/link/google-place?q=${encodeURIComponent('https://maps.app.goo.gl/ok')}`)
    expect((await ok.json() as { places: { placeId: string }[] }).places[0]?.placeId).toBe('ChIJN1t_tDeuEmsRUsoyG83frY4')
    const away = await fetchWithAuth(`/api/link/google-place?q=${encodeURIComponent('https://maps.app.goo.gl/away')}`)
    expect((await away.json() as { places: unknown[] }).places).toEqual([])
    expect(requested.some(url => url.includes('evil.example'))).toBe(false)
  })
})
