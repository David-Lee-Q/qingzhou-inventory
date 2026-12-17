<script setup>
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { api } from '../lib/api'
import { money } from '../lib/format'
import { toast } from '../store'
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
const constraints = ref(null)
const conflict = ref(null)
const adjusted = ref(false)
const relaxed = ref(false)

const sourceLabel = computed(() =>
  source.value === 'ai' ? 'AI 智能匹配结果' : '商品库智能匹配结果'
)

function checkChips(plan) {
  const chips = []
  if (constraints.value?.tiers) {
    chips.push({ label: `${constraints.value.tiers} 档`, ok: plan.tiers.length === constraints.value.tiers })
  }
  if (constraints.value?.quantity) {
    chips.push({ label: `${constraints.value.quantity} 份`, ok: plan.quantity === constraints.value.quantity })
  }
  chips.push({
    label: '预算 80%~120%',
    ok: plan.total >= plan.budget * 0.8 && plan.total <= plan.budget * 1.2
  })
  return chips
}

const conflictText = computed(() => {
  const c = conflict.value
  if (!c) return ''
  if (Array.isArray(c.reasons) && c.reasons.length) return c.reasons.join('；')
  return '当前商品库无法同时满足份数、档位与预算区间'
})

function close() {
  const island = islandOf(document.querySelector('.ai-island-mask'))
  if (!island) {
    emit('update:modelValue', false)
    return
  }
  let emitted = false
  const finish = () => {
    if (emitted) return
    emitted = true
    emit('update:modelValue', false)
  }
  morphing.value = true
  ready.value = false
  const anim = collapseAnim(island)
  anim.finished.then(finish).catch(finish)
  window.setTimeout(finish, 380)
}

function onKey(event) {
  if (event.key === 'Escape') close()
}

function islandOf(mask) {
  return mask?.querySelector('.ai-island') || null
}

function btnRect() {
  const el = document.querySelector('.ai-pick-btn')
  return el ? el.getBoundingClientRect() : null
}

function islandRect() {
  const btn = btnRect()
  const island = islandOf(document.querySelector('.ai-island-mask'))
  if (!btn || !island) return null
  const ir = island.getBoundingClientRect()
  return {
    dx: btn.left + btn.width / 2 - (ir.left + ir.width / 2),
    dy: btn.top + btn.height / 2 - (ir.top + ir.height / 2),
    sx: Math.max(btn.width / ir.width, 0.06),
    sy: Math.max(btn.height / ir.height, 0.06)
  }
}

function expandAnim(island) {
  const map = islandRect()
  const start = map
    ? `translate(${map.dx}px, ${map.dy}px) scale(${map.sx}, ${map.sy})`
    : 'scale(0.3)'
  return island.animate(
    [
      { transform: start, opacity: 0.35 },
      { transform: 'translate(0, 0) scale(1, 1)', opacity: 1 }
    ],
    { duration: 460, easing: 'cubic-bezier(0.22, 1.28, 0.36, 1)', fill: 'both' }
  )
}

function collapseAnim(island) {
  const map = islandRect()
  const frames = map
    ? [
        { transform: 'translate(0, 0) scale(1, 1)', opacity: 1 },
        {
          transform: `translate(${map.dx}px, ${map.dy}px) scale(${map.sx}, ${map.sy})`,
          opacity: 0
        }
      ]
    : [
        { transform: 'scale(1)', opacity: 1 },
        { transform: 'scale(0.92)', opacity: 0 }
      ]
  return island.animate(frames, {
    duration: 280,
    easing: 'cubic-bezier(0.4, 0, 0.7, 0.2)',
    fill: 'forwards'
  })
}

const morphing = ref(false)
const ready = ref(false)
const savedKeys = ref([])
const savingKey = ref('')

function planKey(plan) {
  return `${plan.title}|${plan.total}`
}

function isSaved(plan) {
  return savedKeys.value.includes(planKey(plan))
}

async function savePlan(plan) {
  const key = planKey(plan)
  if (isSaved(plan) || savingKey.value) return
  savingKey.value = key
  try {
    await api.post('/gift-plans', {
      title: plan.title,
      reason: plan.reason,
      need: need.value.trim(),
      budget: plan.budget,
      source: source.value === 'ai' ? 'ai' : 'manual',
      tiers: plan.tiers
    })
    savedKeys.value = [...savedKeys.value, key]
    toast('方案已收藏到选品中心')
  } catch (err) {
    toast(err.message || '收藏失败', 'error')
  } finally {
    savingKey.value = ''
  }
}

function enter(el, done) {
  const island = islandOf(el)
  if (!island) return done()
  const anim = expandAnim(island)
  const finish = () => {
    morphing.value = false
    ready.value = true
    done()
  }
  anim.finished.then(finish).catch(finish)
  window.setTimeout(finish, 650)
}

function leave(el, done) {
  window.setTimeout(done, 300)
}

function afterLeave(el) {
  const island = islandOf(el)
  if (island) island.style.cssText = ''
}

