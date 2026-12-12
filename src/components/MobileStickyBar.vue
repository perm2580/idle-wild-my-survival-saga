<script setup>
import { computed, ref } from 'vue'
import { useGameStore } from '../stores/gameStore'

const gameStore = useGameStore()

const emit = defineEmits(['save', 'layout'])

// ====== 折叠详情区：显示 PC 端有、手机常驻区未展示的更多信息 ======
const showMore = ref(false)
const toggleMore = () => { showMore.value = !showMore.value }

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

// ====== Card 4: 资源卡（完整物资信息，与 PC 端 ResourcePanel 对齐：基础/高级/特殊 共16种） ======
// 全部平铺、不再分组显示标题；按等级用 tier 标记底色：base 普通 / adv 高级(浅绿) / spc 特殊(橙)
// 顺序与图标、名称均对齐 ResourcePanel.vue，确保手机端也能看到全部物资
const resItems = computed(() => {
  const defs = [
    { key: 'food', emoji: '🍖', name: '食物', tier: 'base' },
    { key: 'water', emoji: '💧', name: '水', tier: 'base' },
    { key: 'wood', emoji: '🌲', name: '木材', tier: 'base' },
    { key: 'stone', emoji: '🗿', name: '石头', tier: 'base' },
    { key: 'metal', emoji: '⚙️', name: '金属', tier: 'base' },
    { key: 'herb', emoji: '🌿', name: '草药', tier: 'base' },
    { key: 'rare_herb', emoji: '🌱', name: '稀有草药', tier: 'base' },
    { key: 'medicine', emoji: '💊', name: '药品', tier: 'adv' },
    { key: 'tools', emoji: '🔨', name: '工具', tier: 'adv' },
    { key: 'parts', emoji: '🛠️', name: '零件', tier: 'adv' },
    { key: 'advanced_parts', emoji: '🔧', name: '高级零件', tier: 'adv' },
    { key: 'electronic_components', emoji: '🔌', name: '电子元件', tier: 'adv' },
    { key: 'fuel', emoji: '⛽', name: '燃料', tier: 'adv' },
    { key: 'crystal', emoji: '💎', name: '水晶', tier: 'spc' },
    { key: 'ancientRelic', emoji: '🏺', name: '古代遗物', tier: 'spc' },
    { key: 'techFragment', emoji: '💾', name: '科技碎片', tier: 'spc' },
  ]
  return defs.map(item => ({
    ...item,
    val: num(gameStore.resources?.[item.key] ?? 0),
    max: Math.max(1, num(gameStore.resourceLimits?.[item.key] ?? 20)),
  }))
})

const resPct = (r) => Math.max(0, Math.min(100, (r.val / r.max) * 100))

// ====== 折叠区数据（对齐 PC 端展示） ======
// 季节进度：与 TimeControl 一致（每季 30 天）
const seasonLength = computed(() => gameStore.season?.seasonLength || 30)
const seasonProgress = computed(() => {
  const p = ((day.value - 1) % seasonLength.value) / seasonLength.value * 100
  return Math.max(0, Math.min(100, p))
})
// 时间段：与 TimeControl 的 dayPeriod 一致
const dayPeriod = computed(() => {
  const h = hour.value
  if (h >= 5 && h < 9) return { icon: '🌅', text: '早晨' }
  if (h >= 9 && h < 17) return { icon: '☀️', text: '白天' }
  if (h >= 17 && h < 21) return { icon: '🌇', text: '傍晚' }
  return { icon: '🌙', text: '夜晚' }
})
// 天气四项倍率
const weatherEff = computed(() => {
  const e = gameStore.weather?.effects || {}
  const fmt = (v) => (v == null ? '1.0' : Number(v).toFixed(1))
  return {
    gathering: fmt(e.gatheringEfficiency ?? 1),
    energy: fmt(e.energyConsumption ?? 1),
    water: fmt(e.waterConsumption ?? 1),
    food: fmt(e.foodConsumption ?? 1),
  }
})
// 天气下次变化倒计时（游戏内小时）
const weatherCountdown = computed(() => {
  const w = gameStore.weather || {}
  const cdH = (w.nextChangeDay || 1) * 24 + (w.nextChangeHour || 0) - (day.value * 24 + hour.value)
  return cdH > 0 ? cdH : 0
})
// 健康/体力状态文字（对齐 PlayerStatus）
const healthStatusText = computed(() => {
  const p = hpPct.value
  return p > 70 ? '健康' : p > 30 ? '受伤' : '危险'
})
const energyStatusText = computed(() => {
  const p = epPct.value
  return p > 70 ? '精力充沛' : p > 30 ? '有些疲惫' : '精疲力尽'
})
// 生存天数 / 四季循环
const survivalDays = computed(() => gameStore.player?.days ?? 0)
const seasonCycles = computed(() => Math.floor(survivalDays.value / 120))
// 随机事件：今日是否已触发（activeEvent 在各端组件内部，这里显示今日触发标记）
const eventTriggered = computed(() => gameStore.eventTriggered)
// 休息状态（开关按钮在活动页，此处只展示状态）
const hasShelter = computed(() => gameStore.hasShelter)
const isResting = computed(() => !!gameStore.resting)
const restMode = computed(() => gameStore.restMode || 'none')
// 折叠区休息描述：区分睡眠（6点醒）与小鼾（约1小时）
const restStatusText = computed(() => {
  if (!isResting.value) return hasShelter.value ? (gameStore.isNight ? '夜间可睡眠' : '白天可小鼾') : '露天可小鼾'
  return restMode.value === 'sleep' ? '睡眠中·6点醒' : '小鼾中·约1小时'
})
</script>

