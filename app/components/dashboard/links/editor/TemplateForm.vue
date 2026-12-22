<script setup lang="ts">
import type { LinkTemplateType, LinkTemplateValues } from '#shared/utils/link-templates'
import { Copy, ExternalLink, Loader2, MapPin, Search } from '@lucide/vue'
import { useClipboard, useDebounceFn } from '@vueuse/core'
import { toast } from 'vue-sonner'
import { findUrl, parseGooglePlace } from '#shared/utils/google-place'
import {
  buildTemplateUrl,
  getPixData,
  isProfileType,
  LINK_TEMPLATE_TYPES,
  parseTemplateUrl,
} from '#shared/utils/link-templates'
import { createPixPayload, PIX_KEY_TYPES } from '#shared/utils/pix'
import { LINK_TEMPLATE_ICONS } from '@/utils/link-template-icons'

interface PlaceResult {
  placeId: string
  name: string
  address: string
}

const props = defineProps<{
  idPrefix: string
  url: string
  invalid: boolean
}>()

const emit = defineEmits<{
  'update:url': [url: string]
  'suggestComment': [comment: string]
}>()

const type = defineModel<LinkTemplateType>('type', { required: true })

const { t } = useI18n()
const requestUrl = useRequestURL()
const { copy } = useClipboard({ legacy: true })
const initial = parseTemplateUrl(props.url)
const values = reactive<LinkTemplateValues>(initial.values)

const places = ref<PlaceResult[]>([])
const placeName = shallowRef('')
const placePending = shallowRef(false)
const placeMissing = shallowRef(false)
let placeGeneration = 0
let selectedPlace: PlaceResult | undefined

const result = computed(() => type.value === 'link'
  ? { url: props.url }
  : buildTemplateUrl(type.value, values, requestUrl.origin))
const pix = computed(() => {
  const data = type.value === 'pix' ? getPixData(values) : undefined
  return typeof data === 'object' ? data : undefined
})
const typeLabel = computed(() => t(`links.template.type.${type.value}`))

const input = computed(() => type.value === 'google' ? values.google.trim() : values.profile.trim())
/** Text that is a business or person name instead of a link or a @handle. */
const searchText = computed(() => {
  if (result.value.url || !input.value || findUrl(input.value))
    return ''
  return type.value === 'google' || (isProfileType(type.value) && input.value.length > 1) ? input.value : ''
})
const searchHref = computed(() => type.value === 'google'
  ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(searchText.value)}`
  : `https://www.google.com/search?q=${encodeURIComponent(`${searchText.value} ${typeLabel.value}`)}`)

const headline = computed(() => {
  const { url } = result.value
  if (!url)
    return ''
  if (type.value === 'google')
    return placeName.value
  if (type.value === 'whatsapp')
    return `+${new URL(url).pathname.slice(1)}`
  if (type.value === 'pix')
    return pix.value?.name ?? ''
  const { pathname, searchParams } = new URL(url)
  return searchParams.get('id') ?? pathname.split('/').filter(Boolean)[0] ?? ''
})

const pixAmount = computed(() => pix.value?.amount
  ? new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(pix.value.amount))
  : t('links.template.pix.any_amount'))

watch(() => result.value.url, (url) => {
  if (type.value !== 'link')
    emit('update:url', url)
})

watch([() => result.value.url, headline], ([url, name]) => {
  if (type.value !== 'link' && url)
    emit('suggestComment', name ? `${typeLabel.value} · ${name}` : typeLabel.value)
})

const findPlace = useDebounceFn(async (query: string, generation: number) => {
  if (generation !== placeGeneration)
    return
  placePending.value = true
  try {
    const response = await useAPI<{ places: PlaceResult[] }>('/api/link/google-place', { query: { q: query } })
    if (generation !== placeGeneration)
      return
    if (findUrl(query)) {
      const place = response.places[0]
      if (place)
        selectPlace(place)
      else
        placeMissing.value = true
    }
    else {
      places.value = response.places
    }
  }
  catch (error) {
    console.error(error)
    if (generation === placeGeneration)
      placeMissing.value = Boolean(findUrl(query))
  }
  finally {
    if (generation === placeGeneration)
      placePending.value = false
  }
}, 500)

watch(() => values.google, (value) => {
  const generation = ++placeGeneration
  places.value = []
  placeMissing.value = false
  placePending.value = false
  if (result.value.url) {
    if (value !== selectedPlace?.placeId)
      placeName.value = parseGooglePlace(value)?.name ?? ''
    return
  }
  placeName.value = ''
  if (value.trim().length >= 3)
    void findPlace(value.trim(), generation)
})

function selectPlace(place: PlaceResult) {
  selectedPlace = place
  placeName.value = place.name
  values.google = place.placeId
}

