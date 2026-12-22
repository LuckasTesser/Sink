import { describe, expect, it } from 'vitest'
import { featureIdToPlaceId, normalizeGoogleReviewUrl, parseGooglePlace } from '#shared/utils/google-place'
import { buildTemplateUrl, createLinkTemplateValues, normalizeProfileUrl, parseTemplateUrl } from '#shared/utils/link-templates'
import { createPixPayload, normalizePhone, normalizePixAmount, normalizePixKey, parsePixUrl } from '#shared/utils/pix'

const PLACE_ID = 'ChIJN1t_tDeuEmsRUsoyG83frY4'
const FEATURE_ID = '0x6b12ae37b47f5b37:0x8eaddfcd1b32ca52'
const REVIEW_URL = `https://search.google.com/local/writereview?placeid=${PLACE_ID}`

describe('google review links', () => {
  it('converts a Maps feature ID to the documented Place ID', () => {
    expect(featureIdToPlaceId('6b12ae37b47f5b37', '8eaddfcd1b32ca52')).toBe(PLACE_ID)
  })

  it('reads every shape a place is shared in', () => {
    const maps = `https://www.google.com/maps/place/Padaria+do+Z%C3%A9/@-33.8,151.1,17z/data=!3m1!4b1!4m6!3m5!1s${FEATURE_ID}!8m2!3d-33.8`
    expect(parseGooglePlace(maps)).toEqual({ placeId: PLACE_ID, name: 'Padaria do Zé' })
    for (const input of [
      PLACE_ID,
      REVIEW_URL,
      `Padaria\n${maps}`,
      `https://maps.google.com/?q=Rua+A&ftid=${FEATURE_ID}`,
      `https://consent.google.com/m?continue=${encodeURIComponent(maps)}&gl=BR`,
    ]) {
      expect(normalizeGoogleReviewUrl(input), input).toBe(REVIEW_URL)
    }
    expect(normalizeGoogleReviewUrl('https://g.page/r/CdYtestEBM')).toBe('https://g.page/r/CdYtestEBM/review')
  })

  it('rejects names, short links and other sites', () => {
    expect(normalizeGoogleReviewUrl('Padaria do Zé')).toBeUndefined()
    expect(normalizeGoogleReviewUrl('https://maps.app.goo.gl/abc123')).toBeUndefined()
    expect(normalizeGoogleReviewUrl(`https://evil.example/?ftid=${FEATURE_ID}`)).toBeUndefined()
    expect(normalizeGoogleReviewUrl(`https://google.com.evil.example/?ftid=${FEATURE_ID}`)).toBeUndefined()
  })
})

describe('pix', () => {
  it('builds the example payload of the central bank manual', () => {
    expect(createPixPayload({
      type: 'random',
      key: '123e4567-e12b-12d1-a456-426655440000',
      name: 'Fulano de Tal',
      city: 'BRASILIA',
    })).toBe('00020126580014br.gov.bcb.pix0136123e4567-e12b-12d1-a456-4266554400005204000053039865802BR5913Fulano de Tal6008BRASILIA62070503***63041D3D')
  })

  it('normalizes keys and refuses typos', () => {
    expect(normalizePixKey('cpf', '529.982.247-25')).toBe('52998224725')
    expect(normalizePixKey('cpf', '529.982.247-26')).toBeUndefined()
    expect(normalizePixKey('cpf', '111.111.111-11')).toBeUndefined()
    expect(normalizePixKey('cnpj', '11.222.333/0001-81')).toBe('11222333000181')
    expect(normalizePixKey('cnpj', '12.ABC.345/01DE-35')).toBe('12ABC34501DE35')
    expect(normalizePixKey('phone', '(11) 98765-4321')).toBe('+5511987654321')
    expect(normalizePixKey('email', ' Loja@Exemplo.com ')).toBe('loja@exemplo.com')
    expect(normalizePixKey('random', 'abc')).toBeUndefined()
  })

  it('reads Brazilian amounts', () => {
    expect(normalizePixAmount('')).toBe('')
    expect(normalizePixAmount('10')).toBe('10.00')
    expect(normalizePixAmount('R$ 1.234,5')).toBe('1234.50')
    expect(normalizePixAmount('10.50')).toBe('10.50')
    expect(normalizePixAmount('0')).toBeUndefined()
    expect(normalizePixAmount('dez')).toBeUndefined()
  })

  it('keeps a long description inside the field limit', () => {
    const payload = createPixPayload({ type: 'email', key: `${'a'.repeat(65)}@exemplo.com`, name: 'José Ação', city: 'São Paulo', description: 'x'.repeat(200) })
    expect(Number(payload.slice(8, 10))).toBeLessThanOrEqual(99)
    expect(payload).toContain('5909Jose Acao6009Sao Paulo')
  })
})

describe('link templates', () => {
  it('normalizes phones', () => {
    expect(normalizePhone('11 98765-4321')).toBe('5511987654321')
    expect(normalizePhone('+351 912 345 678')).toBe('351912345678')
    expect(normalizePhone('98765-4321')).toBeUndefined()
  })

  it('normalizes profiles', () => {
    expect(normalizeProfileUrl('instagram', '@3dtesser')).toBe('https://www.instagram.com/3dtesser/')
    expect(normalizeProfileUrl('instagram', 'https://instagram.com/3dtesser?igsh=abc')).toBe('https://www.instagram.com/3dtesser/')
    expect(normalizeProfileUrl('instagram', 'www.instagram.com/3dtesser')).toBe('https://www.instagram.com/3dtesser/')
    expect(normalizeProfileUrl('instagram', 'https://example.com/3dtesser')).toBeUndefined()
    expect(normalizeProfileUrl('instagram', 'loja do ze')).toBeUndefined()
    expect(normalizeProfileUrl('facebook', 'lojadoze', true)).toBe('https://www.facebook.com/lojadoze/reviews')
    expect(normalizeProfileUrl('tiktok', 'https://www.tiktok.com/@loja?lang=pt')).toBe('https://www.tiktok.com/@loja')
  })

  it('reopens every template with the values that created it', () => {
    const base = createLinkTemplateValues()
    const cases = [
      ['google', { google: REVIEW_URL }],
      ['whatsapp', { phone: '11987654321', message: 'Olá! Vim pela plaquinha & quero 1' }],
      ['instagram', { profile: '3dtesser' }],
      ['facebook', { profile: 'lojadoze', reviews: true }],
      ['tiktok', { profile: 'loja' }],
      ['youtube', { profile: 'loja' }],
      ['pix', { pixType: 'phone', pixKey: '11987654321', pixName: 'Loja do Zé', pixCity: 'São Paulo', pixAmount: '10,5' }],
    ] as const
    for (const [type, input] of cases) {
      const { url } = buildTemplateUrl(type, { ...base, ...input }, 'https://qr.example')
      const parsed = parseTemplateUrl(url)
      expect(parsed.type, url).toBe(type)
      expect(buildTemplateUrl(type, parsed.values, 'https://qr.example').url).toBe(url)
    }
    expect(parseTemplateUrl('https://example.com/pix').type).toBe('link')
    expect(parsePixUrl('https://qr.example/pix?type=cpf&key=1&name=a&city=b')).toBeUndefined()
  })
})