<template>
  <div class="msb">

    <!-- 收缩状态/存档/横竖屏切换按钮：合并到标题栏右侧 -->
    <Teleport to="#app-header-actions">
      <div class="header-mobile-controls">
        <button class="header-icon-btn" :title="paused ? '继续游戏' : '暂停游戏'" @click="togglePause">{{ paused ? '▶️' : '⏸️' }}</button>
        <button class="header-icon-btn" title="存档" @click="openSave">💾</button>
        <button class="header-icon-btn" title="切换到横屏" @click="switchToDesktop">🖥️</button>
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

    <!-- Card 4: 资源卡（16 种物资平铺，按等级加底色：普通原色/高级浅绿/特殊橙） -->
    <div class="msb-card c-res">
      <div class="res-grid">
        <div class="sres" :class="'tier-' + r.tier" v-for="r in resItems" :key="r.key">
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

    <!-- 折叠把手：位于固定区最底部，上半直角下半圆角的小把手，纯上下箭头符号 -->
    <div class="more-handle-wrap" :class="{ open: showMore }">
      <button class="more-handle" @click="toggleMore" :aria-expanded="showMore"
        :title="showMore ? '收起更多信息' : '展开更多信息'">
        <span class="handle-chev"></span>
      </button>
    </div>

    <!-- 展开区：PC 端有、手机常驻区未展示的数据（从底部展开） -->
    <div class="msb-card c-more" v-if="showMore">
      <div class="more-grid">
        <div class="more-item"><span class="mi">🛌</span><span class="ml">休息</span>
          <span class="mv">{{ restStatusText }}</span>
        </div>
        <div class="more-item"><span class="mi">📅</span><span class="ml">生存</span><span class="mv">{{ survivalDays }}天 · {{ seasonCycles }}轮</span></div>
        <div class="more-item"><span class="mi">🌗</span><span class="ml">时段</span><span class="mv">{{ dayPeriod.icon }} {{ dayPeriod.text }}</span></div>
        <div class="more-item"><span class="mi">❄️</span><span class="ml">季节进度</span>
          <span class="mbar"><span :style="{width: seasonProgress.toFixed(0)+'%'}"></span></span>
          <span class="mv">{{ seasonProgress.toFixed(0) }}%</span>
        </div>
        <div class="more-item"><span class="mi">❤️</span><span class="ml">健康状态</span><span class="mv">{{ healthStatusText }}</span></div>
        <div class="more-item"><span class="mi">⚡</span><span class="ml">体力状态</span><span class="mv">{{ energyStatusText }}</span></div>
        <div class="more-item"><span class="mi">🌪️</span><span class="ml">随机事件</span><span class="mv">{{ eventTriggered ? '今日已触发' : '今日未触发' }}</span></div>
      </div>
      <div class="weather-detail">
        <span class="wd-title">🌤️ 天气详情（{{ weatherNames[gameStore.weather?.current] || '晴朗' }} · {{ weatherCountdown }}h 后变化）</span>
        <div class="wd-grid">
          <span>采集 ×{{ weatherEff.gathering }}</span>
          <span>体力消耗 ×{{ weatherEff.energy }}</span>
          <span>水消耗 ×{{ weatherEff.water }}</span>
          <span>食物消耗 ×{{ weatherEff.food }}</span>
        </div>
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

