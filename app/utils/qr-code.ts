import type { CornerDotType, CornerSquareType, DotType, Options } from 'qr-code-styling'

export interface QRCodeStyle {
  dots: DotType
  corners: CornerSquareType
  centers: CornerDotType
  color: string
  cornersColor: string
  centersColor: string
  gradient: boolean
  gradientColor: string
  background: string
  transparent: boolean
  logoSize: number
  sizeMm: number
}

export const QR_DOT_TYPES = ['square', 'rounded', 'extra-rounded', 'dots', 'classy', 'classy-rounded'] as const
export const QR_CORNER_TYPES = ['square', 'extra-rounded', 'dot'] as const
export const QR_CENTER_TYPES = ['square', 'dot', 'extra-rounded'] as const

export const DEFAULT_QR_STYLE: QRCodeStyle = {
  dots: 'dots',
  corners: 'extra-rounded',
  centers: 'dot',
  color: '#000000',
  cornersColor: '#000000',
  centersColor: '#000000',
  gradient: false,
  gradientColor: '#1d4ed8',
  background: '#ffffff',
  transparent: false,
  logoSize: 0.4,
  sizeMm: 40,
}

export const QR_PRESETS = [
  { key: 'classic', shapes: { dots: 'square', corners: 'square', centers: 'square' } },
  { key: 'soft', shapes: { dots: 'rounded', corners: 'extra-rounded', centers: 'extra-rounded' } },
  { key: 'dots', shapes: { dots: 'dots', corners: 'extra-rounded', centers: 'dot' } },
  { key: 'fluid', shapes: { dots: 'extra-rounded', corners: 'dot', centers: 'dot' } },
  { key: 'elegant', shapes: { dots: 'classy-rounded', corners: 'extra-rounded', centers: 'dot' } },
] as const

/** Modules are drawn on an exact grid so that no rounding gaps appear in the printed file. */
const PRINT_MODULE_SIZE = 32
/** Share of the image kept empty on each side: about four modules, as scanners expect. */
const QUIET_ZONE = 0.1

const HEX_COLOR = /^#[0-9a-f]{6}$/i

function pick<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return allowed.includes(value as T) ? value as T : fallback
}

function clamp(value: unknown, min: number, max: number, fallback: number) {
  const number = Number(value)
  return Number.isFinite(number) && number > 0 ? Math.min(max, Math.max(min, number)) : fallback
}

/** Accepts whatever is in the browser storage and returns a style that is safe to draw. */
export function normalizeQRStyle(input: unknown): QRCodeStyle {
  const value = (input && typeof input === 'object' ? input : {}) as Partial<Record<keyof QRCodeStyle, unknown>>
  const defaults = DEFAULT_QR_STYLE
  const hex = (color: unknown, fallback: string) =>
    typeof color === 'string' && HEX_COLOR.test(color) ? color : fallback

  return {
    dots: pick(value.dots, QR_DOT_TYPES, defaults.dots as typeof QR_DOT_TYPES[number]),
    corners: pick(value.corners, QR_CORNER_TYPES, defaults.corners as typeof QR_CORNER_TYPES[number]),
    centers: pick(value.centers, QR_CENTER_TYPES, defaults.centers as typeof QR_CENTER_TYPES[number]),
    color: hex(value.color, defaults.color),
    cornersColor: hex(value.cornersColor, defaults.cornersColor),
    centersColor: hex(value.centersColor, defaults.centersColor),
    gradient: value.gradient === true,
    gradientColor: hex(value.gradientColor, defaults.gradientColor),
    background: hex(value.background, defaults.background),
    transparent: value.transparent === true,
    logoSize: clamp(value.logoSize, 0.2, 0.5, defaults.logoSize),
    sizeMm: clamp(value.sizeMm, 15, 300, defaults.sizeMm),
  }
}

