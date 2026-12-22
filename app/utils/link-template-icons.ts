import type { Component } from 'vue'
import type { LinkTemplateType } from '#shared/utils/link-templates'
import { Link } from '@lucide/vue'
import { FacebookIcon, GoogleIcon, InstagramIcon, PixIcon, TikTokIcon, WhatsAppIcon, YouTubeIcon } from 'vue3-simple-icons'

export const LINK_TEMPLATE_ICONS: Record<LinkTemplateType, Component> = {
  link: Link,
  google: GoogleIcon,
  pix: PixIcon,
  whatsapp: WhatsAppIcon,
  instagram: InstagramIcon,
  facebook: FacebookIcon,
  tiktok: TikTokIcon,
  youtube: YouTubeIcon,
}
