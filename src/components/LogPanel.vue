<script setup>
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { useGameStore } from '../stores/gameStore'

const gameStore = useGameStore()

// 全局信息条目：资源 + 角色状态
const items = [
  { key: 'food', name: '食物', icon: '🍖' },
  { key: 'water', name: '水', icon: '💧' },
  { key: 'wood', name: '木材', icon: '🌲' },
  { key: 'stone', name: '石头', icon: '🗿' },
  { key: 'metal', name: '金属', icon: '⚙️' },
  { key: 'herb', name: '草药', icon: '🌿' },
  { key: 'medicine', name: '药品', icon: '💊' },
  { key: 'tools', name: '工具', icon: '🔨' },
  { key: 'parts', name: '零件', icon: '🛠️' },
  { key: 'fuel', name: '燃料', icon: '⛽' },
  { key: 'health', name: '健康', icon: '❤️' },
  { key: 'energy', name: '体力', icon: '⚡' },
  { key: 'exp', name: '经验', icon: '✨' },
]

const resKeys = ['food', 'water', 'wood', 'stone', 'metal', 'herb', 'medicine', 'tools', 'parts', 'fuel']

// 采样数据：最近 90 秒内每个点的各项数值
const samples = ref([])
let timer = null

const snapshot = () => {
  const resources = {}
  for (const k of resKeys) resources[k] = Number(gameStore.resources?.[k] || 0)
  samples.value.push({
    t: Date.now(),
    resources,
    health: Number(gameStore.player?.health || 0),
    energy: Number(gameStore.player?.energy || 0),
    exp: Number(gameStore.player?.exp || 0),
  })
  const cutoff = Date.now() - 90000
  samples.value = samples.value.filter((s) => s.t >= cutoff)
}

onMounted(() => {
  snapshot()
  timer = setInterval(snapshot, 3000)
})
onUnmounted(() => {
  if (timer) clearInterval(timer)
})

// 每分钟净变化速度（基于最近一次采样与最早一次采样）
const rates = computed(() => {
  const list = samples.value
  if (list.length < 2) return {}
  const first = list[0]
  const last = list[list.length - 1]
  const minutes = (last.t - first.t) / 60000
  if (minutes <= 0) return {}
  const result = {}
  for (const k of resKeys) result[k] = (last.resources[k] - first.resources[k]) / minutes
  result.health = (last.health - first.health) / minutes
  result.energy = (last.energy - first.energy) / minutes
  result.exp = (last.exp - first.exp) / minutes
  return result
})

const hasRate = computed(() => Object.keys(rates.value).length > 0)

// 速率文本：+1.2 / -0.6 / 0
const rateText = (key) => {
  const v = rates.value[key]
  if (v === undefined) return '—'
  if (Math.abs(v) < 0.05) return '0'
  return (v > 0 ? '+' : '') + v.toFixed(1)
}
const rateClass = (key) => {
  const v = rates.value[key]
  if (v === undefined || Math.abs(v) < 0.05) return 'flat'
  return v > 0 ? 'up' : 'down'
}

const logs = computed(() => gameStore.eventLog || [])
</script>

<template>
  <div class="log-panel">
    <!-- 速率卡片：各项全局信息的消耗 / 增加速度 -->
    <div class="rate-card">
      <div class="rate-head">
        <span>📊 全局变化速率</span>
        <span class="rate-hint">每分钟 · 近 90 秒采样</span>
      </div>
      <div class="rate-grid">
        <div class="rate-item" v-for="it in items" :key="it.key">
          <span class="ri">{{ it.icon }}</span>
          <span class="rn">{{ it.name }}</span>
          <span class="rv" :class="rateClass(it.key)">{{ hasRate ? rateText(it.key) : '—' }}</span>
        </div>
      </div>
    </div>

    <!-- 完整日志 -->
    <div class="full-log">
      <div class="log-head">📜 完整日志（{{ logs.length }} 条）</div>
      <div class="log-list">
        <div v-if="logs.length === 0" class="log-empty">暂无日志</div>
        <div v-for="(entry, index) in logs" :key="index" class="log-item">
          <span class="log-time">{{ entry.timestamp }}</span>
          <span class="log-text">{{ entry.message }}</span>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.log-panel {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 10px;
}

/* 速率卡片 */
.rate-card {
  background: var(--el-bg-color-overlay);
  border-radius: 10px;
  padding: 10px;
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.06);
}
.rate-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  font-size: 13px;
  font-weight: 600;
  color: var(--el-text-color-primary);
  margin-bottom: 8px;
}
.rate-hint {
  font-size: 10px;
  font-weight: 400;
  color: var(--el-text-color-secondary);
}
.rate-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 4px 8px;
}
.rate-item {
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: 11px;
  color: var(--el-text-color-regular);
  background: var(--el-fill-color-light);
  border-radius: 6px;
  padding: 4px 7px;
  min-width: 0;
}
.rate-item .ri { font-size: 13px; line-height: 1; flex: none; }
.rate-item .rn { flex: none; }
.rate-item .rv {
  margin-left: auto;
  font-size: 11px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}
.rv.up { color: var(--el-color-success); }
.rv.down { color: var(--el-color-danger); }
.rv.flat { color: var(--el-text-color-secondary); }

/* 完整日志 */
.full-log {
  background: var(--el-bg-color-overlay);
  border-radius: 10px;
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.06);
  overflow: hidden;
}
.log-head {
  padding: 10px 12px;
  font-size: 13px;
  font-weight: 600;
  color: var(--el-text-color-primary);
  border-bottom: 1px solid var(--el-border-color-lighter);
}
.log-list {
  max-height: 52vh;
  overflow-y: auto;
  padding: 4px 12px 8px;
}
.log-empty {
  padding: 16px 0;
  text-align: center;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
.log-item {
  display: flex;
  align-items: baseline;
  gap: 6px;
  padding: 6px 0;
  border-bottom: 1px solid var(--el-border-color-lighter);
  font-size: 12px;
  line-height: 1.5;
}
.log-item:last-child { border-bottom: none; }
.log-time {
  flex: none;
  color: var(--el-text-color-secondary);
  font-size: 11px;
  font-variant-numeric: tabular-nums;
}
.log-text {
  flex: 1;
  min-width: 0;
  color: var(--el-text-color-primary);
  word-break: break-word;
}
</style>
