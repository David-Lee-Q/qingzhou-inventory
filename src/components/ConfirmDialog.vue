<script setup>
import BaseModal from './BaseModal.vue'
import AppIcon from './AppIcon.vue'

defineProps({
  modelValue: { type: Boolean, default: false },
  title: { type: String, default: '确认操作' },
  message: { type: String, default: '' },
  confirmText: { type: String, default: '确认' },
  danger: { type: Boolean, default: false },
  loading: { type: Boolean, default: false }
})
const emit = defineEmits(['update:modelValue', 'confirm'])
</script>

<template>
  <BaseModal
    :model-value="modelValue"
    size="sm"
    :title="title"
    @update:model-value="emit('update:modelValue', $event)"
  >
    <div class="confirm-body">
      <span class="confirm-icon" :class="{ danger }"><AppIcon :name="danger ? 'alert' : 'check'" :size="22" /></span>
      <p>{{ message }}</p>
    </div>
    <template #footer>
      <button type="button" class="btn btn-ghost" @click="emit('update:modelValue', false)">取消</button>
      <button type="button" class="btn" :class="danger ? 'btn-danger' : 'btn-primary'" :disabled="loading" @click="emit('confirm')">
        {{ loading ? '处理中…' : confirmText }}
      </button>
    </template>
  </BaseModal>
</template>