export function createQROptions(data: string, style: QRCodeStyle, image: string, size: number): Options {
  return {
    width: size,
    height: size,
    data,
    type: 'svg',
    margin: Math.round(size * QUIET_ZONE),
    qrOptions: { typeNumber: 0, mode: 'Byte', errorCorrectionLevel: image ? 'H' : 'Q' },
    image,
    imageOptions: { hideBackgroundDots: true, imageSize: style.logoSize, margin: Math.round(size / 128) },
    dotsOptions: {
      type: style.dots,
      color: style.color,
      gradient: style.gradient
        ? {
            type: 'linear',
            rotation: Math.PI / 4,
            colorStops: [{ offset: 0, color: style.color }, { offset: 1, color: style.gradientColor }],
          }
        : undefined,
    },
    cornersSquareOptions: { type: style.corners, color: style.cornersColor },
    cornersDotOptions: { type: style.centers, color: style.centersColor },
    backgroundOptions: { color: style.transparent ? 'transparent' : style.background },
  }
}

/** Same code without colors, background or quiet zone, sized so that every module is a whole number. */
export function createPrintQROptions(data: string, style: QRCodeStyle, image: string, moduleCount: number): Options {
  const size = moduleCount * PRINT_MODULE_SIZE
  const options = createQROptions(data, { ...style, gradient: false, transparent: false }, image, size)
  return {
    ...options,
    margin: 0,
    dotsOptions: { type: style.dots, color: '#000000' },
    cornersSquareOptions: { type: style.corners, color: '#000000' },
    cornersDotOptions: { type: style.centers, color: '#000000' },
    backgroundOptions: { color: '#ffffff' },
  }
}

/**
 * qr-code-styling paints one rectangle per color and cuts it with a clip path. Slicers and cutters
 * often ignore clip paths and import a solid square, so replace each pair with the real shapes.
 */
export function flattenQRCodeSvg(svg: SVGSVGElement, print?: { sizeMm: number }) {
  for (const rect of [...svg.querySelectorAll('rect[clip-path]')]) {
    const id = /#([^'")]+)/.exec(rect.getAttribute('clip-path') ?? '')?.[1]
    const fill = rect.getAttribute('fill') ?? '#000000'
    const clip = id ? [...svg.querySelectorAll('clipPath')].find(element => element.id === id) : undefined
    // A gradient spans the whole code, so it still needs the single clipped rectangle.
    if (!clip || fill.startsWith('url('))
      continue

    if (fill === 'transparent' || (print && id?.includes('background-color'))) {
      rect.remove()
      clip.remove()
      continue
    }

    const group = svg.ownerDocument.createElementNS('http://www.w3.org/2000/svg', 'g')
    group.setAttribute('fill', fill)
    for (const shape of [...clip.children]) {
      const rule = shape.getAttribute('clip-rule')
      if (rule) {
        shape.setAttribute('fill-rule', rule)
        shape.removeAttribute('clip-rule')
      }
      group.appendChild(shape)
    }
    rect.replaceWith(group)
    clip.remove()
  }

  if (print) {
    svg.querySelectorAll('image').forEach(image => image.remove())
    svg.setAttribute('width', `${print.sizeMm}mm`)
    svg.setAttribute('height', `${print.sizeMm}mm`)
  }

  svg.querySelectorAll('defs').forEach((defs) => {
    if (!defs.children.length)
      defs.remove()
  })
}

function luminance(hex: string) {
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map((start) => {
    const channel = Number.parseInt(hex.slice(start, start + 2), 16) / 255
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/** Scanners need dark shapes on a clearly lighter background. */
export function isQRStyleReadable(style: QRCodeStyle) {
  const background = luminance(style.transparent ? '#ffffff' : style.background)
  const colors = [style.color, style.cornersColor, style.centersColor]
  if (style.gradient)
    colors.push(style.gradientColor)
  return colors.every(color => (background + 0.05) / (luminance(color) + 0.05) >= 3)
}