watch(
  () => props.modelValue,
  (open) => {
    document.body.classList.toggle('modal-open', open)
    if (open) {
      morphing.value = true
      ready.value = false
      window.addEventListener('keydown', onKey)
      need.value = ''
      budget.value = ''
      error.value = ''
      plans.value = []
      source.value = ''
      constraints.value = null
      conflict.value = null
      savedKeys.value = []
      adjusted.value = false
      relaxed.value = false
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

async function runMatch() {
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
  conflict.value = null
  try {
    const data = await api.post('/ai/gift-plan', { need: text, budget: amount, relaxed: relaxed.value })
    plans.value = data.plans || []
    source.value = data.source || 'local'
    constraints.value = data.constraints || null
    adjusted.value = Boolean(data.adjusted)
    conflict.value = data.conflict || null
    if (!plans.value.length && !conflict.value) error.value = '暂未匹配到合适方案，换个描述试试'
  } catch (err) {
    error.value = err.message || '智能匹配失败，请稍后重试'
  } finally {
    matching.value = false
  }
}

function matchPlans() {
  relaxed.value = false
  return runMatch()
}

function acceptAdjust() {
  relaxed.value = true
  return runMatch()
}

function dismissConflict() {
  conflict.value = null
}
</script>

<template>
  <Teleport to="body">
    <Transition
      name="ai-island"
      @enter="enter"
      @leave="leave"
      @after-leave="afterLeave"
    >
      <div v-if="modelValue" class="ai-island-mask" @click.self="close">
        <div
          class="ai-island"
          :class="{ 'ai-anim': morphing, 'ai-ready': ready }"
          role="dialog"
          aria-modal="true"
          aria-label="AI 选品"
        >
          <div class="ai-island-glow" aria-hidden="true"></div>
          <header class="ai-island-head">
            <div class="ai-island-brand">
              <span class="ai-island-orb"><AppIcon name="spark" :size="15" /></span>
              <div>
                <strong>AI 选品</strong>
                <span>按活动需求与预算设计奖项礼品方案</span>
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
            <p class="ai-budget-hint">方案总金额将控制在预算的 80%~120% 之间</p>

            <p v-if="error" class="ai-error">{{ error }}</p>

            <div v-if="conflict" class="ai-conflict">
              <div class="ai-conflict-head">
                <AppIcon name="alert" :size="15" />
                <strong>无法在指定约束下匹配</strong>
              </div>
              <p class="ai-conflict-text">{{ conflictText }}</p>
              <p class="ai-conflict-meta">
                要求：{{ conflict.requested.tiers ? `${conflict.requested.tiers} 档 · ` : ''
                }}{{ conflict.requested.quantity ? `${conflict.requested.quantity} 份 · ` : ''
                }}金额 {{ money(conflict.requested.budgetMin) }}~{{ money(conflict.requested.budgetMax) }} 元；
                按当前库存份数可凑上限 {{ money(conflict.actual.maxSpend) }} 元
              </p>
              <div class="ai-conflict-actions">
                <button type="button" class="ai-conflict-btn primary" :disabled="matching" @click="acceptAdjust">
                  自动调整并匹配
                </button>
                <button type="button" class="ai-conflict-btn" @click="dismissConflict">保持约束</button>
              </div>
            </div>

            <div v-if="matching" class="ai-loading">
              <span class="dot"></span><span class="dot"></span><span class="dot"></span>
              正在分析商品与预算…
            </div>

            <div v-if="plans.length" class="ai-plans">
              <p class="ai-plans-meta">{{ sourceLabel }}</p>
              <p v-if="adjusted" class="ai-adjust-note">
                <AppIcon name="alert" :size="12" />
                已按商品库实际情况自动调整档位/份数，请核对后再用于发放
              </p>
              <article v-for="(plan, idx) in plans" :key="idx" class="ai-plan">
                <header class="ai-plan-head">
                  <strong>{{ plan.title }}</strong>
                  <span class="ai-plan-total">{{ money(plan.total) }}</span>
                  <button
                    type="button"
                    class="ai-plan-save"
                    :class="{ saved: isSaved(plan) }"
                    :disabled="isSaved(plan) || savingKey === planKey(plan)"
                    @click="savePlan(plan)"
                  >
                    <AppIcon :name="isSaved(plan) ? 'check' : 'star'" :size="12" />
                    {{ isSaved(plan) ? '已收藏' : '收藏' }}
                  </button>
                </header>
                <p class="ai-plan-sub">
                  预算 {{ money(plan.budget) }} · 共 {{ plan.quantity }} 件
                </p>
                <div class="ai-check-row">
                  <span
                    v-for="chip in checkChips(plan)"
                    :key="chip.label"
                    class="ai-chip"
                    :class="chip.ok ? 'ok' : 'bad'"
                  >
                    <AppIcon :name="chip.ok ? 'check' : 'close'" :size="10" />
                    {{ chip.label }}
                  </span>
                </div>

                <div class="ai-tiers">
                  <section v-for="tier in plan.tiers" :key="tier.award" class="ai-tier">
                    <div class="ai-tier-head">
                      <span class="ai-tier-award">
                        <AppIcon name="star" :size="11" />
                        {{ tier.award }}
                      </span>
                      <span class="ai-tier-amount">{{ money(tier.amount) }} · {{ tier.quantity }} 件</span>
                    </div>
                    <div class="ai-tier-items">
                      <div v-for="item in tier.items" :key="item.product_id" class="ai-tier-item">
                        <span class="ai-tier-thumb">
                          <img v-if="item.image" :src="item.image" :alt="item.name" loading="lazy" />
                          <span v-else class="ai-tier-thumb-empty"><AppIcon name="image" :size="15" /></span>
                        </span>
                        <span class="ai-tier-info">
                          <span class="ai-tier-name">{{ item.name }}</span>
                          <span class="ai-tier-meta">
                            ×{{ item.qty }} · {{ money(item.unit_price) }}/{{ item.unit }} · 小计 {{ money(item.subtotal) }}
                          </span>
                        </span>
                      </div>
                    </div>
                  </section>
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