/* 标题栏右侧的竖屏控制按钮：暂停 / 存档 / 切换横屏
   按钮样式 .header-icon-btn 统一定义在 App.vue 全局块，PC 与手机共用，保证风格一致 */
.header-mobile-controls {
  display: flex;
  align-items: center;
  gap: 6px;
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
.bar-fill.xp { background: linear-gradient(90deg, #ffd54f, #ff8f00); }

/* 资源卡：16 种物资平铺 4 列，按等级加底色（尺寸与内部布局保持原样） */
.c-res { display: flex; flex-direction: column; gap: 5px; }
.res-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 4px; }
.sres { background: rgba(255,255,255,0.12); border-radius: 5px; padding: 3px 4px 2px; min-width: 0; }
.sres.tier-adv { background: rgba(81, 201, 145, 0.26); }   /* 高级：浅绿 */
.sres.tier-spc { background: rgba(240, 150, 54, 0.32); }   /* 特殊：橙 */
.sres-row { display: flex; align-items: center; gap: 3px; min-width: 0; }
.sres .si { font-size: 15px; line-height: 1; flex: none; }
.sres .st { margin-left: auto; display: flex; flex-direction: column; align-items: flex-end; line-height: 1.15; min-width: 0; }
.sres .sv { font-size: 10px; font-weight: 600; font-variant-numeric: tabular-nums; }
.sres .sn { font-size: 8px; opacity: 0.8; white-space: nowrap; }
.sres .bar { height: 3px; background: rgba(255,255,255,0.25); border-radius: 2px; margin-top: 2px; overflow: hidden; }
.sres .fill { height: 100%; border-radius: 2px; background: #fff; }

/* 折叠把手：固定区最底部的小把手，上半直角下半圆角，纯箭头符号 */
.more-handle-wrap { display: flex; justify-content: center; height: 0; position: relative; z-index: 2; }
.more-handle {
  width: 56px; height: 15px; padding: 0; border: none; cursor: pointer;
  background: rgba(255,255,255,0.9); color: #337ecc;
  border-radius: 0 0 10px 10px; box-shadow: 0 2px 5px rgba(0,0,0,0.16);
  display: flex; align-items: center; justify-content: center;
  transition: height 0.15s ease;
}
.more-handle-wrap.open .more-handle { border-radius: 10px 10px 0 0; box-shadow: 0 -2px 5px rgba(0,0,0,0.16); }
.handle-chev {
  display: block; width: 7px; height: 7px;
  border-right: 2px solid #337ecc; border-bottom: 2px solid #337ecc;
  transform: rotate(45deg) translate(-1px, -1px); transition: transform 0.2s ease;
}
.more-handle-wrap.open .handle-chev { transform: rotate(225deg) translate(-1px, -1px); }

/* 折叠展开区 */
.c-more { display: flex; flex-direction: column; gap: 5px; }
.more-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 3px 8px; }
.more-item { display: flex; align-items: center; gap: 4px; font-size: 10px; min-width: 0; }
.more-item .mi { flex: none; font-size: 12px; }
.more-item .ml { opacity: 0.8; flex: none; }
.more-item .mv { margin-left: auto; font-weight: 600; font-variant-numeric: tabular-nums; }
.more-item .mbar { flex: 1; height: 4px; background: rgba(255,255,255,0.25); border-radius: 2px; overflow: hidden; min-width: 20px; }
.more-item .mbar > span { display: block; height: 100%; background: #ffe08a; }
.weather-detail { border-top: 1px solid rgba(255,255,255,0.2); padding-top: 4px; display: flex; flex-direction: column; gap: 3px; }
.wd-title { font-size: 10px; font-weight: 600; }
.wd-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 2px 8px; font-size: 9px; opacity: 0.92; }
</style>
