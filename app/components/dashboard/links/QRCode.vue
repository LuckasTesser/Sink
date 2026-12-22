<script setup lang="ts">
import type { QRCodeStyle } from '@/utils/qr-code'
import { Download, ImagePlus, RotateCcw, TriangleAlert, X } from '@lucide/vue'
import { useLocalStorage } from '@vueuse/core'
import QRCodeStyling from 'qr-code-styling'
import { toast } from 'vue-sonner'
import { parseTemplateUrl } from '#shared/utils/link-templates'
import { LINK_TEMPLATE_ICONS } from '@/utils/link-template-icons'
import {
  createPrintQROptions,
  createQROptions,
  DEFAULT_QR_STYLE,
  flattenQRCodeSvg,
  isQRStyleReadable,
  normalizeQRStyle,
  QR_CENTER_TYPES,
  QR_CORNER_TYPES,
  QR_DOT_TYPES,
  QR_PRESETS,
} from '@/utils/qr-code'

const props = withDefaults(defineProps<{
  data: string
  image?: string
  target?: string
}>(), {
  image: '',
  target: '',
})

const PREVIEW_SIZE = 256
const EXPORT_SIZE = 2048
const LOGO_SIZE = 512

const { t } = useI18n()
const id = useId()
const style = useLocalStorage<QRCodeStyle>('SinkQRCodeStyle', { ...DEFAULT_QR_STYLE })
style.value = normalizeQRStyle(style.value)

const logo = shallowRef('')
const siteIcon = shallowRef('')
const qrCodeEl = useTemplateRef<HTMLElement>('qrCodeEl')
const logoInput = useTemplateRef<HTMLInputElement>('logoInput')
const templateIconEl = useTemplateRef<HTMLElement>('templateIconEl')
const templateLogo = shallowRef('')
const templateType = computed(() => parseTemplateUrl(props.target).type)
const readable = computed(() => isQRStyleReadable(style.value))

const colorFields = computed(() => [
  { key: 'color' as const, label: t('links.qr.color') },
  ...(style.value.gradient ? [{ key: 'gradientColor' as const, label: t('links.qr.gradient_color') }] : []),
  { key: 'cornersColor' as const, label: t('links.qr.corners_color') },
  { key: 'centersColor' as const, label: t('links.qr.centers_color') },
  ...(!style.value.transparent ? [{ key: 'background' as const, label: t('links.qr.background') }] : []),
])

const shapeFields = computed(() => [
  { key: 'dots' as const, label: t('links.qr.dots'), types: QR_DOT_TYPES },
  { key: 'corners' as const, label: t('links.qr.corners'), types: QR_CORNER_TYPES },
  { key: 'centers' as const, label: t('links.qr.centers'), types: QR_CENTER_TYPES },
])

const logoSize = computed({
  get: () => [Math.round(style.value.logoSize * 100)],
  set: ([value]) => { style.value.logoSize = (value ?? 40) / 100 },
})

const qrCode = new QRCodeStyling(createQROptions(props.data, style.value, '', PREVIEW_SIZE))

watch([style, logo, () => props.data], () => {
  qrCode.update(createQROptions(props.data, normalizeQRStyle(style.value), logo.value, PREVIEW_SIZE))
}, { deep: true })

function isPresetActive(shapes: typeof QR_PRESETS[number]['shapes']) {
  return shapes.dots === style.value.dots
    && shapes.corners === style.value.corners
    && shapes.centers === style.value.centers
}

function resetStyle() {
  style.value = { ...DEFAULT_QR_STYLE }
  logo.value = ''
}

