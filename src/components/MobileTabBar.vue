<script setup>
import { ref, onMounted, onUnmounted, watch } from 'vue'

const props = defineProps({ modelValue: { type: String, default: 'activity' } })
const emit = defineEmits(['update:modelValue', 'tab-change'])

const tabs = [
  { key: 'activity',     icon: '🔨', label: '活动' },
  { key: 'building',     icon: '🏗️', label: '建筑' },
  { key: 'research',     icon: '🔬', label: '研究' },
  { key: 'exploration',  icon: '🗺️', label: '探索' },
  { key: 'trading',      icon: '🛒', label: '交易' },
  { key: 'quests',       icon: '🎯', label: '任务' },
  { key: 'skilltree',    icon: '📖', label: '技能' },
  { key: 'achievements', icon: '🏆', label: '成就' },
  { key: 'settings',     icon: '⚙️', label: '设置' },
  { key: 'log',          icon: '📜', label: '日志' },
]

const barRef = ref(null)
const leftArrow = ref(null)
const rightArrow = ref(null)

function updateArrows() {
  if (!barRef.value) return
  const sl = barRef.value.scrollLeft
  const sr = barRef.value.scrollWidth - barRef.value.clientWidth - sl
  if (leftArrow.value) leftArrow.value.classList.toggle('hidden', sl <= 2)
  if (rightArrow.value) rightArrow.value.classList.toggle('hidden', sr <= 2)
}

onMounted(() => {
  barRef.value?.addEventListener('scroll', updateArrows, { passive: true })
  window.addEventListener('resize', updateArrows)
  updateArrows()
})
onUnmounted(() => {
  barRef.value?.removeEventListener('scroll', updateArrows)
  window.removeEventListener('resize', updateArrows)
})

function go(delta) {
  if (!barRef.value) return
  barRef.value.scrollBy({ left: barRef.value.clientWidth * delta * 0.7, behavior: 'smooth' })
}

function clickTab(key) {
  emit('update:modelValue', key)
  emit('tab-change', key)
}

// Tab 变化时自动滚到可见
watch(() => props.modelValue, (k) => {
  requestAnimationFrame(() => {
    const tab = barRef.value?.querySelector(`[data-key="${k}"]`)
    tab?.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' })
    updateArrows()
  })
})
</script>

<template>
  <div class="mtb">
    <button ref="leftArrow"  class="arr left"  @click="go(-1)" aria-label="向左">
      <span class="tri"></span>
    </button>
    <div ref="barRef" class="bar">
      <button
        v-for="t in tabs"
        :key="t.key"
        :data-key="t.key"
        class="tab"
        :class="{ active: modelValue === t.key }"
        @click="clickTab(t.key)"
      >
        <span class="icon">{{ t.icon }}</span>
        <span class="lbl">{{ t.label }}</span>
      </button>
    </div>
    <button ref="rightArrow" class="arr right" @click="go(+1)" aria-label="向右">
      <span class="tri"></span>
    </button>
  </div>
</template>

<style scoped>
.mtb {
  position: fixed; left: 0; right: 0; bottom: 0; z-index: 60;
  background: var(--el-bg-color-overlay);
  box-shadow: 0 -2px 8px rgba(0,0,0,0.08); height: 62px;
  display: flex; align-items: stretch;
}
.arr {
  flex: 0 0 30px; display: flex; align-items: center; justify-content: center;
  cursor: pointer; user-select: none; border: none; background: transparent;
}
.arr .tri { width: 0; height: 0; border-style: solid; border-width: 11px; }
.arr.left .tri  { border-color: transparent #409eff transparent transparent; }
.arr.right .tri { border-color: transparent transparent transparent #409eff; }
.arr.hidden { opacity: 0; pointer-events: none; }
.bar {
  flex: 1; overflow-x: auto; overflow-y: hidden;
  display: flex; align-items: center; gap: 2px;
  padding: 6px 0; scroll-snap-type: x mandatory;
  scrollbar-width: none; -ms-overflow-style: none;
}
.bar::-webkit-scrollbar { display: none; }
.tab {
  flex: 0 0 auto; scroll-snap-align: start;
  display: flex; flex-direction: column; align-items: center; justify-content: center;
  gap: 1px; padding: 4px 10px; font-size: 10px; color: var(--el-text-color-secondary);
  cursor: pointer; transition: color 0.15s;
  border: none; background: none; height: 50px; border-radius: 6px;
}
.tab .icon { font-size: 20px; line-height: 1; }
.tab.active { color: var(--el-color-primary); background: var(--el-color-primary-light-9); font-weight: 600; }
</style>
