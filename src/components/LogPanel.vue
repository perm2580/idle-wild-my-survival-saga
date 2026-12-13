<script setup>
import { computed } from 'vue'
import { useGameStore } from '../stores/gameStore'

const gameStore = useGameStore()

// 只保留会自动变化的物资：食物 / 水 / 体力 / 健康
// （其余物资均为采集、制作、探索等主动动作才变化，不在速率卡片显示）
const items = [
  { key: 'food', name: '食物', icon: '🍖' },
  { key: 'water', name: '水', icon: '💧' },
  { key: 'energy', name: '体力', icon: '⚡' },
  { key: 'health', name: '健康', icon: '❤️' },
]

// 当前休息模式
const restMode = computed(() => (gameStore.resting ? gameStore.restMode : 'none'))
const isSleep = computed(() => restMode.value === 'sleep')
const isNap = computed(() => restMode.value === 'nap')
const factor = computed(() => gameStore.shelterRecoveryFactor || 1) // 庇护所等级系数 1/2/3/5/10

// 季节系数（与 GameInterface 的 calculateSeasonBuildingMultiplier 一致）
const seasonIdx = computed(() => {
  const l = gameStore.season?.seasonLength || 10
  return Math.floor(((gameStore.gameTime.day - 1) % (l * 4)) / l)
})
const seasonEnergy = computed(() => [1.1, 0.9, 1.0, 0.8][seasonIdx.value] ?? 1)
const seasonProd = computed(() => [1.2, 1.3, 1.4, 0.7][seasonIdx.value] ?? 1)

// 天气对建筑产出的系数（与 GameInterface.getWeatherBuildingMultiplier 一致）
const weatherBuilding = computed(() => {
  const tbl = {
    clear: { production: 1.2, waterCollection: 0.8 },
    cloudy: { production: 1.0, waterCollection: 1.0 },
    rainy: { production: 0.9, waterCollection: 1.5 },
    foggy: { production: 0.8, waterCollection: 1.0 },
    windy: { production: 0.9, waterCollection: 1.2 },
    hot: { production: 0.8, waterCollection: 0.5 },
    cold: { production: 0.7, waterCollection: 0.7 },
    snow: { production: 0.6, waterCollection: 0.6 },
    storm: { production: 0.5, waterCollection: 1.8 },
    heavyRain: { production: 0.7, waterCollection: 2.0 },
  }
  return tbl[gameStore.weather?.current] || { production: 1.0, waterCollection: 1.0 }
})

// 实时计算每小时净变化（与 GameInterface.hourlyUpdate 的结算公式一致）
const hourlyRates = computed(() => {
  const effects = gameStore.weather?.effects || {}
  // 食物/水基础消耗（天气 + 技能）
  let foodRate = 1 * (effects.foodConsumption ?? 1)
  let waterRate = 1 * (effects.waterConsumption ?? 1)
  const skF = gameStore.skillTreeEffects?.foodConsumption ?? 0
  const skW = gameStore.skillTreeEffects?.waterConsumption ?? 0
  if (skF < 0) foodRate *= (1 + skF)
  if (skW < 0) waterRate *= (1 + skW)
  // 睡眠暂停食物水消耗；小鼾小幅减少
  if (isSleep.value) {
    foodRate = 0
    waterRate = 0
  } else if (isNap.value) {
    foodRate *= 0.85
    waterRate *= 0.85
  }
  const foodUse = isSleep.value ? 0 : Math.max(1, Math.ceil(foodRate))
  const waterUse = isSleep.value ? 0 : Math.max(1, Math.ceil(waterRate))
  // 建筑每小时产出
  let foodGain = 0
  let waterGain = 0
  for (const b of gameStore.buildings || []) {
    if (!b.effects) continue
    if (b.effects.foodPerDay) foodGain += Math.ceil(b.effects.foodPerDay * seasonProd.value * weatherBuilding.value.production)
    if (b.effects.waterPerDay) waterGain += Math.ceil(b.effects.waterPerDay * weatherBuilding.value.waterCollection)
  }
  // 体力：睡眠 6×系数 / 小鼾 2×系数 / 普通按时段自然恢复
  let energy = 0
  if (isSleep.value) energy = 6 * factor.value
  else if (isNap.value) energy = 2 * factor.value
  else energy = (gameStore.player?.maxEnergy || 100) * (gameStore.gameTime.hour >= 22 || gameStore.gameTime.hour <= 6 ? 0.05 : 0.01)
  if ((isSleep.value || isNap.value) && ['hot', 'cold'].includes(gameStore.weather?.current)) energy *= 0.8
  // 体力已满则不再增长
  energy = Math.min(energy, Math.max(0, (gameStore.player?.maxEnergy || 100) - (gameStore.player?.energy || 0)))
  // 健康：睡眠 +1×系数 + 技能恢复；缺食水则扣减（睡眠时暂停扣减）
  let health = 0
  if (isSleep.value) health += 1 * factor.value
  if ((gameStore.skillTreeEffects?.healthRecovery ?? 0) > 0) {
    health += Math.floor((gameStore.player?.maxHealth || 100) * 0.01 * gameStore.skillTreeEffects.healthRecovery)
  }
  if (!isSleep.value && (gameStore.resources?.food == 0 || gameStore.resources?.water == 0)) {
    health -= (gameStore.player?.maxHealth || 100) * (['hot', 'cold', 'storm'].includes(gameStore.weather?.current) ? 0.08 : 0.05)
  }
  health = Math.min(health, Math.max(0, (gameStore.player?.maxHealth || 100) - (gameStore.player?.health || 0)))
  return {
    food: foodGain - foodUse,
    water: waterGain - waterUse,
    energy: Math.round(energy),
    health: Math.round(health),
  }
})

// 速率文本：统一每小时，整数，带正负号
const rateText = (key) => {
  const v = Math.round(hourlyRates.value[key] ?? 0)
  return (v > 0 ? '+' : '') + v + '/h'
}
const rateClass = (key) => {
  const v = hourlyRates.value[key] ?? 0
  if (Math.abs(v) < 0.5) return 'flat'
  return v > 0 ? 'up' : 'down'
}

const logs = computed(() => gameStore.eventLog || [])
</script>

<template>
  <div class="log-panel">
    <!-- 速率卡片：仅自动变化物资，按小时显示，随当前状态实时变化 -->
    <div class="rate-card">
      <div class="rate-head">
        <span>📊 物资变化速率</span>
        <span class="rate-hint">每小时 · 实时</span>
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

/* 速率卡片（尺寸与内部布局保持现网原样） */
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
  align-items: flex-start;
  gap: 6px;
  padding: 6px 0;
  border-bottom: 1px solid var(--el-border-color-lighter);
  font-size: 12px;
  line-height: 1.5;
}
.log-item:last-child { border-bottom: none; }
.log-time {
  flex: 0 0 auto;
  white-space: nowrap;
  color: var(--el-text-color-secondary);
  font-size: 11px;
  font-variant-numeric: tabular-nums;
}
.log-text {
  flex: 1;
  min-width: 0;
  color: var(--el-text-color-primary);
  white-space: pre-wrap;
  word-break: break-word;
  overflow-wrap: anywhere;
}
</style>
