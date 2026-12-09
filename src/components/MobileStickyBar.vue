<script setup>
import { computed } from 'vue'
import { useGameStore } from '../stores/gameStore'

const gameStore = useGameStore()

const emit = defineEmits(['save', 'layout'])

// ====== Card 1: 设置栏 ======
const paused = computed(() => gameStore.gameState === 'paused')
const togglePause = () => gameStore.togglePause?.() || (gameStore.gameState = gameStore.gameState === 'paused' ? 'playing' : 'paused')
const openSave = () => emit('save')
// 竖屏切回横屏（仅图标，不显示文字）
const switchToDesktop = () => emit('layout', false)

// 数值统一取整，避免出现 98.39999999 这类小数
const num = (v, mode = 'ceil') => {
  const n = Number(v)
  if (!Number.isFinite(n)) return 0
  return mode === 'round' ? Math.round(n) : Math.ceil(n)
}

// ====== Card 2: 环境信息 ======
const day = computed(() => gameStore.gameTime.day)
const hour = computed(() => gameStore.gameTime.hour)
const minute = computed(() => gameStore.gameTime.minute)
const timeStr = computed(() =>
  `${String(hour.value).padStart(2,'0')}:${String(minute.value).padStart(2,'0')}`
)
const phase = computed(() => {
  if (hour.value >= 6 && hour.value < 18) return { icon: '☀️', text: '白天', cls: 'day' }
  return { icon: '🌙', text: '夜间', cls: 'night' }
})
const seasonIdx = computed(() => {
  const l = gameStore.season.seasonLength || 10
  return Math.floor((day.value - 1) % (l * 4) / l)
})
const seasonMap = ['春', '夏', '秋', '冬']
const seasonIconMap = ['🌱', '☀️', '🍂', '❄️']
const seasonName = computed(() => seasonMap[seasonIdx.value])
const seasonIcon = computed(() => seasonIconMap[seasonIdx.value])

const weatherNames = { clear:'晴朗', cloudy:'多云', rainy:'小雨', foggy:'雾', windy:'风大', hot:'炎热', cold:'寒冷', snow:'雪', storm:'风暴', heavyRain:'暴雨' }
const weatherIcons = { clear:'☀️', cloudy:'⛅', rainy:'🌧️', foggy:'🌫️', windy:'💨', hot:'🔥', cold:'🥶', snow:'❄️', storm:'🌪️', heavyRain:'⛈️' }
const weatherEffBonus = computed(() => {
  const e = gameStore.weather?.effects || {}
  const b = e.gatheringEfficiency ?? 1
  if (b > 1) return `采集+${Math.round((b-1)*100)}%`
  if (b < 1) return `采集${Math.round((b-1)*100)}%`
  return ''
})

// ====== Card 3: 人物信息 ======
const player = computed(() => gameStore.player)
const level = computed(() => player.value.level)
const exp = computed(() => num(player.value.exp, 'round'))
const expNext = computed(() => num(player.value.expToNextLevel || 1000, 'round'))
const hp = computed(() => num(player.value.health, 'round'))
const hpMax = computed(() => num(player.value.maxHealth, 'round'))
const ep = computed(() => num(player.value.energy, 'round'))
const epMax = computed(() => num(player.value.maxEnergy, 'round'))
const hpPct = computed(() => Math.max(0, Math.min(100, (hp.value / hpMax.value) * 100)))
const epPct = computed(() => Math.max(0, Math.min(100, (ep.value / epMax.value) * 100)))
const expPct = computed(() => Math.max(0, Math.min(100, (exp.value / expNext.value) * 100)))

// ====== Card 4: 资源卡 ======
const resOrder = ['food', 'water', 'wood', 'stone', 'metal', 'herb', 'medicine', 'tools', 'parts', 'fuel']
const resEmoji = { food:'🍖', water:'💧', wood:'🌲', stone:'🗿', metal:'⚙️', herb:'🌿', medicine:'💊', tools:'🔨', parts:'🛠️', fuel:'⛽' }
const resNames = { food:'食物', water:'水', wood:'木材', stone:'石头', metal:'金属', herb:'草药', medicine:'药品', tools:'工具', parts:'零件', fuel:'燃料' }
const resItems = computed(() => resOrder.map(k => ({
  key: k,
  emoji: resEmoji[k],
  name: resNames[k] || gameStore.getResourceName?.(k) || k,
  val: num(gameStore.resources?.[k] ?? 0),
  max: Math.max(1, num(gameStore.resourceLimits?.[k] ?? 20)),
})))

const resPct = (r) => Math.max(0, Math.min(100, (r.val / r.max) * 100))
</script>

