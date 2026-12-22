<script setup lang="ts">
withDefaults(defineProps<{
  data: string
  image?: string
  target?: string
}>(), {
  image: '',
  target: '',
})

const emit = defineEmits<{
  closeAutoFocus: [event: Event]
}>()

const open = defineModel<boolean>('open', { default: false })
</script>

<template>
  <ResponsiveModal
    v-model:open="open"
    :title="$t('links.download_qr_code')"
    content-class="md:max-w-3xl"
    @close-auto-focus="emit('closeAutoFocus', $event)"
  >
    <DashboardLinksQRCode :data="data" :image="image" :target="target" />
  </ResponsiveModal>
</template>