function saveFile(blob: Blob, extension: string) {
  const slug = props.data.split('/').pop()
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `qr_${slug}.${extension}`
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

async function download(format: 'svg' | 'print' | 'png') {
  try {
    const current = normalizeQRStyle(style.value)
    const moduleCount = qrCode._qr?.getModuleCount()
    if (!moduleCount)
      throw new Error('QR code is not ready')

    // qr-code-styling 1.9.2 reuses the PNG canvas from the first export, and update() redraws only the SVG.
    // Export from a fresh instance until kozakdenys/qr-code-styling#325 is released.
    const source = new QRCodeStyling(format === 'print'
      ? createPrintQROptions(props.data, current, logo.value, moduleCount)
      : createQROptions(props.data, current, logo.value, EXPORT_SIZE))
    const raw = await source.getRawData(format === 'png' ? 'png' : 'svg')
    if (!(raw instanceof Blob))
      throw new Error('QR code export is empty')
    if (format === 'png')
      return saveFile(raw, 'png')

    const file = new DOMParser().parseFromString(await raw.text(), 'image/svg+xml')
    flattenQRCodeSvg(
      file.documentElement as unknown as SVGSVGElement,
      format === 'print' ? { sizeMm: current.sizeMm } : undefined,
    )
    saveFile(
      new Blob([new XMLSerializer().serializeToString(file)], { type: 'image/svg+xml' }),
      format === 'print' ? `3d-${current.sizeMm}mm.svg` : 'svg',
    )
  }
  catch (error) {
    console.error(error)
    toast.error(t('links.qr.download_failed'))
  }
}

async function toPng(blob: Blob, size: number) {
  const url = URL.createObjectURL(blob)
  try {
    const icon = new Image()
    icon.src = url
    await icon.decode()
    const sourceWidth = icon.naturalWidth || size
    const sourceHeight = icon.naturalHeight || size
    const scale = Math.min(size / sourceWidth, size / sourceHeight)
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(sourceWidth * scale))
    canvas.height = Math.max(1, Math.round(sourceHeight * scale))
    canvas.getContext('2d')?.drawImage(icon, 0, 0, canvas.width, canvas.height)
    return canvas.toDataURL('image/png')
  }
  finally {
    URL.revokeObjectURL(url)
  }
}

async function pickLogo(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file)
    return
  try {
    logo.value = await toPng(file, LOGO_SIZE)
  }
  catch {
    toast.error(t('links.qr.logo_failed'))
  }
}

/** Uses the icon of the linked network in the same color as the code. */
async function applyTemplateIcon() {
  const icon = templateIconEl.value?.querySelector('svg')?.cloneNode(true) as SVGSVGElement | undefined
  if (!icon)
    return
  icon.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
  icon.setAttribute('width', '512')
  icon.setAttribute('height', '512')
  icon.setAttribute('fill', style.value.color)
  icon.style.color = style.value.color
  try {
    templateLogo.value = await toPng(new Blob([icon.outerHTML], { type: 'image/svg+xml' }), LOGO_SIZE)
    logo.value = templateLogo.value
  }
  catch {
    toast.error(t('links.qr.logo_failed'))
  }
}

watch(() => style.value.color, () => {
  if (logo.value && logo.value === templateLogo.value)
    void applyTemplateIcon()
})

onMounted(async () => {
  if (!qrCodeEl.value)
    return
  qrCode.append(qrCodeEl.value)
  if (!props.image)
    return

  try {
    const response = await fetch(props.image, {
      mode: 'cors',
      credentials: 'omit',
      signal: AbortSignal.timeout(3000),
    })
    if (response.ok)
      siteIcon.value = await toPng(await response.blob(), LOGO_SIZE)
  }
  catch {
    // The site icon is optional: the code works without it.
  }
})
</script>

