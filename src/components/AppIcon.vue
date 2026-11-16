<script setup>
import { computed } from 'vue'

const props = defineProps({
  name: { type: String, required: true },
  size: { type: [Number, String], default: 20 },
  strokeWidth: { type: [Number, String], default: 1.8 }
})

const icons = {
  dashboard:
    '<rect x="3" y="3" width="7.5" height="9" rx="2"/><rect x="13.5" y="3" width="7.5" height="5.5" rx="2"/><rect x="13.5" y="12" width="7.5" height="9" rx="2"/><rect x="3" y="15.5" width="7.5" height="5.5" rx="2"/>',
  box:
    '<path d="M21 8.4v7.2a2 2 0 0 1-1 1.73l-7 4a2 2 0 0 1-2 0l-7-4A2 2 0 0 1 3 15.6V8.4a2 2 0 0 1 1-1.73l7-4a2 2 0 0 1 2 0l7 4A2 2 0 0 1 21 8.4Z"/><path d="m3.3 7.2 8.7 5 8.7-5"/><path d="M12 22.1V12.2"/>',
  cart:
    '<path d="M3 4h2.2l2.2 11.2a2 2 0 0 0 2 1.6h8.4a2 2 0 0 0 2-1.6L21 7.5H6.3"/><circle cx="9.5" cy="20" r="1.2"/><circle cx="17.5" cy="20" r="1.2"/>',
  receipt:
    '<path d="M5.5 3.5h13V21l-2.4-1.6L14 21l-2-1.4L10 21l-2.1-1.6L5.5 21V3.5Z"/><path d="M9 8.2h6M9 12h6M9 15.6h3.6"/>',
  chart:
    '<path d="M3 3v18h18"/><path d="M7.5 15.2v3.3M12 10v8.5M16.5 6.2v12.3"/>',
  settings:
    '<circle cx="12" cy="12" r="3"/><path d="M19.3 14.9a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.7 1.7 0 0 0-1.87-.34 1.7 1.7 0 0 0-1 1.55V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.54 1.7 1.7 0 0 0-1.88.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.7 1.7 0 0 0 .34-1.87 1.7 1.7 0 0 0-1.55-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.54-1.1 1.7 1.7 0 0 0-.34-1.88l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.7 1.7 0 0 0 1.87.34H9a1.7 1.7 0 0 0 1-1.55V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.54 1.7 1.7 0 0 0 1.88-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.7 1.7 0 0 0-.34 1.87V9a1.7 1.7 0 0 0 1.55 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.6 1Z"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20.2 20.2-3.4-3.4"/>',
  mic: '<rect x="9" y="2.8" width="6" height="11.2" rx="3"/><path d="M5.2 11.2a6.8 6.8 0 0 0 13.6 0"/><path d="M12 18v3.2M8.6 21.2h6.8"/>',
  camera:
    '<path d="M3.8 8.2h2.6l1.3-2h8.6l1.3 2h2.6a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H3.8a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1Z"/><circle cx="12" cy="13.4" r="3.2"/>',
  image:
    '<rect x="3" y="4.2" width="18" height="15.6" rx="2.4"/><circle cx="8.4" cy="9.4" r="1.6"/><path d="m21 15.6-4.6-4.6L6 21.5"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  'chevron-down': '<path d="m6 9.2 6 6 6-6"/>',
  'chevron-left': '<path d="m15 6-6 6 6 6"/>',
  'chevron-right': '<path d="m9 6 6 6-6 6"/>',
  'arrow-in': '<path d="M17 7 7 17"/><path d="M7 9.2V17h7.8"/>',
  'arrow-out': '<path d="M7 17 17 7"/><path d="M9.2 7H17v7.8"/>',
  edit: '<path d="M12 20.2h9"/><path d="M16.6 3.6a2.1 2.1 0 0 1 3 3L7.3 19l-4.1 1 1-4.1Z"/>',
  trash:
    '<path d="M4 7h16M9.5 11v6M14.5 11v6"/><path d="m6 7 .9 13.2h10.2L18 7"/><path d="M9 7V4.2h6V7"/>',
  download: '<path d="M12 3v12.4"/><path d="m7 10.4 5 5 5-5"/><path d="M4 21h16"/>',
  users:
    '<circle cx="9" cy="8" r="3.2"/><path d="M3.5 20a5.5 5.5 0 0 1 11 0"/><path d="M16 5.2a3.2 3.2 0 0 1 0 5.6"/><path d="M17.6 14.6A5.5 5.5 0 0 1 21 20"/>',
  lock: '<rect x="4.2" y="10" width="15.6" height="11" rx="2.2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/><circle cx="12" cy="15.4" r="1.1" fill="currentColor" stroke="none"/>',
  logout:
    '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5"/><path d="M21 12H9"/>',
  check: '<path d="m5 12.4 4.6 4.6L19.4 7"/>',
  alert:
    '<path d="M12 3.2 2.7 20h18.6L12 3.2Z"/><path d="M12 9.4v4.8"/><circle cx="12" cy="17.4" r="0.9" fill="currentColor" stroke="none"/>',
  refresh:
    '<path d="M3.2 12a8.8 8.8 0 0 1 15.2-6.1L21 8.5"/><path d="M21 3.5v5h-5"/><path d="M20.8 12a8.8 8.8 0 0 1-15.2 6.1L3 15.5"/><path d="M3 20.5v-5h5"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  more: '<circle cx="5.5" cy="12" r="1.4" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none"/><circle cx="18.5" cy="12" r="1.4" fill="currentColor" stroke="none"/>',
  barcode: '<path d="M4.5 5v14M8.5 5v14M11.5 5v9M14.5 5v14M17.5 5v9M20 5v14"/>',
  clock: '<circle cx="12" cy="12" r="8.8"/><path d="M12 7.2v5l3.1 2"/>',
  tag:
    '<path d="M20 12.6 12.6 20a2 2 0 0 1-2.8 0L4 14.2V4h10.2l5.8 5.8a2 2 0 0 1 0 2.8Z"/><circle cx="8.4" cy="8.4" r="1.3"/>',
  wallet:
    '<path d="M3.2 7.4a2.2 2.2 0 0 1 2.2-2.2h12.9a2.2 2.2 0 0 1 2.2 2.2v9.8a2.2 2.2 0 0 1-2.2 2.2H5.4a2.2 2.2 0 0 1-2.2-2.2V7.4Z"/><path d="M3.2 9.4h17.3"/><path d="M16.2 13.4h2"/>',
  star: '<path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.3 6.4 20.2l1.1-6.2L3 9.6l6.2-.9L12 3Z"/>',
  spark:
    '<path d="M12 3.2v4.1M12 16.7v4.1M3.2 12h4.1M16.7 12h4.1M5.9 5.9l2.9 2.9M15.2 15.2l2.9 2.9M18.1 5.9l-2.9 2.9M8.8 15.2l-2.9 2.9"/>',
  sync:
    '<path d="M4 12a8 8 0 0 1 13.7-5.6L20 8.5"/><path d="M20 3.5v5h-5"/><path d="M20 12a8 8 0 0 1-13.7 5.6L4 15.5"/><path d="M4 20.5v-5h5"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4.2 20.5a7.8 7.8 0 0 1 15.6 0"/>',
  eye: '<path d="M2.2 12S5.6 6.2 12 6.2 21.8 12 21.8 12 18.4 17.8 12 17.8 2.2 12 2.2 12Z"/><circle cx="12" cy="12" r="2.8"/>',
  'eye-off': '<path d="M3 3l18 18"/><path d="M10.6 6.5A9.8 9.8 0 0 1 12 6.4c6.4 0 9.8 5.6 9.8 5.6a17 17 0 0 1-3.2 3.8M6.2 7.8A16.6 16.6 0 0 0 2.2 12S5.6 17.6 12 17.6c1.4 0 2.6-.2 3.7-.7"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/>',
  filter: '<path d="M3.2 5.2h17.6l-6.9 8v5.6l-3.8 2v-7.6l-6.9-8Z"/>',
  calendar:
    '<rect x="3.2" y="5" width="17.6" height="15.8" rx="2.4"/><path d="M8 3v4M16 3v4M3.2 10.2h17.6"/>',
  'trend-up': '<path d="M3 17 9.5 10.5l4 4L21 7"/><path d="M15.6 7H21v5.4"/>',
  'trend-down': '<path d="m3 7 6.5 6.5 4-4L21 17"/><path d="M15.6 17H21v-5.4"/>',
  boxOpen:
    '<path d="M21 8.4v7.2a2 2 0 0 1-1 1.73l-7 4a2 2 0 0 1-2 0l-7-4A2 2 0 0 1 3 15.6V8.4a2 2 0 0 1 1-1.73l7-4a2 2 0 0 1 2 0l7 4A2 2 0 0 1 21 8.4Z"/><path d="M12 12.2 3.4 7.1M12 12.2l8.6-5.1M12 22.1v-9.9"/>',
  file: '<path d="M14 3.2H6.6a2 2 0 0 0-2 2v13.6a2 2 0 0 0 2 2h10.8a2 2 0 0 0 2-2V8.6L14 3.2Z"/><path d="M14 3.2v5.4h5.4"/><path d="M8.4 13h7.2M8.4 16.6h5"/>',
  bell: '<path d="M18 8.4a6 6 0 1 0-12 0c0 6.6-2.6 6.6-2.6 8.4h17.2c0-1.8-2.6-1.8-2.6-8.4Z"/><path d="M10 20.6h4"/>',
  phone: '<path d="M6.2 3.2h3l1.5 3.8-2 1.4a12 12 0 0 0 5 5l1.4-2 3.8 1.5v3a2 2 0 0 1-2.2 2A16.5 16.5 0 0 1 4.2 5.4a2 2 0 0 1 2-2.2Z"/>',
  scan: '<path d="M4 8V5.5A1.5 1.5 0 0 1 5.5 4H8M16 4h2.5A1.5 1.5 0 0 1 20 5.5V8M20 16v2.5a1.5 1.5 0 0 1-1.5 1.5H16M8 20H5.5A1.5 1.5 0 0 1 4 18.5V16"/><path d="M4.5 12h15"/>',
  layers:
    '<path d="m12 3.2 8.6 4.4L12 12 3.4 7.6 12 3.2Z"/><path d="m3.4 12.2 8.6 4.4 8.6-4.4"/><path d="m3.4 16.6 8.6 4.4 8.6-4.4"/>'
}

const inner = computed(() => icons[props.name] || icons.box)
</script>

<template>
  <svg
    class="app-icon"
    :width="size"
    :height="size"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    :stroke-width="strokeWidth"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
    v-html="inner"
  />
</template>

<style scoped>
.app-icon {
  display: inline-block;
  flex: none;
  vertical-align: middle;
}
</style>
