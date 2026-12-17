<script setup>
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { api } from '../lib/api'
import { money } from '../lib/format'
import AppIcon from './AppIcon.vue'

const props = defineProps({
  modelValue: { type: Boolean, default: false }
})
const emit = defineEmits(['update:modelValue'])

const need = ref('')
const budget = ref('')
const matching = ref(false)
const error = ref('')
const plans = ref([])
const source = ref('')

const sourceLabel = computed(() =>
  source.value === 'ai' ? 'AI 智能匹配结果' : '商品库智能匹配结果'
)

function close() {
  emit('update:modelValue', false)
}

function onKey(event) {
  if (event.key === 'Escape') close()
}

watch(
  () => props.modelValue,
  (open) => {
    document.body.classList.toggle('modal-open', open)
    if (open) {
      window.addEventListener('keydown', onKey)
      need.value = ''
      budget.value = ''
      error.value = ''
      plans.value = []
      source.value = ''
      matching.value = false
    } else {
      window.removeEventListener('keydown', onKey)
    }
  }
)

onBeforeUnmount(() => {
  document.body.classList.remove('modal-open')
  window.removeEventListener('keydown', onKey)
})

async function matchPlans() {
  if (matching.value) return
  const text = need.value.trim()
  const amount = Number(budget.value)
  if (!text) {
    error.value = '请先描述活动需求'
    return
  }
  if (!Number.isFinite(amount) || amount <= 0) {
    error.value = '请输入有效的总预算'
    return
  }
  error.value = ''
  matching.value = true
  plans.value = []
  try {
    const data = await api.post('/ai/gift-plan', { need: text, budget: amount })
    plans.value = data.plans || []
    source.value = data.source || 'local'
    if (!plans.value.length) error.value = '暂未匹配到合适方案，换个描述试试'
  } catch (err) {
    error.value = err.message || '智能匹配失败，请稍后重试'
  } finally {
    matching.value = false
  }
}

</script>

<template>
  <Teleport to="body">
    <Transition name="ai-island">
      <div v-if="modelValue" class="ai-island-mask" @click.self="close">
        <div class="ai-island" role="dialog" aria-modal="true" aria-label="AI 选品">
          <div class="ai-island-glow" aria-hidden="true"></div>
          <header class="ai-island-head">
            <div class="ai-island-brand">
              <span class="ai-island-orb"><AppIcon name="spark" :size="15" /></span>
              <div>
                <strong>AI 选品</strong>
                <span>说说活动需求和预算，帮你搭配礼品方案</span>
              </div>
            </div>
            <button type="button" class="ai-island-close" aria-label="关闭" @click="close">
              <AppIcon name="close" :size="16" />
            </button>
          </header>

          <div class="ai-island-body">
            <label class="ai-field">
              <span>活动需求</span>
              <textarea
                v-model="need"
                rows="2"
                maxlength="200"
                placeholder="例如：员工中秋福利，人手一份，偏实用和零食"
              ></textarea>
            </label>

            <div class="ai-budget-row">
              <label class="ai-field ai-budget">
                <span>总预算（元）</span>
                <input v-model="budget" type="number" min="1" placeholder="例如 500" />
              </label>
              <button type="button" class="ai-match-btn" :disabled="matching" @click="matchPlans">
                <AppIcon v-if="!matching" name="spark" :size="15" />
                {{ matching ? '匹配中…' : '智能匹配' }}
              </button>
            </div>

            <p v-if="error" class="ai-error">{{ error }}</p>

            <div v-if="matching" class="ai-loading">
              <span class="dot"></span><span class="dot"></span><span class="dot"></span>
              正在分析商品与预算…
            </div>

            <div v-if="plans.length" class="ai-plans">
              <p class="ai-plans-meta">{{ sourceLabel }}</p>
              <article v-for="(plan, idx) in plans" :key="idx" class="ai-plan">
                <header class="ai-plan-head">
                  <strong>{{ plan.title }}</strong>
                  <span class="ai-plan-total">{{ money(plan.total) }}</span>
                </header>
                <div class="ai-plan-items">
                  <span v-for="item in plan.items" :key="item.product_id" class="ai-plan-item">
                    {{ item.name }} ×{{ item.qty }}
                  </span>
                </div>
                <p class="ai-plan-reason">{{ plan.reason }}</p>
              </article>
            </div>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>