<template>
  <div
    class="
      grid w-full min-w-0 gap-5
      md:grid-cols-[17rem_minmax(0,1fr)]
    "
  >
    <div
      class="
        flex flex-col items-center gap-3
        md:sticky md:top-0 md:self-start
      "
    >
      <div
        ref="qrCodeEl"
        :data-text="data"
        role="img"
        :aria-label="$t('links.qr.text_alternative', { url: data })"
        class="
          rounded-lg border border-border bg-white p-1 shadow-sm
          [&>svg]:block [&>svg]:size-64
        "
      />
      <p
        v-if="!readable"
        role="status"
        class="flex max-w-64 items-start gap-2 text-sm text-destructive"
      >
        <TriangleAlert aria-hidden="true" class="mt-0.5 size-4 shrink-0" />
        {{ $t('links.qr.low_contrast') }}
      </p>
      <div class="grid w-64 grid-cols-2 gap-2">
        <Button class="col-span-2" @click="download('print')">
          <Download aria-hidden="true" />
          {{ $t('links.qr.download_print') }}
        </Button>
        <Button variant="outline" @click="download('svg')">
          SVG
        </Button>
        <Button variant="outline" @click="download('png')">
          PNG
        </Button>
      </div>
      <div class="flex w-64 items-center justify-between gap-2">
        <Label :for="`${id}-size`">{{ $t('links.qr.size_mm') }}</Label>
        <Input
          :id="`${id}-size`"
          v-model.number="style.sizeMm"
          type="number"
          min="15"
          max="300"
          class="w-24"
        />
      </div>
    </div>

    <div class="flex min-w-0 flex-col gap-5">
      <fieldset class="flex flex-col gap-2">
        <legend class="mb-2 text-sm font-medium">
          {{ $t('links.qr.presets') }}
        </legend>
        <div class="flex flex-wrap gap-2">
          <Button
            v-for="preset in QR_PRESETS"
            :key="preset.key"
            size="sm"
            :variant="isPresetActive(preset.shapes) ? 'default' : 'outline'"
            :aria-pressed="isPresetActive(preset.shapes)"
            @click="Object.assign(style, preset.shapes)"
          >
            {{ $t(`links.qr.preset.${preset.key}`) }}
          </Button>
        </div>
      </fieldset>

      <div
        class="
          grid gap-3
          sm:grid-cols-3
        "
      >
        <div v-for="field in shapeFields" :key="field.key" class="grid gap-1.5">
          <Label :for="`${id}-${field.key}`">{{ field.label }}</Label>
          <NativeSelect
            :id="`${id}-${field.key}`" v-model="style[field.key]" class="w-full"
          >
            <NativeSelectOption v-for="type in field.types" :key="type" :value="type">
              {{ $t(`links.qr.shape.${type}`) }}
            </NativeSelectOption>
          </NativeSelect>
        </div>
      </div>

      <div
        class="
          grid grid-cols-2 gap-3
          sm:grid-cols-3
        "
      >
        <label
          v-for="field in colorFields"
          :key="field.key"
          class="flex cursor-pointer items-center gap-2 text-sm"
        >
          <span
            class="
              relative size-9 shrink-0 overflow-hidden rounded-full border
              border-input
              focus-within:ring-3 focus-within:ring-ring/50
            "
            :style="{ backgroundColor: style[field.key] }"
          >
            <input
              v-model="style[field.key]"
              type="color"
              class="absolute inset-0 size-full cursor-pointer opacity-0"
            >
          </span>
          {{ field.label }}
        </label>
      </div>

      <div class="flex flex-wrap gap-x-6 gap-y-3">
        <div class="flex items-center gap-2">
          <Switch :id="`${id}-gradient`" v-model="style.gradient" />
          <Label :for="`${id}-gradient`">{{ $t('links.qr.gradient') }}</Label>
        </div>
        <div class="flex items-center gap-2">
          <Switch :id="`${id}-transparent`" v-model="style.transparent" />
          <Label :for="`${id}-transparent`">{{ $t('links.qr.transparent') }}</Label>
        </div>
      </div>

      <div class="grid gap-3">
        <span class="text-sm font-medium">{{ $t('links.qr.logo') }}</span>
        <div class="flex flex-wrap gap-2">
          <input
            ref="logoInput"
            type="file"
            accept="image/*"
            class="hidden"
            :aria-label="$t('links.qr.logo_upload')"
            @change="pickLogo"
          >
          <Button variant="outline" size="sm" @click="logoInput?.click()">
            <ImagePlus aria-hidden="true" />
            {{ $t('links.qr.logo_upload') }}
          </Button>
          <Button v-if="templateType !== 'link'" variant="outline" size="sm" @click="applyTemplateIcon">
            <span ref="templateIconEl" class="contents">
              <component :is="LINK_TEMPLATE_ICONS[templateType]" aria-hidden="true" />
            </span>
            {{ $t('links.qr.logo_template', { name: $t(`links.template.type.${templateType}`) }) }}
          </Button>
          <Button v-if="siteIcon && logo !== siteIcon" variant="outline" size="sm" @click="logo = siteIcon">
            {{ $t('links.qr.logo_site') }}
          </Button>
          <Button v-if="logo" variant="ghost" size="sm" @click="logo = ''">
            <X aria-hidden="true" />
            {{ $t('links.qr.logo_remove') }}
          </Button>
        </div>
        <div v-if="logo" class="grid gap-2">
          <span class="text-sm">{{ $t('links.qr.logo_size') }}</span>
          <Slider v-model="logoSize" :min="20" :max="50" :step="5" :aria-label="$t('links.qr.logo_size')" />
        </div>
      </div>

      <p class="text-sm text-muted-foreground">
        {{ $t('links.qr.print_hint') }}
      </p>
      <Button variant="ghost" size="sm" class="self-start" @click="resetStyle">
        <RotateCcw aria-hidden="true" />
        {{ $t('links.qr.reset') }}
      </Button>
    </div>
  </div>
</template>
