export default defineAppConfig({
  title: '3DTesser',
  documentation: 'https://docs.sink.cool',
  github: 'https://github.com/miantiao-me/sink',
  // AGPL-3.0: visitors must be able to reach the source of this modified version.
  source: 'https://github.com/LuckasTesser/Sink/tree/producao',
  twitter: '',
  description: 'Links e QR Codes da 3DTesser.',
  image: 'https://qr.tesser.dev/banner.png',
  previewTTL: 300, // 5 minutes
  slugRegex: /^[a-z0-9]+(?:-[a-z0-9]+)*$/i,
  reserveSlug: [
    'dashboard',
    'pix',
  ],
})
