<script setup>
import { computed } from 'vue'
import { useGameStore } from '../stores/gameStore'

const gameStore = useGameStore()
const day = computed(() => gameStore.gameTime.day)
const hour = computed(() => gameStore.gameTime.hour)
const minute = computed(() => gameStore.gameTime.minute)
const timeStr = computed(() => `${String(hour.value).padStart(2,'0')}:${String(minute.value).padStart(2,'0')}`)
const phase = computed(() => (hour.value >= 6 && hour.value < 18) ? { icon:'☀️', text:'白天', cls:'day' } : { icon:'🌙', text:'夜间', cls:'night' })
const seasonIdx = computed(() => { const l = gameStore.season.seasonLength || 10; return Math.floor((day.value-1)%(l*4)/l) })
const seasonMap = ['春','夏','秋','冬']
const seasonIconMap = ['🌱','☀️','🍂','❄️']
const seasonName = computed(() => seasonMap[seasonIdx.value])
const seasonIcon = computed(() => seasonIconMap[seasonIdx.value])
const weatherNames = { clear:'晴朗',cloudy:'多云',rainy:'小雨',foggy:'雾',windy:'风大',hot:'炎热',cold:'寒冷',snow:'雪',storm:'风暴',heavyRain:'暴雨' }
const weatherIcons = { clear:'☀️',cloudy:'⛅',rainy:'🌧️',foggy:'🌫️',windy:'💨',hot:'🔥',cold:'🥶',snow:'❄️',storm:'🌪️',heavyRain:'⛈️' }
const weatherEffBonus = computed(() => { const b = gameStore.weather?.effects?.gatheringEfficiency ?? 1; if (b>1) return `采集+${Math.round((b-1)*100)}%`; if (b<1) return `采集${Math.round((b-1)*100)}%`; return '' })
const player = computed(() => gameStore.player)
const level = computed(() => player.value.level)
const exp = computed(() => player.value.exp)
const expNext = computed(() => player.value.expToNextLevel || 1000)
const hp = computed(() => player.value.health), hpMax = computed(() => player.value.maxHealth)
const ep = computed(() => player.value.energy), epMax = computed(() => player.value.maxEnergy)
const hpPct = computed(() => Math.max(0,Math.min(100,(hp.value/hpMax.value)*100)))
const epPct = computed(() => Math.max(0,Math.min(100,(ep.value/epMax.value)*100)))
const resOrder = ['food','water','wood','stone','metal','herb','medicine','tools','parts','fuel']
const resEmoji = { food:'🍖',water:'💧',wood:'🌲',stone:'🗿',metal:'⚙️',herb:'🌿',medicine:'💊',tools:'🔨',parts:'🛠️',fuel:'⛽' }
const resItems = computed(() => resOrder.map(k => ({ key:k, emoji:resEmoji[k], val:gameStore.resources?.[k]??0, max:gameStore.resourceLimits?.[k]??20 })))
const paused = computed(() => gameStore.gameState === 'paused')
const togglePause = () => { if (typeof gameStore.togglePause === 'function') gameStore.togglePause(); else gameStore.gameState = gameStore.gameState === 'paused' ? 'playing' : 'paused' }
const openSave = () => { const p = gameStore.settings || (gameStore.settings = {}); p.modifierOpen = 'save'; }
const layoutMode = computed({ get: () => gameStore.settings?.layoutMobile ?? true, set: v => { gameStore.settings.layoutMobile = v; document.dispatchEvent(new CustomEvent('iwms:force-reflow')) } })
</script>

