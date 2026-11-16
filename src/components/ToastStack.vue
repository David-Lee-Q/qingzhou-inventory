<script setup>
import { store } from '../store'
import AppIcon from './AppIcon.vue'
</script>

<template>
  <Teleport to="body">
    <div class="toast-stack">
      <TransitionGroup name="toast">
        <div v-for="item in store.toasts" :key="item.id" class="toast" :class="`toast-${item.type}`">
          <span class="toast-icon">
            <AppIcon :name="item.type === 'error' ? 'alert' : item.type === 'info' ? 'spark' : 'check'" :size="16" />
          </span>
          <span>{{ item.message }}</span>
        </div>
      </TransitionGroup>
    </div>
  </Teleport>
</template>