function selectType(value: LinkTemplateType) {
  if (value === type.value)
    return
  type.value = value
  // Never leave the previous destination behind a different kind of link.
  emit('update:url', value === 'link' ? '' : result.value.url)
  if (value === 'link')
    emit('suggestComment', '')
}

async function copyPix() {
  if (!pix.value)
    return
  await copy(createPixPayload(pix.value))
  toast(t('links.template.pix.copied'))
}
</script>

<template>
  <fieldset class="min-w-0">
    <legend class="mb-2 text-sm font-medium">
      {{ $t('links.template.title') }}
    </legend>
    <div class="grid grid-cols-4 gap-2">
      <Button
        v-for="item in LINK_TEMPLATE_TYPES"
        :key="item"
        type="button"
        :variant="type === item ? 'default' : 'outline'"
        :aria-pressed="type === item"
        class="h-auto min-w-0 flex-col gap-1.5 rounded-xl px-1 py-3 text-xs"
        @click="selectType(item)"
      >
        <component
          :is="LINK_TEMPLATE_ICONS[item]" aria-hidden="true" class="size-5"
        />
        <span class="w-full truncate text-center">{{ $t(`links.template.type.${item}`) }}</span>
      </Button>
    </div>
  </fieldset>

  <template v-if="type === 'google'">
    <Field :data-invalid="invalid || placeMissing || undefined">
      <FieldLabel :for="`${idPrefix}-template`">
        {{ $t('links.template.google.label') }}
      </FieldLabel>
      <Input
        :id="`${idPrefix}-template`"
        v-model="values.google"
        :placeholder="$t('links.template.google.placeholder')"
        :aria-invalid="invalid || placeMissing || undefined"
        autocomplete="off"
      />
      <FieldDescription v-if="placePending" class="flex items-center gap-2" role="status">
        <Loader2
          aria-hidden="true" class="
            size-4
            motion-safe:animate-spin
          "
        />
        {{ $t('links.template.google.searching') }}
      </FieldDescription>
      <FieldError v-else-if="placeMissing" :errors="[$t('links.template.google.missing')]" />
      <FieldError v-else-if="invalid" :errors="[$t('links.template.error.google')]" />
      <FieldDescription v-else-if="!result.url">
        {{ $t('links.template.google.hint') }}
      </FieldDescription>
    </Field>
    <ul v-if="places.length" class="grid gap-2">
      <li v-for="place in places" :key="place.placeId">
        <Button
          type="button"
          variant="outline"
          class="
            h-auto w-full justify-start gap-3 py-2 text-left whitespace-normal
          "
          @click="selectPlace(place)"
        >
          <MapPin aria-hidden="true" />
          <span class="grid min-w-0">
            <span class="truncate">{{ place.name }}</span>
            <span class="text-xs font-normal text-muted-foreground">{{ place.address }}</span>
          </span>
        </Button>
      </li>
    </ul>
  </template>

  <template v-else-if="type === 'whatsapp'">
    <Field :data-invalid="invalid || undefined">
      <FieldLabel :for="`${idPrefix}-template`">
        {{ $t('links.template.whatsapp.phone') }}
      </FieldLabel>
      <Input
        :id="`${idPrefix}-template`"
        v-model="values.phone"
        type="tel"
        placeholder="(11) 98765-4321"
        :aria-invalid="invalid || undefined"
        autocomplete="off"
      />
      <FieldError v-if="invalid" :errors="[$t('links.template.error.phone')]" />
    </Field>
    <Field>
      <FieldLabel :for="`${idPrefix}-message`">
        {{ $t('links.template.whatsapp.message') }}
      </FieldLabel>
      <Textarea
        :id="`${idPrefix}-message`"
        v-model="values.message"
        rows="2"
        :placeholder="$t('links.template.whatsapp.message_placeholder')"
      />
    </Field>
  </template>

  <template v-else-if="type === 'pix'">
    <div
      class="
        grid gap-4
        sm:grid-cols-[10rem_minmax(0,1fr)]
      "
    >
      <Field>
        <FieldLabel :for="`${idPrefix}-pix-type`">
          {{ $t('links.template.pix.type') }}
        </FieldLabel>
        <NativeSelect
          :id="`${idPrefix}-pix-type`" v-model="values.pixType" class="w-full"
        >
          <NativeSelectOption v-for="item in PIX_KEY_TYPES" :key="item" :value="item">
            {{ $t(`links.template.pix.key_type.${item}`) }}
          </NativeSelectOption>
        </NativeSelect>
      </Field>
      <Field :data-invalid="(invalid && result.error === 'pix_key') || undefined">
        <FieldLabel :for="`${idPrefix}-template`">
          {{ $t('links.template.pix.key') }}
        </FieldLabel>
        <Input
          :id="`${idPrefix}-template`"
          v-model="values.pixKey"
          :aria-invalid="(invalid && result.error === 'pix_key') || undefined"
          autocomplete="off"
          autocapitalize="none"
          spellcheck="false"
        />
      </Field>
      <Field class="sm:col-span-2">
        <FieldLabel :for="`${idPrefix}-pix-name`">
          {{ $t('links.template.pix.name') }}
        </FieldLabel>
        <Input :id="`${idPrefix}-pix-name`" v-model="values.pixName" maxlength="60" autocomplete="off" />
      </Field>
      <Field>
        <FieldLabel :for="`${idPrefix}-pix-amount`">
          {{ $t('links.template.pix.amount') }}
        </FieldLabel>
        <Input
          :id="`${idPrefix}-pix-amount`"
          v-model="values.pixAmount"
          inputmode="decimal"
          :placeholder="$t('links.template.pix.amount_placeholder')"
          autocomplete="off"
        />
      </Field>
      <Field>
        <FieldLabel :for="`${idPrefix}-pix-city`">
          {{ $t('links.template.pix.city') }}
        </FieldLabel>
        <Input :id="`${idPrefix}-pix-city`" v-model="values.pixCity" maxlength="60" placeholder="São Paulo" autocomplete="off" />
      </Field>
      <Field class="sm:col-span-2">
        <FieldLabel :for="`${idPrefix}-pix-description`">
          {{ $t('links.template.pix.description') }}
        </FieldLabel>
        <Input :id="`${idPrefix}-pix-description`" v-model="values.pixDescription" maxlength="60" autocomplete="off" />
      </Field>
    </div>
    <FieldError v-if="invalid && result.error" :errors="[$t(`links.template.error.${result.error}`)]" />
  </template>

  <template v-else-if="type !== 'link'">
    <Field :data-invalid="invalid || undefined">
      <FieldLabel :for="`${idPrefix}-template`">
        {{ $t('links.template.profile.label', { name: typeLabel }) }}
      </FieldLabel>
      <Input
        :id="`${idPrefix}-template`"
        v-model="values.profile"
        :placeholder="$t('links.template.profile.placeholder')"
        :aria-invalid="invalid || undefined"
        autocomplete="off"
        autocapitalize="none"
        spellcheck="false"
      />
      <FieldError v-if="invalid" :errors="[$t('links.template.error.profile')]" />
    </Field>
    <div v-if="type === 'facebook'" class="flex items-center gap-2">
      <Switch :id="`${idPrefix}-reviews`" v-model="values.reviews" />
      <Label :for="`${idPrefix}-reviews`">{{ $t('links.template.profile.reviews') }}</Label>
    </div>
  </template>

  <div v-if="searchText && !places.length && !placePending" class="grid gap-2">
    <Button as-child variant="outline" class="min-w-0 justify-start">
      <a :href="searchHref" target="_blank" rel="noopener noreferrer">
        <Search aria-hidden="true" />
        <span class="truncate">{{ $t('links.template.search', { query: searchText, name: type === 'google' ? 'Google Maps' : typeLabel }) }}</span>
      </a>
    </Button>
    <p class="text-sm text-muted-foreground">
      {{ type === 'google' ? $t('links.template.google.after_search') : $t('links.template.profile.after_search') }}
    </p>
  </div>

  <div
    v-if="type !== 'link' && result.url"
    class="flex items-center gap-3 rounded-xl border bg-muted/50 p-3"
    role="status"
  >
    <component
      :is="LINK_TEMPLATE_ICONS[type]" aria-hidden="true" class="size-8 shrink-0"
    />
    <div class="min-w-0 flex-1">
      <p class="truncate font-medium">
        {{ headline || typeLabel }}
      </p>
      <p class="truncate text-sm text-muted-foreground">
        <template v-if="type === 'pix'">
          {{ pixAmount }}
        </template>
        <template v-else-if="type === 'whatsapp' && values.message.trim()">
          {{ values.message }}
        </template>
        <template v-else>
          {{ result.url.replace(/^https:\/\/(www\.)?/, '') }}
        </template>
      </p>
    </div>
    <Button v-if="type === 'pix'" type="button" variant="outline" size="sm" @click="copyPix">
      <Copy aria-hidden="true" />
      {{ $t('links.template.pix.test') }}
    </Button>
    <Button v-else as-child variant="outline" size="sm">
      <a :href="result.url" target="_blank" rel="noopener noreferrer">
        <ExternalLink aria-hidden="true" />
        {{ $t('links.template.check') }}
      </a>
    </Button>
  </div>
</template>