<template>
  <div class="msb">
    <div class="msb-card c-set">
      <button class="btn" @click="togglePause">{{ paused ? '▶️继续' : '⏸️暂停' }}</button>
      <button class="btn save" @click="openSave">💾存档</button>
      <button class="btn" @click="layoutMode = !layoutMode">{{ layoutMode ? '📱竖屏' : '🖥️横屏' }}</button>
    </div>
    <div class="msb-card c-env">
      <span class="day">📅第{{ day }}天</span>
      <span class="clock">⏰{{ timeStr }}</span>
      <span class="phase" :class="phase.cls">{{ phase.icon }}{{ phase.text }}</span>
      <span class="phase">{{ seasonIcon }}{{ seasonName }}</span>
      <span class="weather">{{ weatherIcons[gameStore.weather?.current]||'🌤️' }}{{ weatherNames[gameStore.weather?.current]||'晴朗' }}{{ weatherEffBonus ? '·'+weatherEffBonus : '' }}</span>
    </div>
    <div class="msb-card c-char">
      <div class="lvxp"><div class="lvl">Lv.{{ level }}</div><div class="xp">XP {{ exp }}/{{ expNext }}</div></div>
      <div class="bar-col"><div class="bar-row"><span>❤️</span><span class="val">{{ hp }}/{{ hpMax }}</span></div><div class="bar-bg"><div class="bar-fill hp" :style="{width: hpPct+'%'}"></div></div></div>
      <div class="bar-col"><div class="bar-row"><span>⚡</span><span class="val">{{ ep }}/{{ epMax }}</span></div><div class="bar-bg"><div class="bar-fill ep" :style="{width: epPct+'%'}"></div></div></div>
    </div>
    <div class="msb-card c-res">
      <div class="sres" v-for="r in resItems" :key="r.key"><div class="i">{{ r.emoji }}</div><div>{{ r.val }}/{{ r.max }}</div><div class="bar"><div class="fill" :style="{width: (r.val/r.max*100).toFixed(0)+'%'}"></div></div></div>
    </div>
  </div>
</template>

<style scoped>
.msb { position: sticky; top: 0; z-index: 50; background: linear-gradient(135deg,#409eff,#337ecc); color: #fff; padding: 8px 8px 6px; display: flex; flex-direction: column; gap: 5px; box-shadow: 0 2px 8px rgba(0,0,0,.12); }
.msb-card { background: rgba(0,0,0,.1); border-radius: 8px; padding: 4px 7px; }
.c-set { display: flex; gap: 4px; }
.c-set .btn { flex: 1; background: rgba(255,255,255,.18); border: 1px solid rgba(255,255,255,.25); color: #fff; padding: 3px 8px; font-size: 11px; border-radius: 10px; cursor: pointer; line-height: 1.1; white-space: nowrap; font-weight: 500; }
.c-set .btn:active { transform: scale(.97); }
.c-env { display: flex; flex-wrap: nowrap; gap: 4px; font-size: 10px; align-items: center; }
.c-env .day { font-size: 11px; font-weight: 700; flex-shrink: 0; }
.c-env .clock { font-variant-numeric: tabular-nums; font-size: 11px; font-weight: 600; flex-shrink: 0; }
.c-env .phase { background: rgba(255,255,255,.22); padding: 1px 6px; border-radius: 10px; font-size: 10px; flex-shrink: 0; }
.c-env .phase.day { background: #ffa502; }
.c-env .phase.night { background: #7052c8; }
.c-env .weather { background: rgba(255,255,255,.15); padding: 1px 6px; border-radius: 10px; font-size: 10px; flex-shrink: 0; }
.c-char { display: grid; grid-template-columns: auto 1fr 1fr; gap: 6px; align-items: center; }
.lvxp { background: rgba(255,255,255,.2); border-radius: 4px; padding: 2px 6px; font-size: 10px; line-height: 1.35; font-variant-numeric: tabular-nums; }
.lvxp .lvl { font-weight: 700; font-size: 11px; }
.lvxp .xp { opacity: .9; }
.bar-col { display: flex; flex-direction: column; gap: 2px; }
.bar-row { font-size: 10px; display: flex; align-items: center; gap: 3px; }
.bar-row .val { margin-left: auto; font-variant-numeric: tabular-nums; font-size: 10px; opacity: .95; }
.bar-bg { background: rgba(255,255,255,.22); height: 5px; border-radius: 3px; overflow: hidden; }
.bar-fill { height: 100%; border-radius: 3px; }
.bar-fill.hp { background: linear-gradient(90deg,#ff7575,#ff4757); }
.bar-fill.ep { background: linear-gradient(90deg,#ffa502,#ff7f00); }
.c-res { display: grid; grid-template-columns: repeat(5,1fr); gap: 4px; }
.sres { background: rgba(255,255,255,.12); border-radius: 4px; padding: 2px 3px; font-size: 9px; text-align: center; line-height: 1.2; }
.sres .i { font-size: 13px; }
.sres .bar { height: 3px; background: rgba(255,255,255,.25); border-radius: 2px; margin-top: 1px; overflow: hidden; }
.sres .fill { height: 100%; border-radius: 2px; background: #fff; }
</style>