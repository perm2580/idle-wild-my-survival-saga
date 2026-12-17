import { defineStore } from 'pinia'
import { omit } from 'lodash-es'
import { encryptData, decryptData } from '../plugins/crypto'
import { skillTree, skills } from '../plugins/skillTree'
import { merchants } from '../plugins/merchants'
import { resources, resourceLimits } from '../plugins/resource'
import { listSaves, readSave, writeSave, deleteSave } from '../plugins/saveApi'

// 存档相关的本地 key（不进入游戏存档内容）
const LEGACY_SAVE_KEY = __APP_NAME__
const MIRROR_SAVE_KEY = `${__APP_NAME__}:mirror`
const SLOT_KEY = `${__APP_NAME__}:currentSlot`
export const MANUAL_SAVE_SLOTS = ['1', '2', '3', '4', '5']
export const AUTO_SAVE_SLOT = 'auto'

const encodeSuffix = () => btoa(`+++${__APP_NAME__}`)
const stripSuffix = (raw) => (raw || '').replace(encodeSuffix(), '')

const readStoredSlot = () => {
  try {
    return localStorage.getItem(SLOT_KEY) || '1'
  } catch {
    return '1'
  }
}

// 读取本地镜像存档（自动保存的同时写入，服务端不可用或较新时兜底）
const readMirror = () => {
  try {
    const raw = localStorage.getItem(MIRROR_SAVE_KEY)
    if (!raw) return null
    try {
      const parsed = JSON.parse(raw)
      if (parsed && typeof parsed.payload === 'string') {
        return { payload: parsed.payload, savedAt: Number(parsed.savedAt) || 0 }
      }
    } catch { /* 旧格式，按密文串处理 */ }
    return { payload: stripSuffix(raw), savedAt: 0 }
  } catch {
    return null
  }
}

const writeMirror = (payload) => {
  try {
    localStorage.setItem(MIRROR_SAVE_KEY, JSON.stringify({ payload, savedAt: Date.now() }))
  } catch { /* 忽略本地存储异常 */ }
}

// 自动存档防抖：避免每次操作都请求服务端
let autoSaveTimer = null
let pendingAutoPayload = null
let pendingAutoMeta = null