<template>
  <div class="msb">

    <!-- 收缩状态/存档/横竖屏切换按钮：合并到标题栏右侧 -->
    <Teleport to="#app-header-actions">
      <div class="header-mobile-controls">
        <button class="hbtn" :title="paused ? '继续游戏' : '暂停游戏'" @click="togglePause">{{ paused ? '▶️' : '⏸️' }}</button>
        <button class="hbtn" title="存档" @click="openSave">💾</button>
        <button class="hbtn" title="切换到横屏" @click="switchToDesktop">🖥️</button>
      </div>
    </Teleport>

    <!-- Card 2: 环境信息 -->
    <div class="msb-card c-env">
      <div class="env-left">
        <span class="day">📅第{{ day }}天</span>
        <span class="clock">⏰{{ timeStr }}</span>
        <span class="phase" :class="phase.cls">{{ phase.icon }}{{ phase.text }}</span>
      </div>
      <div class="env-right">
        <span class="phase">{{ seasonIcon }}{{ seasonName }}</span>
        <span class="weather">{{ weatherIcons[gameStore.weather?.current] || '🌤️' }}{{ weatherNames[gameStore.weather?.current] || '晴朗' }}{{ weatherEffBonus ? '·'+weatherEffBonus : '' }}</span>
      </div>
    </div>

    <!-- Card 3: 人物信息（经验 / 健康 / 体力，同一行等宽） -->
    <div class="msb-card c-char">
      <div class="bar-col xp-col">
        <div class="bar-row"><span>✨Lv.{{ level }}</span><span class="val">{{ exp }}/{{ expNext }}</span></div>
        <div class="bar-bg"><div class="bar-fill xp" :style="{width: expPct+'%'}"></div></div>
      </div>
      <div class="bar-col">
        <div class="bar-row"><span>❤️</span><span class="val">{{ hp }}/{{ hpMax }}</span></div>
        <div class="bar-bg"><div class="bar-fill hp" :style="{width: hpPct+'%'}"></div></div>
      </div>
      <div class="bar-col">
        <div class="bar-row"><span>⚡</span><span class="val">{{ ep }}/{{ epMax }}</span></div>
        <div class="bar-bg"><div class="bar-fill ep" :style="{width: epPct+'%'}"></div></div>
      </div>
    </div>

    <!-- Card 4: 资源卡（图标左对齐 + 右侧小字：名称在上、数值在下） -->
    <div class="msb-card c-res">
      <div class="sres" v-for="r in resItems" :key="r.key">
        <div class="sres-row">
          <span class="si">{{ r.emoji }}</span>
          <span class="st">
            <span class="sn">{{ r.name }}</span>
            <span class="sv">{{ r.val }}/{{ r.max }}</span>
          </span>
        </div>
        <div class="bar"><div class="fill" :style="{width: resPct(r).toFixed(0)+'%'}"></div></div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.msb {
  position: sticky; top: 0; z-index: 50;
  background: linear-gradient(135deg, #409eff, #337ecc); color: #fff;
  padding: 10px 9px 8px; display: flex; flex-direction: column; gap: 6px;
  box-shadow: 0 2px 8px rgba(0,0,0,0.12);
}
.msb-card { background: rgba(0,0,0,0.1); border-radius: 8px; padding: 6px 8px; }

/* 标题栏右侧的竖屏控制按钮：暂停 / 存档 / 切换横屏 */
.header-mobile-controls {
  display: flex;
  align-items: center;
  gap: 4px;
}
.header-mobile-controls .hbtn {
  width: 34px;
  height: 34px;
  padding: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 50%;
  border: 1px solid rgba(255, 255, 255, 0.6);
  background: transparent;
  color: #fff;
  font-size: 15px;
  line-height: 1;
  cursor: pointer;
}
.header-mobile-controls .hbtn:active {
  background: rgba(255, 255, 255, 0.2);
}

/* 环境信息：高度约为原来的 0.7 倍，左侧天数/时间/昼夜，右侧季节/天气 */
.c-env {
  display: flex; align-items: center; justify-content: space-between;
  gap: 10px; min-height: 30px; padding: 3px 8px; font-size: 11px;
}
.c-env .env-left,
.c-env .env-right { display: flex; align-items: center; gap: 6px; min-width: 0; flex-wrap: nowrap; }
.c-env .env-right { justify-content: flex-end; }
.c-env .day { font-size: 12px; font-weight: 700; flex-shrink: 0; }
.c-env .clock { font-variant-numeric: tabular-nums; font-size: 12px; font-weight: 600; flex-shrink: 0; }
.c-env .phase { background: rgba(255,255,255,0.22); padding: 1px 6px; border-radius: 10px; font-size: 11px; flex-shrink: 0; white-space: nowrap; }
.c-env .phase.day { background: #ffa502; }
.c-env .phase.night { background: #7052c8; }
.c-env .weather { background: rgba(255,255,255,0.15); padding: 1px 6px; border-radius: 10px; font-size: 11px; flex-shrink: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

/* 人物信息：经验 / 健康 / 体力保持一行，三栏等宽自适应 */
.c-char { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; align-items: center; }
.c-char .xp-col .bar-row { font-size: 10px; gap: 2px; white-space: nowrap; }
.bar-col { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.bar-row { font-size: 11px; display: flex; align-items: center; gap: 3px; }
.bar-row .val { margin-left: auto; font-variant-numeric: tabular-nums; font-size: 11px; opacity: 0.95; }
.bar-bg { background: rgba(255,255,255,0.22); height: 6px; border-radius: 3px; overflow: hidden; }
.bar-fill { height: 100%; border-radius: 3px; }
.bar-fill.hp { background: linear-gradient(90deg, #ff7575, #ff4757); }
.bar-fill.ep { background: linear-gradient(90deg, #ffa502, #ff7f00); }
.bar-fill.xp { background: linear-gradient(90deg, #7ec8ff, #409eff); }

/* 资源卡：图标左对齐，右侧小号文字，同一格内 */
.c-res { display: grid; grid-template-columns: repeat(5, 1fr); gap: 4px; }
.sres { background: rgba(255,255,255,0.12); border-radius: 5px; padding: 3px 4px 2px; min-width: 0; }
.sres-row { display: flex; align-items: center; gap: 3px; min-width: 0; }
.sres .si { font-size: 15px; line-height: 1; flex: none; }
.sres .st { margin-left: auto; display: flex; flex-direction: column; align-items: flex-end; line-height: 1.15; min-width: 0; }
.sres .sv { font-size: 10px; font-weight: 600; font-variant-numeric: tabular-nums; }
.sres .sn { font-size: 8px; opacity: 0.8; white-space: nowrap; }
.sres .bar { height: 3px; background: rgba(255,255,255,0.25); border-radius: 2px; margin-top: 2px; overflow: hidden; }
.sres .fill { height: 100%; border-radius: 2px; background: #fff; }
</style>
