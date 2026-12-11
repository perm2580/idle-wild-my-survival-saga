<script setup>
import { computed, onMounted, ref } from 'vue'
import { useGameStore } from '../stores/gameStore'

const gameStore = useGameStore()

// 全局信息条目：全部物资 + 角色状态（自动消耗/增加都会体现）
const items = [
  { key: 'food', name: '食物', icon: '🍖' },
  { key: 'water', name: '水', icon: '💧' },
  { key: 'wood', name: '木材', icon: '🌲' },
  { key: 'stone', name: '石头', icon: '🗿' },
  { key: 'metal', name: '金属', icon: '⚙️' },
  { key: 'herb', name: '草药', icon: '🌿' },
  { key: 'rare_herb', name: '稀有草药', icon: '🌱' },
  { key: 'medicine', name: '药品', icon: '💊' },
  { key: 'tools', name: '工具', icon: '🔨' },
  { key: 'parts', name: '零件', icon: '🛠️' },
  { key: 'advanced_parts', name: '高级零件', icon: '🔧' },
  { key: 'electronic_components', name: '电子元件', icon: '🔌' },
  { key: 'fuel', name: '燃料', icon: '⛽' },
  { key: 'crystal', name: '水晶', icon: '💎' },
  { key: 'ancientRelic', name: '古代遗物', icon: '🏺' },
  { key: 'techFragment', name: '科技碎片', icon: '💾' },
  { key: 'health', name: '健康', icon: '❤️' },
  { key: 'energy', name: '体力', icon: '⚡' },
  { key: 'exp', name: '经验', icon: '✨' },
]

const resKeys = [
  'food', 'water', 'wood', 'stone', 'metal', 'herb', 'rare_herb', 'medicine',
  'tools', 'parts', 'advanced_parts', 'electronic_components', 'fuel',
  'crystal', 'ancientRelic', 'techFragment'
]

// 采样对：保留最近两次采样，速率 = 两次差值 / 实际秒数
// 进入日志页（组件挂载）采样一次，之后仅手动刷新时才再采样（不做持续采样）
const samplesPair = ref([])
const lastRefreshAt = ref('')
const measuredSec = ref(0)

const takeSnapshot = () => {
  const resources = {}
  for (const k of resKeys) resources[k] = Number(gameStore.resources?.[k] || 0)
  const snap = {
    t: Date.now(),
    resources,
    health: Number(gameStore.player?.health || 0),
    energy: Number(gameStore.player?.energy || 0),
    exp: Number(gameStore.player?.exp || 0),
  }
  const pair = samplesPair.value
  if (pair.length) {
    const sec = (snap.t - pair[pair.length - 1].t) / 1000
    if (sec > 0) measuredSec.value = sec
  }
  samplesPair.value = pair.length ? [pair[pair.length - 1], snap] : [snap]
  const d = new Date(snap.t)
  lastRefreshAt.value = `${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}:${String(d.getSeconds()).padStart(2,'0')}`
}

// 进入日志页采样一次；卸载时无需清理（无定时器）
onMounted(() => { takeSnapshot() })

// 手动刷新：再采样一次，基于两次之差更新速率
const manualRefresh = () => { takeSnapshot() }

// 每秒净变化速度（上次采样 → 本次采样）
const diffRates = computed(() => {
  const pair = samplesPair.value
  if (!pair || pair.length < 2) return {}
  const [a, b] = pair
  const sec = (b.t - a.t) / 1000
  if (sec <= 0) return {}
  const result = {}
  for (const k of resKeys) result[k] = (b.resources[k] - a.resources[k]) / sec
  result.health = (b.health - a.health) / sec
  result.energy = (b.energy - a.energy) / sec
  result.exp = (b.exp - a.exp) / sec
  return result
})

// 速率文本：自适应单位。每秒变化 >= 0.5 用 /s，否则用 /m（×60）
// 整数省略小数，如 +5/s、-2/m；非整数保留 1 位
const fmtNum = (v) => (Number.isInteger(v) ? String(v) : v.toFixed(1))
const rateText = (key) => {
  const vPerSec = diffRates.value[key]
  if (vPerSec === undefined) return '—'
  const absS = Math.abs(vPerSec)
  if (absS < 0.008) return '0'
  if (absS >= 0.5) {
    const val = Math.abs(vPerSec) < 10 ? Math.round(vPerSec * 10) / 10 : Math.round(vPerSec)
    return (vPerSec > 0 ? '+' : '') + fmtNum(val) + '/s'
  }
  const perMin = Math.round(vPerSec * 60 * 10) / 10
  return (perMin > 0 ? '+' : '') + fmtNum(perMin) + '/m'
}
const rateClass = (key) => {
  const v = diffRates.value[key]
  if (v === undefined || Math.abs(v) < 0.008) return 'flat'
  return v > 0 ? 'up' : 'down'
}

const logs = computed(() => gameStore.eventLog || [])
</script>

<template>
  <div class="log-panel">
    <!-- 速率卡片：物资名称后跟随速度（/s 或 /m 自适应），切到日志页采样一次 + 手动刷新 -->
    <div class="rate-card">
      <div class="rate-head">
        <span>📊 物资变化速率</span>
        <span class="rate-actions">
          <span class="rate-hint">{{ lastRefreshAt ? '采样于 ' + lastRefreshAt + ' · 间隔 ' + measuredSec.toFixed(1) + 's' : '进入日志页时采样' }}</span>
          <button class="refresh-btn" @click="manualRefresh" title="重新采样">🔄 刷新</button>
        </span>
      </div>
      <div class="rate-grid">
        <div class="rate-item" v-for="it in items" :key="it.key">
          <span class="ri">{{ it.icon }}</span>
          <span class="rn">{{ it.name }} <span class="rv" :class="rateClass(it.key)">{{ rateText(it.key) }}</span></span>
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
.rate-actions { display: inline-flex; align-items: center; gap: 8px; }
.rate-hint {
  font-size: 10px;
  font-weight: 400;
  color: var(--el-text-color-secondary);
}
.refresh-btn {
  font-size: 10px; line-height: 1; padding: 3px 7px; border-radius: 6px;
  border: 1px solid var(--el-border-color); background: var(--el-fill-color-light);
  color: var(--el-text-color-primary); cursor: pointer;
}
.refresh-btn:hover { background: var(--el-fill-color); }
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
.rate-item .rn { flex: 1; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.rate-item .rv {
  margin-left: 5px;
  font-size: 10px;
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