export const useGameStore = defineStore('game', {
  state: () => ({
    // 玩家基本信息
    player: {
      level: 1,
      exp: 0,
      expToNextLevel: 100,
      health: 100,
      maxHealth: 100,
      energy: 100,
      maxEnergy: 100,
      // 生存天数
      days: 0,
      // 探索次数
      explorationCount: 0,
    },
    // 技能系统
    skillTreeEffects: {
      // 采集效果
      gatheringEfficiency: 0,
      gatheringEnergyCost: 0,
      rareHerbChance: 0,
      gatheringYield: 0,
      // 制作效果
      craftingSpeed: 0,
      resourceSaving: 0,
      extraCraftingOutput: 0,
      toolDurability: 0,
      craftingQuality: 0,
      unlockAdvancedRecipes: false,
      // 生存效果
      foodConsumption: 0,
      waterConsumption: 0,
      weatherResistance: 0,
      energyConsumption: 0,
      healthRecovery: 0,
      allSurvivalStats: 0,
      // 研究效果
      researchSpeed: 0,
      techFragmentYield: 0,
      researchResourceSaving: 0,
      unlockAdvancedTech: false,
      allResearchBonus: 0,
      breakthroughChance: 0,
      // 战斗效果
      damageBonus: 0,
      damageReduction: 0,
      criticalChance: 0,
      retreatEnergyCost: 0,
      allCombatStats: 0,
      unlockSpecialCombat: false
    },
    // 已解锁的技能
    unlockedSkills: {},
    // 季节系统
    season: {
      // 季节长度（天）
      seasonLength: 30,
      // 季节效果
      effects: {
        foodGrowthRate: 1.0,
        herbGrowthRate: 1.0,
        energyConsumption: 1.0,
        waterConsumption: 1.0
      }
    },
    // 天气系统
    weather: {
      current: 'clear', // 当前天气类型
      duration: 6, // 持续时间（小时）
      nextChangeDay: 1, // 下次变化的天数
      nextChangeHour: 6, // 下次变化的小时
      effects: {
        gatheringEfficiency: 1.0, // 采集效率修正
        energyConsumption: 1.0, // 体力消耗修正
        waterConsumption: 1.0, // 水消耗修正
        foodConsumption: 1.0, // 食物消耗修正
        explorationEfficiency: 1.0 // 探索效率修正
      }
    },
    // 今天是否已经触发了事件
    eventTriggered: false,
    // 基础资源
    resources,
    // 资源上限
    resourceLimits,
    // 技能等级
    newSkills: skills,
    // 已解锁的建筑
    buildings: [],
    // 当前进行中的活动
    currentActivities: [],
    // 等待中的活动队列
    pendingActivities: [],
    // 当前进行中的研究
    researchActivities: [],
    // 等待中的研究队列
    pendingResearchActivities: [],
    // 当前进行中的探索
    explorationActivities: [],
    // 等待中的探索队列
    pendingExplorationActivities: [],
    // 当前进行中的建筑
    buildingActivities: [],
    // 等待中的建筑队列
    pendingBuildingActivities: [],
    // 当前进行中的技能
    skillActivities: [],
    // 等待中的技能队列
    pendingSkillActivities: [],
    // 游戏时间
    gameTime: {
      day: 1,
      hour: 6, // 游戏从早上6点开始
      minute: 0,
      // 时间流逝速度，实际秒:游戏分钟
      timeScale: 1, // 1秒 = 1分钟游戏时间（原模式：时钟、生存消耗、天气、事件等）
      // 主动操作倍速（采集、建造、研究、探索、技能学习等）
      activitySpeed: 1,
      // 是否把该倍速作用于全局（勾选后两项倍速同步）
      timeScaleGlobal: false,
      activitySpeedGlobal: false,
      // 修改器浮窗是否打开：打开期间强制按全局 1 倍速运行，避免修改数值时游戏失控
      modifierOpen: false,
      // 游戏开始的时间戳
      startTime: Date.now(),
      // 当前游戏时间戳
      get timestamp() {
        return Date.now()
      }
    },
    // 已研究
    researched: [],
    recipes: [],
    // 游戏设置
    settings: {
      autoSave: true,
      darkMode: false,
      themeManual: false, // 用户手动锁定主题，开启后不跟随系统
      soundEnabled: true,
      notificationsEnabled: true,
      activityLayoutMode: 'compact', // 'compact' | 'relaxed' 活动卡片紧凑/宽松模式
      lockQuestTime: false, // 修改器：锁定任务计时（暂停任务倒计时）
      questFrozenMinute: 0, // 锁定瞬间的任务时钟分钟
      questLockOffset: 0, // 累计冻结的游戏分钟，用于解锁后从冻结值继续
    },
    // 事件日志
    eventLog: [],
    // 成就系统
    achievements: {
      // 已解锁的成就ID列表
      unlocked: [],
      // 成就相关的计数器
      explorationCount: 0,
      extremeWeatherSurvived: false,
      healthyDays: 0,
      // 其他成就相关的状态
      resourcesCollected: {
        food: 0,
        water: 0,
        wood: 0,
        stone: 0,
        metal: 0,
        herb: 0
      }
    },
    // 游戏状态
    gameState: 'playing', // playing, paused, gameover
    // 是否在休息中（小鼾或睡眠），休息期间禁止主动行动
    resting: false,
    // 休息类型：'nap' 小鼾（白天/露天均可，约1小时）| 'sleep' 睡眠（夜间+庇护所）
    restMode: 'none',
    // 小鼾结束的绝对游戏分钟（day*1440 + hour*60 + minute），到点自动醒
    napEndAt: 0,
    // 本次休息累计恢复量（用于结束日志显示具体变化），开始休息时清零
    restEnergyGained: 0,
    restHealthGained: 0,
    // 当前选中的手动档位（1-5），仅本地记忆，不写入存档内容
    currentSlot: readStoredSlot(),
    // 服务端存档服务是否可用（不可用时降级为 localStorage）
    serverOnline: false,
    // 任务系统
    activeQuests: [], // 进行中的任务
    completedQuests: [] // 已完成的任务
  }),
  getters: {
    // 计算玩家总体实力
    playerPower: (state) => {
      return Object.values(state.skills).reduce((sum, level) => sum + level, 0)
    },
    // 计算资源总量
    totalResources: (state) => {
      return Object.values(state.resources).reduce((sum, amount) => sum + amount, 0)
    },
    // 计算当前时间字符串
    currentTimeString: (state) => {
      const { day, hour, minute } = state.gameTime
      return `第${day}天 ${hour.toString().padStart(2, '0')}:${minute.toString().padStart(2, '0')}`
    },
    // 检查资源是否足够
    hasEnoughResources: (state) => (requirements) => {
      for (const [resource, amount] of Object.entries(requirements)) {
        if (state.resources[resource] < amount) return false
      }
      return true
    },
    // 时钟/生存模拟的实际倍速（修改器打开时强制 1 倍速）
    clockSpeed: (state) => (state.gameTime.modifierOpen ? 1 : (state.gameTime.timeScale > 0 ? state.gameTime.timeScale : 1)),
    // 主动操作的实际倍速（修改器打开时强制 1 倍速）
    playerActionSpeed: (state) => (state.gameTime.modifierOpen ? 1 : (state.gameTime.activitySpeed > 0 ? state.gameTime.activitySpeed : 1)),
    // 是否拥有庇护所（任意等级，含后续同名升级）
    hasShelter: (state) => state.buildings.some((b) => b.id === 'shelter' && (b.level || 1) >= 1),
    // 庇护所当前等级（无则 0）
    shelterLevel: (state) => {
      const b = state.buildings.find((x) => x.id === 'shelter' && (x.level || 1) >= 1)
      return b ? (b.level || 1) : 0
    },
    // 庇护所恢复系数：取建筑 energyRecovery（1/2/3/5/10），无庇护所则按 1 级保底
    shelterRecoveryFactor: (state) => {
      const b = state.buildings.find((x) => x.id === 'shelter' && (x.level || 1) >= 1)
      if (!b) return 1
      const er = b.effects?.energyRecovery
      return typeof er === 'number' && er > 0 ? er : (b.level || 1)
    },
    // 夜晚时段：20:00 至次日 6:00（含 20 点、不含 6 点）
    isNight: (state) => state.gameTime.hour >= 20 || state.gameTime.hour < 6,
    // 是否可"睡眠"：夜间 + 有庇护所（白天不显示睡眠按钮）
    canSleep(state) {
      return this.hasShelter && this.isNight
    },
    // 是否可"小鼾"：随时可打盹（白天、夜间、有无庇护所都可以，露天小憩恢复更弱）
    canNap: () => true,
    // 兼容旧逻辑：是否允许开始任一休息（小鼾恒可，保留该 getter 供外部判断）
    canRest: () => true,
    // 是否可执行主动动作（休息中或暂停/结束时禁止）
    canAct: (state) => state.gameState === 'playing' && !state.resting,
  },
  actions: {
    // 当前绝对游戏分钟（用于小鼾计时）
    gameMinuteNow() {
      return this.gameTime.day * 1440 + this.gameTime.hour * 60 + this.gameTime.minute
    },
    // 任务计时专用时钟：锁定时冻结在当前基准，解锁后从冻结值继续
    questNow() {
      if (this.settings.lockQuestTime) return this.settings.questFrozenMinute
      return this.gameMinuteNow() - (this.settings.questLockOffset || 0)
    },
    // 切换任务计时锁定；开启时记录冻结基准，关闭时累计冻结时长以免倒计时跳变
    setQuestTimeLocked(locked) {
      if (locked && !this.settings.lockQuestTime) {
        this.settings.questFrozenMinute = this.questNow()
      } else if (!locked && this.settings.lockQuestTime) {
        this.settings.questLockOffset = Math.max(0, this.gameMinuteNow() - this.settings.questFrozenMinute)
      }
      this.settings.lockQuestTime = !!locked
    },
    // 开始休息：mode = 'sleep'（夜间+庇护所，睡眠）| 'nap'（小鼾，随时可）
    startRest(mode) {
      if (this.resting) return false
      if (mode === 'sleep' && !this.canSleep) {
        // 夜间无庇护所 或 白天：降级为小鼾
        mode = 'nap'
      }
      this.resting = true
      this.restMode = mode
      // 清零本次休息的累计恢复量
      this.restEnergyGained = 0
      this.restHealthGained = 0
      if (mode === 'nap') {
        // 小鼾：游戏时间 60 分钟后自动醒
        this.napEndAt = this.gameMinuteNow() + 60
        const where = this.hasShelter ? '在庇护所里' : '就地'
        this.addToEventLog(`你${where}打了个盹，约1小时后醒来（小鼾：小幅恢复）`)
      } else {
        this.napEndAt = 0
        this.addToEventLog('夜深了，你在庇护所中睡下（睡眠：大幅恢复体力与健康，暂停食物和水消耗）')
      }
      this.saveGame()
      return true
    },
    // 结束休息（日志追加本次休息累计恢复的体力/健康数值）
    endRest(reason) {
      if (!this.resting) return false
      const wasSleep = this.restMode === 'sleep'
      const baseText = reason || (wasSleep ? '睡了一觉，体力充沛，开始新的一天' : '小鼾醒来，精神略有恢复')
      // 统计本次实际恢复量（四舍五入，仅显示 >0 的部分）
      const eg = Math.round(this.restEnergyGained || 0)
      const hg = Math.round(this.restHealthGained || 0)
      const deltas = []
      if (eg > 0) deltas.push(`体力+${eg}`)
      if (hg > 0) deltas.push(`健康+${hg}`)
      const detail = deltas.length ? `（${deltas.join('，')}）` : ''
      this.resting = false
      this.restMode = 'none'
      this.napEndAt = 0
      this.addToEventLog(baseText + detail)
      this.saveGame()
      return true
    },
    // 切换休息：点一次开始（自动按当前时段选睡眠/小鼾），再点结束
    toggleRest() {
      if (this.resting) return this.endRest()
      return this.startRest(this.canSleep ? 'sleep' : 'nap')
    },
    // 到点自动结束休息：睡眠到 6 点起床；小鼾满 60 游戏分钟醒
    autoEndRestIfNeeded() {
      if (!this.resting) return
      if (this.restMode === 'sleep') {
        if (this.gameTime.hour >= 6 && this.gameTime.hour < 20) {
          this.endRest('天亮了（6点），你结束了睡眠，开始新的一天')
        }
      } else if (this.restMode === 'nap') {
        if (this.napEndAt && this.gameMinuteNow() >= this.napEndAt) {
          this.endRest('小鼾结束，你睁开了眼')
        }
      }
    },
    // 按当前主动操作倍速把「秒」换算成实际需要的毫秒（倍速越高，实际耗时越短）
    scaledDurationMs(seconds) {
      return Math.max(1, Math.round((seconds * 1000) / this.playerActionSpeed))
    },
    // 设置时钟倍速（任一全局锁开启时，两项倍速保持同步）
    setClockSpeed(value) {
      this.gameTime.timeScale = value
      if (this.gameTime.timeScaleGlobal || this.gameTime.activitySpeedGlobal) this.gameTime.activitySpeed = value
    },
    // 初始化新游戏（只重置当前对局，不删除服务端档位）
    initGame() {
      this.$reset()
      // $reset 会重置本地记忆字段，恢复当前选中档位
      this.currentSlot = readStoredSlot()
      this.saveGame()
      this.addToEventLog('你醒来了，发现自己身处一片荒野...')
    },
    // 生成存档密文（排除日志与不参与存档的运行时字段）
    buildSavePayload() {
      const filteredState = omit(this.$state, ['eventLog', 'currentSlot', 'serverOnline'])
      return encryptData(filteredState)
    },
    // 存档元信息，用于档位列表展示
    buildSaveMeta() {
      return {
        days: this.gameTime.day,
        level: this.player.level,
        version: __APP_VERSION__,
      }
    },
    // 记忆当前档位
    setCurrentSlot(slot) {
      this.currentSlot = slot
      try {
        localStorage.setItem(SLOT_KEY, slot)
      } catch { /* 忽略本地存储异常 */ }
    },
    // 自动存档：立即写本地镜像，1.5 秒防抖后写入隐藏的 auto 档
    saveGame() {
      const payload = this.buildSavePayload()
      if (!payload) {
        this.addToEventLog('数据加密失败')
        return
      }
      writeMirror(payload)
      pendingAutoPayload = payload
      pendingAutoMeta = this.buildSaveMeta()
      if (autoSaveTimer) clearTimeout(autoSaveTimer)
      autoSaveTimer = setTimeout(() => {
        autoSaveTimer = null
        this.flushSave()
      }, 1500)
    },
    // 立即写入 auto 档（刷新/关闭页面前调用）
    async flushSave() {
      if (autoSaveTimer) {
        clearTimeout(autoSaveTimer)
        autoSaveTimer = null
      }
      if (!pendingAutoPayload) return
      const payload = pendingAutoPayload
      const meta = pendingAutoMeta
      pendingAutoPayload = null
      pendingAutoMeta = null
      try {
        await writeSave(AUTO_SAVE_SLOT, payload, meta)
        this.serverOnline = true
      } catch (error) {
        this.serverOnline = false
        this.addToEventLog(`自动存档未写入服务器：${error.message}`)
      }
    },
    // 手动保存到指定档位
    async saveSlot(slot) {
      const payload = this.buildSavePayload()
      if (!payload) throw new Error('数据加密失败')
      const meta = this.buildSaveMeta()
      await writeSave(slot, payload, meta)
      this.serverOnline = true
      this.setCurrentSlot(slot)
      writeMirror(payload)
      this.addToEventLog(`已保存到档位 ${slot}`)
      return meta
    },
    // 读取指定档位
    async loadSlot(slot) {
      const { payload, meta } = await readSave(slot)
      const state = decryptData(payload)
      if (!state) throw new Error('存档解密失败')
      this.applySaveState(state)
      this.serverOnline = true
      // auto 档不是用户可见档位，不改变当前档位记忆
      if (slot !== AUTO_SAVE_SLOT) {
        this.setCurrentSlot(slot)
        // 手动档读取后同步写回 auto，保证刷新回到该进度
        try {
          await writeSave(AUTO_SAVE_SLOT, payload, this.buildSaveMeta())
        } catch { /* auto 同步失败不影响读档 */ }
      }
      writeMirror(payload)
      return meta
    },
    // 删除指定档位
    async deleteSlot(slot) {
      await deleteSave(slot)
      this.serverOnline = true
      this.addToEventLog(`已删除档位 ${slot} 的存档`)
      return true
    },
    // 查询全部档位状态（服务端不可用时返回空数组）
    async listSlots() {
      try {
        const { slots } = await listSaves()
        this.serverOnline = true
        return slots
      } catch {
        this.serverOnline = false
        return []
      }
    },
    // 是否存在旧版单档存档
    hasLegacySave() {
      try {
        return !!localStorage.getItem(LEGACY_SAVE_KEY)
      } catch {
        return false
      }
    },
    // 把旧版单档存档迁移到指定档位
    async migrateLegacySave(slot) {
      const raw = localStorage.getItem(LEGACY_SAVE_KEY)
      if (!raw) throw new Error('没有可迁移的旧存档')
      const payload = stripSuffix(raw)
      const state = decryptData(payload)
      if (!state) throw new Error('旧存档解密失败')
      const meta = {
        days: state.gameTime?.day || 0,
        level: state.player?.level || 1,
        version: __APP_VERSION__,
      }
      await writeSave(slot, payload, meta)
      this.serverOnline = true
      this.setCurrentSlot(slot)
      this.addToEventLog(`旧存档已导入档位 ${slot}`)
      return true
    },
    // 套用存档数据并做旧档兼容处理
    applySaveState(state) {
      this.$state = state
      // 兼容旧存档：补齐新增的倍速字段
      if (this.gameTime.activitySpeed === undefined) this.gameTime.activitySpeed = this.gameTime.timeScale || 1
      if (this.gameTime.timeScaleGlobal === undefined) this.gameTime.timeScaleGlobal = false
      if (this.gameTime.activitySpeedGlobal === undefined) this.gameTime.activitySpeedGlobal = false
      // 兼容旧存档：补齐休息模式字段（旧的 resting=true 一律按睡眠处理，读档后会按时段校验）
      if (this.restMode === undefined || this.restMode === null) this.restMode = this.resting ? 'sleep' : 'none'
      if (this.napEndAt === undefined || this.napEndAt === null) this.napEndAt = 0
      if (this.restEnergyGained === undefined || this.restEnergyGained === null) this.restEnergyGained = 0
      if (this.restHealthGained === undefined || this.restHealthGained === null) this.restHealthGained = 0
      // 兼容旧存档：补齐任务计时锁定字段
      if (this.settings.lockQuestTime === undefined) this.settings.lockQuestTime = false
      if (this.settings.questFrozenMinute === undefined) this.settings.questFrozenMinute = 0
      if (this.settings.questLockOffset === undefined) this.settings.questLockOffset = 0
      if (this.settings.themeManual === undefined) this.settings.themeManual = false
      // 兼容旧存档：任务时间原为真实时间戳（>1e12），迁移为游戏绝对分钟，避免误判超时
      const nowMin = this.questNow()
      for (const q of (this.activeQuests || [])) {
        if (typeof q.acceptedAt === 'number' && q.acceptedAt > 1e12) q.acceptedAt = nowMin
      }
      for (const q of (this.completedQuests || [])) {
        if (typeof q.completedAt === 'number' && q.completedAt > 1e12) q.completedAt = nowMin
      }
      // 浮窗开关属于临时状态，读档时一律复位，避免存档里残留导致卡在 1 倍速
      this.gameTime.modifierOpen = false
      this.resetSkillEffects()
      this.initBuildingEffects()
      this.fixSkills()
      this.addToEventLog('游戏已加载')
    },
    // 加载游戏：优先 auto 档，本地镜像更新时覆盖，失败则降级本地/旧档
    async loadGame() {
      const mirror = readMirror()
      try {
        const meta = await this.loadSlot(AUTO_SAVE_SLOT)
        const autoSavedAt = meta?.savedAt ? Date.parse(meta.savedAt) : 0
        // 本地镜像比服务端 auto 更新（例如刚操作完就刷新），以本地为准
        if (mirror && mirror.savedAt > autoSavedAt + 1000) {
          const state = decryptData(mirror.payload)
          if (state) {
            this.applySaveState(state)
            this.addToEventLog('已从本地缓存恢复较新进度')
          }
        }
        return true
      } catch { /* 服务端不可用或没有 auto 档，走本地降级 */ }

      try {
        let candidate = mirror
        if (!candidate) {
          const legacy = localStorage.getItem(LEGACY_SAVE_KEY)
          if (legacy) candidate = { payload: stripSuffix(legacy), savedAt: 0 }
        }
        if (!candidate) return false
        const state = decryptData(candidate.payload)
        if (!state) return false
        this.applySaveState(state)
        return true
      } catch (error) {
        this.addToEventLog(`数据加载失败：${error.message}`)
        return false
      }
    },
    // 初始化建筑资源上限效果
    initBuildingEffects() {
      // 遍历所有建筑应用永久效果
      for (const building of this.buildings) {
        if (!building.effects) continue
        // 应用存储上限效果
        if (building.effects.storageMultiplier) {
          for (const resource in resourceLimits) {
            this.resourceLimits[resource] = resourceLimits[resource] * building.effects.storageMultiplier
            if (this.resources[resource] > this.resourceLimits[resource]) {
              this.resources[resource] = this.resourceLimits[resource]
            }
          }
        }
      }
    },
    // 修复技能问题
    fixSkills() {
      // 初始化修复技能问题
      const skillsArray = Object.values(this.newSkills)
      const fixedSkills = {}
      Object.keys(this.newSkills).forEach((key, index) => {
        const item = skillsArray[index]
        fixedSkills[key] = typeof item === 'string' ? Object.values(skills)[index] : item
      })
      this.newSkills = fixedSkills
    },
    // 重置错误的技能效果
    resetSkillEffects() {
      for (const skillId in this.skillTreeEffects) {
        if (typeof this.skillTreeEffects[skillId] === 'number') {
          const skillData = this.findSkillEffectById(skillId)
          if (skillData) {
            const { effects, maxLevel } = skillData
            for (const [effect, value] of Object.entries(effects)) {
              if (this.skillTreeEffects[value[0]] !== undefined) {
                if (typeof value[1] === 'number') {
                  const targetValue = value[1] * maxLevel
                  // 处理正效果（上限）
                  if (value[1] > 0 && this.skillTreeEffects[value[0]] > targetValue) {
                    this.skillTreeEffects[value[0]] = parseFloat(targetValue.toFixed(2))
                  }
                  // 处理负效果（下限）
                  else if (value[1] < 0 && this.skillTreeEffects[value[0]] < targetValue) {
                    this.skillTreeEffects[value[0]] = parseFloat(targetValue.toFixed(2))
                  }
                }
              }
            }
          }
        }
      }
    },
    findSkillEffectById(skillId) {
      for (const branch of Object.values(skillTree)) {
        for (const skill of branch.skills) {
          for (const [effect, value] of Object.entries(skill.effects)) {
            if (effect === skillId) {
              return {
                effects: Object.entries(skill.effects), // 获取键值对
                maxLevel: skill.maxLevel // 获取 maxLevel
              }
            }
          }
        }
      }
      return null // 如果未找到，返回 null
    },
    // 添加资源
    addResource(resource, amount) {
      if (!this.resources.hasOwnProperty(resource)) return false
      // 确保不超过上限
      const newAmount = this.resources[resource] + amount
      this.resources[resource] = Math.min(newAmount, this.resourceLimits[resource])
      return true
    },
    // 消耗资源
    consumeResource(resource, amount) {
      if (!this.resources.hasOwnProperty(resource)) return false
      if (this.resources[resource] < amount) return false
      this.resources[resource] -= amount
      return true
    },
    // 增加技能经验
    addSkillExp(skill, exp) {
      this.newSkills[skill].exp += exp
      this.addToEventLog(`你获得了${exp}点${this.getResourceName(skill)}技能经验`)
      if (this.newSkills[skill].exp >= this.newSkills[skill].expToNextLevel) {
        this.newSkills[skill].exp -= this.newSkills[skill].expToNextLevel
        this.newSkills[skill].level += 1
        // 增加下一级所需经验
        this.newSkills[skill].expToNextLevel = Math.floor(this.newSkills[skill].expToNextLevel * 1.5)
        this.addToEventLog(`${this.getResourceName(skill)}技能提升到${this.newSkills[skill].level}级！`)
      }
      this.saveGame()
    },
    // 计算当前可用的商人
    availableMerchants() {
      const currentDay = this.gameTime.day
      return merchants.filter(merchant => {
        // 检查是否达到最小天数要求
        if (currentDay < merchant.availability.minDay) return false
        // 计算商人是否在当前日期出现
        const daysSinceMinDay = currentDay - merchant.availability.minDay
        const cyclePosition = daysSinceMinDay % merchant.availability.frequency
        return cyclePosition < merchant.availability.duration
      })
    },
    // 获取资源名称
    getResourceName(resourceKey) {
      const resourceNames = {
        exp: '幸存者经验',
        maxHealth: '最大健康',
        maxEnergy: '最大体力',
        health: '健康',
        energy: '体力',
        food: '食物',
        water: '水',
        wood: '木材',
        stone: '石头',
        metal: '金属',
        herb: '草药',
        medicine: '药品',
        tools: '工具',
        parts: '零件',
        fuel: '燃料',
        gathering: '采集',
        crafting: '制作',
        combat: '战斗',
        survival: '生存',
        research: '研究',
        predator: '野兽袭击',
        storm: '遭遇风暴',
        rockslide: '遭遇坍塌',
        radiation: '受到辐射',
        hostiles: '遭遇敌对人员',
        thirst: '消耗额外水资源',
        creatures: '遭遇奇怪的生物',
        ancientRelic: '古代遗物',
        techFragment: '科技碎片',
        advanced_parts: '高级零件',
        electronic_components: '电子元件',
        rare_herb: '稀有草药',
        crystal: '水晶',
        explorationCount: '探索次数',
      }
      return resourceNames[resourceKey] || resourceKey
    },
    // 检查是否需要更新天气
    checkWeatherChange() {
      const currentDay = this.gameTime.day
      const currentHour = this.gameTime.hour
      // 生成天气
      if (currentDay > this.weather.nextChangeDay ||
        (currentDay === this.weather.nextChangeDay &&
          currentHour >= this.weather.nextChangeHour)) {

        // 获取当前季节
        const day = this.gameTime.day
        const seasonLength = 30 // 每个季节30天
        const seasonIndex = Math.floor((day - 1) % (seasonLength * 4) / seasonLength)
        const seasons = ['spring', 'summer', 'autumn', 'winter']
        const currentSeason = seasons[seasonIndex]
        // 各季节天气概率
        const weatherProbabilities = {
          spring: {
            clear: 0.3,
            cloudy: 0.3,
            rainy: 0.25,
            foggy: 0.1,
            windy: 0.05
          },
          summer: {
            clear: 0.4,
            cloudy: 0.2,
            rainy: 0.15,
            hot: 0.15,
            storm: 0.1
          },
          autumn: {
            clear: 0.25,
            cloudy: 0.3,
            rainy: 0.2,
            foggy: 0.15,
            windy: 0.1
          },
          winter: {
            clear: 0.2,
            cloudy: 0.2,
            cold: 0.3,
            snow: 0.2,
            windy: 0.1
          }
        }
        // 获取当前季节的天气概率
        const probabilities = weatherProbabilities[currentSeason]
        // 随机选择天气
        let random = Math.random()
        let cumulativeProbability = 0
        let selectedWeather = 'clear' // 默认晴天
        for (const [weather, probability] of Object.entries(probabilities)) {
          cumulativeProbability += probability
          if (random <= cumulativeProbability) {
            selectedWeather = weather
            break
          }
        }
        // 更新天气状态
        const oldWeather = this.weather.current
        this.weather.current = selectedWeather
        // 设置天气持续时间（4-8小时）
        this.weather.duration = 4 + Math.floor(Math.random() * 5)
        // 更新下次天气变化时间
        let nextHour = this.gameTime.hour + this.weather.duration
        let nextDay = this.gameTime.day
        while (nextHour >= 24) {
          nextHour -= 24
          nextDay += 1
        }
        this.weather.nextChangeDay = nextDay
        this.weather.nextChangeHour = nextHour
        const weatherEffects = {
          clear: '视野良好，采集效率+10%',
          cloudy: '温度适宜，体力消耗-5%',
          rainy: '水资源收集+20%，移动速度-10%',
          foggy: '视野受限，探索效率-20%',
          windy: '体力消耗+10%，有机会发现特殊资源',
          hot: '水分消耗+30%，体力恢复-20%',
          cold: '食物消耗+30%，体力恢复-20%',
          snow: '移动速度-30%，采集效率-20%',
          storm: '无法外出，有触发灾害风险',
          heavyRain: '水资源收集+50%，采集效率-30%，有触发洪水风险'
        }
        // 只有当天气变化时才记录日志
        if (oldWeather !== selectedWeather) this.addToEventLog(`天气变为${this.getWeatherName()}，${weatherEffects[this.weather.current] || ''}`)
        // 重置天气效果
        this.weather.effects = {
          gatheringEfficiency: 1.0,
          energyConsumption: 1.0,
          waterConsumption: 1.0,
          foodConsumption: 1.0,
          explorationEfficiency: 1.0
        }
      }
    },
    // 获取天气名称
    getWeatherName() {
      const weatherNames = {
        clear: '晴朗',
        cloudy: '多云',
        rainy: '小雨',
        foggy: '雾天',
        windy: '大风',
        hot: '酷热',
        cold: '寒冷',
        snow: '降雪',
        storm: '风暴',
        heavyRain: '暴雨'
      }
      return weatherNames[this.weather.current] || '未知'
    },
    // 触发随机事件
    triggerRandomEvent() {
      // 基础事件
      const basicEvents = [
        {
          id: 'rain', name: '下雨了', effect: () => {
            this.addResource('water', 10)
            this.addToEventLog('下雨了，你收集了一些雨水')
          },
          weight: 10 // 权重，决定事件触发概率
        },
        {
          id: 'animal', name: '野生动物', effect: () => {
            if (this.newSkills.combat > 2) {
              this.addResource('food', 15)
              this.addToEventLog('你成功猎到了一只野兔，获得了食物')
            } else {
              this.addToEventLog('你看到一只野兔，但它跑得太快了')
            }
          },
          weight: 8
        },
        {
          id: 'stranger', name: '陌生人', effect: () => {
            this.addToEventLog('你遇到了一个陌生人，他给了你一些建议就离开了')
            this.addSkillExp('survival', 20)
          },
          weight: 6
        },
        {
          id: 'wild_fruits', name: '野果丰收', effect: () => {
            this.addResource('food', 8)
            this.addToEventLog('你发现了一片野果丛，收获了不少食物')
          },
          weight: 10
        },
        {
          id: 'herb_discovery', name: '草药发现', effect: () => {
            this.addResource('herb', 5)
            this.addToEventLog('你发现了一片罕见的草药，这对制作药品很有帮助')
          },
          weight: 7
        },
      ]
      // 危险事件
      const dangerEvents = [
        {
          id: 'storm', name: '暴风雨', effect: () => {
            // 检查是否有庇护所
            const hasShelter = this.buildings.some(b => b.id === 'shelter' && b.level >= 1)
            if (hasShelter) {
              this.addToEventLog('一场暴风雨来袭，但你的庇护所提供了良好的保护')
              this.player.health -= this.player.health * 0.05 // 仍有轻微影响
            } else {
              this.addToEventLog('一场暴风雨来袭，你被淋得浑身湿透，健康都受到了影响')
              this.player.health -= this.player.health * 0.1
            }
          },
          weight: 5,
          minDay: 3 // 最早在第3天触发
        },
        {
          id: 'illness', name: '疾病', effect: () => {
            if (this.resources.medicine > 0) {
              this.consumeResource('medicine', 1)
              this.addToEventLog('你感到身体不适，但幸好有药品治疗，很快就恢复了')
            } else {
              this.player.health -= this.player.health * 0.15
              this.player.energy -= this.player.energy * 0.2
              this.addToEventLog('你生病了，没有药品治疗，健康状况恶化')
            }
          },
          weight: 4,
          minDay: 5
        },
        {
          id: 'predator', name: '掠食者', effect: () => {
            if (this.newSkills.combat >= 3) {
              this.addToEventLog('一只野兽袭击了你，但你成功击退了它，还获得了一些食物')
              this.addResource('food', 20)
              this.addSkillExp('combat', 20)
            } else {
              this.player.health -= this.player.health * 0.2
              this.addToEventLog('一只野兽袭击了你，你勉强逃脱，但受了伤')
            }
          },
          weight: 3,
          minDay: 7
        },
      ]
      // 幸运事件
      const luckyEvents = [
        {
          id: 'abandoned_supplies', name: '废弃物资', effect: () => {
            this.addResource('food', 10)
            this.addResource('water', 10)
            this.addResource('medicine', 1)
            this.addToEventLog('你发现了一些废弃的物资，获得了食物、水和药品')
          },
          weight: 3,
          minDay: 4
        },
        {
          id: 'tech_discovery', name: '科技发现', effect: () => {
            this.addResource('techFragment', 2)
            this.addToEventLog('你发现了一些古老的科技碎片，这对研究很有帮助')
          },
          weight: 2,
          minDay: 10
        },
        {
          id: 'ancient_cache', name: '古代宝藏', effect: () => {
            this.addResource('ancientRelic', 1)
            this.addResource('metal', 15)
            this.addResource('parts', 3)
            this.addToEventLog('你发现了一个古代文明的宝藏，获得了珍贵的资源')
          },
          weight: 1,
          minDay: 15
        },
      ]
      // 根据游戏天数选择可用事件
      let availableEvents = [...basicEvents]
      if (this.gameTime.day >= 3) availableEvents = availableEvents.concat(dangerEvents.filter(e => this.gameTime.day >= (e.minDay || 0)))
      if (this.gameTime.day >= 4) availableEvents = availableEvents.concat(luckyEvents.filter(e => this.gameTime.day >= (e.minDay || 0)))
      // 计算总权重
      const totalWeight = availableEvents.reduce((sum, event) => sum + (event.weight || 1), 0)
      // 25%概率触发随机事件
      if (Math.random() < 0.25) {
        // 根据权重随机选择事件
        let randomWeight = Math.random() * totalWeight
        let selectedEvent = null
        for (const event of availableEvents) {
          randomWeight -= (event.weight || 1)
          if (randomWeight <= 0) {
            selectedEvent = event
            break
          }
        }
        if (selectedEvent) selectedEvent.effect()
      }
    },
    // 游戏结束
    gameOver() {
      this.gameState = 'gameover'
      this.saveGame()
      this.addToEventLog('你没能生存下来...')
    },
    // 添加事件日志
    addToEventLog(message) {
      const timestamp = `${this.gameTime.day}天 ${this.gameTime.hour}:${this.gameTime.minute}`
      this.eventLog.unshift({ timestamp, message })
      // 限制日志长度
      if (this.eventLog.length > 100) this.eventLog.pop()
    },
  },
})
