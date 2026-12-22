<script setup lang="ts">
const { title, source } = useAppConfig()
</script>

<template>
  <div class="flex min-h-svh flex-col overflow-x-clip">
    <a
      href="#main-content"
      class="
        fixed top-4 left-4 z-50 -translate-y-24 rounded-md bg-background px-4
        py-2 text-sm font-medium shadow-lg
        focus:translate-y-0
        focus-visible:ring-2 focus-visible:ring-ring
      "
    >
      {{ $t('layouts.links.skip_to_content') }}
    </a>

    <header class="border-b pt-[env(safe-area-inset-top)]">
      <div
        class="
          mx-auto flex max-w-6xl items-center justify-between gap-6 px-6 py-4
        "
      >
        <NuxtLink
          to="/"
          :title="title"
          :aria-label="$t('layouts.links.home_aria_label')"
        >
          <img
            src="/3dtesser-wordmark.svg"
            :alt="title"
            width="265"
            height="80"
            class="h-10 w-auto"
          >
        </NuxtLink>
        <div class="flex items-center gap-3">
          <SwitchLanguage />
          <SwitchTheme />
        </div>
      </div>
    </header>

    <main id="main-content" tabindex="-1" class="flex flex-1 flex-col">
      <slot />
    </main>

    <footer
      class="
        px-6 pt-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))] text-center
        text-xs text-muted-foreground
      "
    >
      <a
        :href="source"
        target="_blank"
        rel="noopener noreferrer"
        class="
          underline-offset-4
          hover:underline
        "
      >{{ $t('layouts.footer.credit') }}</a>
    </footer>
  </div>
</template>
