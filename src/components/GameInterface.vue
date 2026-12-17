<script setup>
import { ref, computed, watch, onMounted, onUnmounted } from 'vue'
import { useGameStore } from '../stores/gameStore'
import ResourcePanel from './ResourcePanel.vue'
import BuildingPanel from './BuildingPanel.vue'
import EventLog from './EventLog.vue'
import PlayerStatus from './PlayerStatus.vue'
import ResearchPanel from './ResearchPanel.vue'
import ActivityPanel from './ActivityPanel.vue'
import ExplorationPanel from './ExplorationPanel.vue'
import TimeControl from './TimeControl.vue'
import WeatherSystem from './WeatherSystem.vue'
import AchievementSystem from './AchievementSystem.vue'
import RandomEventSystem from './RandomEventSystem.vue'
import TradingSystem from './TradingSystem.vue'
import QuestSystem from './QuestSystem.vue'
import SkillTreeSystem from './SkillTreeSystem.vue'
import ModifierPanel from './ModifierPanel.vue'
import SaveManager from './SaveManager.vue'
import MobileStickyBar from './MobileStickyBar.vue'
import MobileTabBar from './MobileTabBar.vue'
import LogPanel from './LogPanel.vue'
import { ElMessage, ElMessageBox } from 'element-plus'

const gameStore = useGameStore()
const gameTimerId = ref(null)
const saveManagerRef = ref(null)

const gameState = computed(() => gameStore.gameState)

// 中央面板标签页（PC 与移动端 TabBar 共用）
const centerPanelTab = ref('activity')

// 布局识别：仅在页面载入时按浏览器 UA 判定一次（桌面 UA → PC 三栏，移动 UA → 竖屏）。
// 载入完成后不再随窗口尺寸/横竖屏变化而切换（切 UA 会触发页面刷新，届时重新识别）。
// 手动切换按钮可临时改变本次会话的布局；下次刷新仍以 UA 为准。
const isMobileUA = () => /Android|iPhone|iPad|iPod|Mobile|HarmonyOS|Windows Phone/i.test(navigator.userAgent)
const isMobile = ref(isMobileUA())

// 切换竖屏/PC 布局（true = 竖屏，false = PC 三栏），仅本次会话生效
const setLayoutMode = (mobile) => {
  isMobile.value = mobile
}

// 日志/设置/成就页信息已自包含，隐藏常驻全局事件日志卡片，避免重复与遮挡
const HIDE_EVENT_LOG_TABS = ['log', 'settings', 'achievements']
const showGlobalEventLog = computed(() => !HIDE_EVENT_LOG_TABS.includes(centerPanelTab.value))

// 打开存档抽屉（竖屏顶栏、横屏控制栏共用）
const openSaveDrawer = () => saveManagerRef.value?.openDrawer?.()

// 竖屏设置页可选的时间流速档位
const mobileSpeedOptions = [1, 2, 5, 10, 20]

// 获取指南（主动操作 → 物资途径），静态整理，两端设置页共用一个浮窗
const helpVisible = ref(false)
const helpDialogWidth = computed(() => isMobile.value ? '92vw' : '640px')
const guideGroups = [
  {
    title: '🔨 采集（活动页 · 采集）',
    items: [
      '🍖 食物、💧 水、🪵 木材、🪨 石头、🌿 草药、🔩 金属：通过对应的采集活动直接获得',
      '🌿 稀有草药：采集草药时有几率额外获得（受采集技能影响）',
    ],
  },
  {
    title: '🛠️ 制作（活动页 · 制作）',
    items: [
      '🔧 工具、💊 药品、🛢️ 燃料：由基础制作配方获得',
      '⚙️ 零件 → 🔩 高级零件 → 📱 电子元件：逐级制作，需先研究对应科技（冶金 / 高级工具）',
    ],
  },
  {
    title: '🗺️ 探索（探索页，按生存/战斗等级解锁区域）',
    items: [
      '🌲 森林：木材、草药、食物',
      '⛰️ 丘陵：石头、金属',
      '🏚️ 废墟：金属、零件、💾 科技碎片、🏺 古代遗物',
      '🕳️ 洞穴：石头、金属、💎 水晶',
      '🏜️ 荒漠：金属、零件、科技碎片、古代遗物',
    ],
  },
  {
    title: '🛒 交易（交易页，商人定期出现）',
    items: [
      '🧙 流浪商人：稀有草药、高级零件、古代遗物',
      '👨‍🌾 定居点商人：大量食物 / 水、药品',
      '🧚 精灵：科技碎片、水晶',
    ],
  },
]
const guideAutoTip = '💡 提示：食物、水、木材、石头、金属、草药、药品、工具、零件、燃料在建造对应建筑后也会每日自动产出，可在「日志」页的物资变化速率卡片中查看。'

// 时间流速只影响时钟/生存消耗等，不改动主动操作倍速
const setTimeScale = (value) => {
	gameStore.gameTime.timeScale = value
}

// 休息到点检查节流：每累计 5 游戏分钟检查一次（按游戏分钟计，与倍速无关）
// 小鼾满60分钟/睡眠到6点会及时醒；整点结算（hourlyUpdate）再做一次兜底检查
const REST_CHECK_INTERVAL = 5
let restCheckAcc = 0

// 推进游戏时间
const advanceTime = (minutes) => {
	gameStore.gameTime.minute += minutes
	restCheckAcc += minutes
	if (restCheckAcc >= REST_CHECK_INTERVAL) {
		restCheckAcc = 0
		gameStore.autoEndRestIfNeeded()
	}
	// 处理时间进位
	while (gameStore.gameTime.minute >= 60) {
		gameStore.gameTime.minute -= 60
		gameStore.gameTime.hour += 1
		// 每小时消耗水和食物
		hourlyUpdate()
	}
	while (gameStore.gameTime.hour >= 24) {
		gameStore.gameTime.hour -= 24
		gameStore.gameTime.day += 1
		gameStore.player.days += 1
		gameStore.eventTriggered = false
		// 每日更新
		dailyUpdate()
	}
}

// 计算季节对建筑效果的影响
const calculateSeasonBuildingMultiplier = () => {
	const day = gameStore.gameTime.day
	const seasonLength = gameStore.season.seasonLength
	const seasonIndex = Math.floor((day - 1) % (seasonLength * 4) / seasonLength)
	// 季节对建筑效果的影响
	const seasonMultipliers = [
		// 春季 - 适中
		{ energy: 1.1, health: 1.1, production: 1.2 },
		// 夏季 - 体力消耗高，生产高
		{ energy: 0.9, health: 1.0, production: 1.3 },
		// 秋季 - 生产最高
		{ energy: 1.0, health: 1.0, production: 1.4 },
		// 冬季 - 各方面都受限
		{ energy: 0.8, health: 0.9, production: 0.7 }
	]
	return seasonMultipliers[seasonIndex]
}

// 应用建筑的小时效果
const applyBuildingEffectsHourly = () => {
	// 计算季节对建筑效果的影响
	const seasonMultiplier = calculateSeasonBuildingMultiplier()
	// 获取天气对建筑生产的影响
	const weatherMultiplier = getWeatherBuildingMultiplier()
	// 遍历所有建筑
	for (const building of gameStore.buildings) {
		if (!building.effects) continue
		// 应用每日资源生产（考虑季节和天气影响）
		if (building.effects.foodPerDay) {
			const amount = Math.ceil(building.effects.foodPerDay * seasonMultiplier.production * weatherMultiplier.production)
			gameStore.addResource('food', amount)
			gameStore.addToEventLog(`${building.name}提供了${amount}单位食物`)
		}
		if (building.effects.waterPerDay) {
			const amount = Math.ceil(building.effects.waterPerDay * weatherMultiplier.waterCollection)
			gameStore.addResource('water', amount)
			gameStore.addToEventLog(`${building.name}提供了${amount}单位水`)
		}
		// 应用体力恢复效果（考虑季节影响）
		if (building.effects.energyRecovery) {
			const recovery = building.effects.energyRecovery * seasonMultiplier.energy
			gameStore.player.energy = Math.min(gameStore.player.energy + recovery, gameStore.player.maxEnergy)
		}
		// 应用健康恢复效果
		if (building.effects.healthRecovery) {
			const recovery = building.effects.healthRecovery * seasonMultiplier.health
			gameStore.player.health = Math.min(gameStore.player.health + recovery, gameStore.player.maxHealth)
		}
	}
}

// 获取天气对建筑效果的影响
const getWeatherBuildingMultiplier = () => {
	// 不同天气对建筑效果的影响
	const weatherEffects = {
		clear: { production: 1.2, waterCollection: 0.8, protection: 1.0 },
		cloudy: { production: 1.0, waterCollection: 1.0, protection: 1.0 },
		rainy: { production: 0.9, waterCollection: 1.5, protection: 0.9 },
		foggy: { production: 0.8, waterCollection: 1.0, protection: 0.8 },
		windy: { production: 0.9, waterCollection: 1.2, protection: 0.7 },
		hot: { production: 0.8, waterCollection: 0.5, protection: 0.8 },
		cold: { production: 0.7, waterCollection: 0.7, protection: 0.7 },
		snow: { production: 0.6, waterCollection: 0.6, protection: 0.6 },
		storm: { production: 0.5, waterCollection: 1.8, protection: 0.5 },
		heavyRain: { production: 0.7, waterCollection: 2.0, protection: 0.7 }
	}
	return weatherEffects[gameStore.weather.current] || { production: 1.0, waterCollection: 1.0, protection: 1.0 }
}

// 应用建筑效果(每天)
const applyBuildingEffectsDay = () => {
	// 获取季节对建筑生产的影响
	const seasonMultiplier = calculateSeasonBuildingMultiplier()
	// 遍历所有建筑
	for (const building of gameStore.buildings) {
		if (!building.effects) continue
		// 应用其他资源生产
		if (building.effects.woodPerDay) {
			const amount = Math.ceil(building.effects.woodPerDay * seasonMultiplier.production)
			gameStore.addResource('wood', amount)
			gameStore.addToEventLog(`${building.name}提供了${amount}单位木材`)
		}
		if (building.effects.stonePerDay) {
			const amount = Math.ceil(building.effects.stonePerDay * seasonMultiplier.production)
			gameStore.addResource('stone', amount)
			gameStore.addToEventLog(`${building.name}提供了${amount}单位石头`)
		}
		if (building.effects.metalPerDay) {
			const amount = Math.ceil(building.effects.metalPerDay * seasonMultiplier.production)
			gameStore.addResource('metal', amount)
			gameStore.addToEventLog(`${building.name}提供了${amount}单位金属`)
		}
		if (building.effects.herbPerDay) {
			const amount = Math.ceil(building.effects.herbPerDay * seasonMultiplier.production)
			gameStore.addResource('herb', amount)
			gameStore.addToEventLog(`${building.name}提供了${amount}单位草药`)
		}
		// 高级资源生产
		if (building.effects.medicinePerDay) {
			gameStore.addResource('medicine', building.effects.medicinePerDay)
			gameStore.addToEventLog(`${building.name}提供了${building.effects.medicinePerDay}单位药品`)
		}
		if (building.effects.toolsPerDay) {
			gameStore.addResource('tools', building.effects.toolsPerDay)
			gameStore.addToEventLog(`${building.name}提供了${building.effects.toolsPerDay}单位工具`)
		}
		if (building.effects.partsPerDay) {
			gameStore.addResource('parts', building.effects.partsPerDay)
			gameStore.addToEventLog(`${building.name}提供了${building.effects.partsPerDay}单位零件`)
		}
		if (building.effects.fuelPerDay) {
			gameStore.addResource('fuel', building.effects.fuelPerDay)
			gameStore.addToEventLog(`${building.name}提供了${building.effects.fuelPerDay}单位燃料`)
		}
	}
}

// 更新季节效果
const updateSeasonEffects = (seasonKey) => {
	const seasonEffects = {
		spring: {
			foodGrowthRate: 1.2,
			herbGrowthRate: 1.3,
			energyConsumption: 0.9,
			waterConsumption: 1.0
		},
		summer: {
			foodGrowthRate: 1.0,
			herbGrowthRate: 0.8,
			energyConsumption: 1.2,
			waterConsumption: 1.3
		},
		autumn: {
			foodGrowthRate: 1.4,
			herbGrowthRate: 0.7,
			energyConsumption: 1.0,
			waterConsumption: 0.9
		},
		winter: {
			foodGrowthRate: 0.6,
			herbGrowthRate: 0.4,
			energyConsumption: 1.3,
			waterConsumption: 0.8
		}
	}
	gameStore.season.effects = seasonEffects[seasonKey]
}

// 应用季节性效果
const applySeasonalEffects = () => {
	const day = gameStore.gameTime.day
	const seasonLength = gameStore.season.seasonLength
	const seasonIndex = Math.floor((day - 1) % (seasonLength * 4) / seasonLength)
	const seasonKeys = ['spring', 'summer', 'autumn', 'winter']
	const currentSeasonKey = seasonKeys[seasonIndex]
	// 更新季节效果
	updateSeasonEffects(currentSeasonKey)
	// 根据季节应用不同效果
	switch (seasonIndex) {
		case 0: // 春季
			// 植物生长旺盛
			if (Math.random() < 0.3 * gameStore.season.effects.foodGrowthRate) {
				const foodAmount = Math.floor(Math.random() * 3) + 1
				gameStore.addResource('food', foodAmount)
				gameStore.addToEventLog(`春季植物生长旺盛，你额外获得了${foodAmount}单位食物`)
			}
			if (Math.random() < 0.4 * gameStore.season.effects.herbGrowthRate) {
				const herbAmount = Math.floor(Math.random() * 2) + 1
				gameStore.addResource('herb', herbAmount)
				gameStore.addToEventLog(`春季草药生长旺盛，你额外获得了${herbAmount}单位草药`)
			}
			break
		case 1: // 夏季
			// 高温导致水分消耗增加
			if (Math.random() < 0.3 * gameStore.season.effects.waterConsumption) {
				gameStore.consumeResource('water', 1)
				gameStore.addToEventLog('夏季高温导致额外的水分消耗')
			}
			// 夏季可能发现特殊资源
			if (Math.random() < 0.15) {
				const randomResource = ['metal', 'stone', 'fuel'][Math.floor(Math.random() * 3)]
				const amount = Math.floor(Math.random() * 2) + 1
				gameStore.addResource(randomResource, amount)
				gameStore.addToEventLog(`在炎热的夏季，你发现了${amount}单位${gameStore.getResourceName(randomResource)}`)
			}
			break
		case 2: // 秋季
			// 收获季节
			if (Math.random() < 0.3 * gameStore.season.effects.foodGrowthRate) {
				const foodAmount = Math.floor(Math.random() * 4) + 2
				gameStore.addResource('food', foodAmount)
				gameStore.addToEventLog(`秋季是收获的季节，你额外获得了${foodAmount}单位食物`)
			}
			// 秋季可能找到额外的木材
			if (Math.random() < 0.2) {
				const woodAmount = Math.floor(Math.random() * 3) + 2
				gameStore.addResource('wood', woodAmount)
				gameStore.addToEventLog(`秋季落叶，你收集了${woodAmount}单位额外的木材`)
			}
			break
		case 3: // 冬季
			// 寒冷导致食物消耗增加
			if (Math.random() < 0.3 * gameStore.season.effects.energyConsumption) {
				gameStore.consumeResource('food', 1)
				gameStore.addToEventLog('冬季寒冷导致额外的食物消耗')
			}
			// 冬季健康状态可能下降
			if (Math.random() < 0.2 && gameStore.player.health > 10) {
				gameStore.player.health -= 2
				gameStore.addToEventLog('漫长的冬季让你感到有些压抑')
			}
			break
	}
	// 季节变化检测
	checkSeasonChange(day, seasonLength, seasonIndex)
}

// 检查季节变化
const checkSeasonChange = (day, seasonLength, currentSeasonIndex) => {
	// 计算前一天的季节索引
	const previousDay = day - 1
	if (previousDay < 1) return // 游戏第一天，不检查
	const previousSeasonIndex = Math.floor((previousDay - 1) % (seasonLength * 4) / seasonLength)
	// 如果季节发生变化
	if (previousSeasonIndex !== currentSeasonIndex) {
		const seasonNames = ['春季', '夏季', '秋季', '冬季']
		gameStore.addToEventLog(`季节已变为${seasonNames[currentSeasonIndex]}`)
		// 季节变化特殊事件
		triggerSeasonChangeEvent(currentSeasonIndex)
	}
}

// 季节变化特殊事件
const triggerSeasonChangeEvent = (seasonIndex) => {
	// 根据季节触发不同的特殊事件
	switch (seasonIndex) {
		case 0: // 春季开始
			if (Math.random() < 0.4) {
				const herbAmount = Math.floor(Math.random() * 5) + 3
				gameStore.addResource('herb', herbAmount)
				gameStore.addToEventLog(`春季到来，你发现了${herbAmount}单位新鲜草药`)
			}
			break
		case 1: // 夏季开始
			if (Math.random() < 0.4) {
				const waterAmount = Math.floor(Math.random() * 5) + 3
				gameStore.addResource('water', waterAmount)
				gameStore.addToEventLog(`夏季雷雨增多，你收集了${waterAmount}单位额外的水`)
			}
			break
		case 2: // 秋季开始
			if (Math.random() < 0.4) {
				const foodAmount = Math.floor(Math.random() * 8) + 5
				gameStore.addResource('food', foodAmount)
				gameStore.addToEventLog(`秋季丰收，你获得了${foodAmount}单位额外的食物`)
			}
			break
		case 3: // 冬季开始
			if (Math.random() < 0.4) {
				const fuelAmount = Math.floor(Math.random() * 3) + 2
				gameStore.addResource('fuel', fuelAmount)
				gameStore.addToEventLog(`冬季来临，你准备了${fuelAmount}单位额外的燃料`)
			}
			break
	}
}

// 每日更新
const dailyUpdate = () => {
	// 随机事件
	gameStore.triggerRandomEvent()
	// 季节性资源自然恢复
	applySeasonalEffects()
	// 应用建筑效果(每天)
	applyBuildingEffectsDay()
	// 检查是否需要更新天气
	gameStore.checkWeatherChange()
	// 更新成就系统的健康天数计数
	if (gameStore.player.health >= (gameStore.player.health * 0.9)) {
		gameStore.achievements.healthyDays += 1
	} else {
		gameStore.achievements.healthyDays = 0 // 重置连续健康天数
	}
	if (gameStore.availableMerchants().length) {
		gameStore.addToEventLog(`今天有商人出现`)
	}
	gameStore.addToEventLog(`第${gameStore.gameTime.day}天开始了`)
	// 自动保存
	if (gameStore.settings.autoSave) gameStore.saveGame()
}

// 每小时更新
const hourlyUpdate = () => {
	// 到点自动结束休息：睡眠到 6 点起床、小鼾满 60 游戏分钟醒
	gameStore.autoEndRestIfNeeded()
	// 应用天气效果
	applyWeatherEffects()
	// 休息模式：'sleep' 睡眠（夜间+庇护所）| 'nap' 小鼾（随时）| 'none'
	const restMode = gameStore.resting ? gameStore.restMode : 'none'
	const isSleep = restMode === 'sleep'
	const isNap = restMode === 'nap'
	const factor = gameStore.shelterRecoveryFactor // 庇护所等级系数 1/2/3/5/10
	// 消耗基本资源（考虑天气、技能和休息影响）
	let waterConsumptionRate = 1 * gameStore.weather.effects.waterConsumption
	let foodConsumptionRate = 1 * gameStore.weather.effects.foodConsumption
	// 应用技能效果 - 水和食物消耗减少
	if (gameStore.skillTreeEffects.waterConsumption < 0) waterConsumptionRate *= (1 + gameStore.skillTreeEffects.waterConsumption)
	if (gameStore.skillTreeEffects.foodConsumption < 0) foodConsumptionRate *= (1 + gameStore.skillTreeEffects.foodConsumption)
	// 睡眠：暂停食物和水消耗；小鼾：小幅减少（×0.85）
	if (isSleep) {
		waterConsumptionRate = 0
		foodConsumptionRate = 0
	} else if (isNap) {
		waterConsumptionRate *= 0.85
		foodConsumptionRate *= 0.85
	}
	const waterConsumption = isSleep ? 0 : Math.max(1, Math.ceil(waterConsumptionRate))
	const foodConsumption = isSleep ? 0 : Math.max(1, Math.ceil(foodConsumptionRate))
	if (waterConsumption > 0) gameStore.consumeResource('water', waterConsumption)
	if (foodConsumption > 0) gameStore.consumeResource('food', foodConsumption)
	// 应用建筑的小时效果
	applyBuildingEffectsHourly()
	// ===== 体力恢复 =====
	let energyGain = 0
	if (isSleep) {
		// 睡眠：大幅恢复 +6/h × 庇护所系数
		energyGain = 6 * factor
	} else if (isNap) {
		// 小鼾：小幅恢复 +2/h × 庇护所系数
		energyGain = 2 * factor
	} else {
		// 非休息：按时间段自然恢复
		energyGain = gameStore.player.maxEnergy * (gameStore.gameTime.hour >= 22 || gameStore.gameTime.hour <= 6 ? 0.05 : 0.01)
	}
	// 极端天气降低休息恢复效率
	if ((isSleep || isNap) && (gameStore.weather.current === 'hot' || gameStore.weather.current === 'cold')) energyGain *= 0.8
	const energyBefore = gameStore.player.energy
	gameStore.player.energy = Math.min(gameStore.player.energy + energyGain, gameStore.player.maxEnergy)
	// 技能健康恢复
	const healthBefore = gameStore.player.health
	if (gameStore.skillTreeEffects.healthRecovery > 0) {
		const healthRecovery = Math.floor(gameStore.player.maxHealth * 0.01 * gameStore.skillTreeEffects.healthRecovery)
		gameStore.player.health = Math.min(gameStore.player.health + healthRecovery, gameStore.player.maxHealth)
	}
	// 睡眠：额外恢复健康 +1/h × 庇护所系数
	if (isSleep) {
		gameStore.player.health = Math.min(gameStore.player.health + 1 * factor, gameStore.player.maxHealth)
	}
	// 休息期间累计实际恢复量（含封顶后的真实增量），供结束日志显示
	if (isSleep || isNap) {
		gameStore.restEnergyGained = (gameStore.restEnergyGained || 0) + Math.max(0, gameStore.player.energy - energyBefore)
		gameStore.restHealthGained = (gameStore.restHealthGained || 0) + Math.max(0, gameStore.player.health - healthBefore)
	}
	// 缺食缺水的健康惩罚：睡眠时暂停（睡觉不代表饥饿/口渴恶化）
	if (!isSleep && (gameStore.resources.food == 0 || gameStore.resources.water == 0)) {
		let healthPenalty = 0.05
		if (['hot', 'cold', 'storm'].includes(gameStore.weather.current)) {
			healthPenalty = 0.08
			gameStore.addToEventLog(`在${gameStore.getWeatherName()}天气下，缺乏基本资源使你的健康迅速恶化！`)
		} else {
			gameStore.addToEventLog('你感到饥饿和口渴，健康下降了')
		}
		gameStore.player.health -= gameStore.player.maxHealth * healthPenalty
		gameStore.player.energy -= gameStore.player.maxEnergy * healthPenalty
	}
	// 检查游戏结束条件
	if (gameStore.player.health <= 0) gameStore.gameOver()
}

// 应用天气效果
const applyWeatherEffects = () => {
	// 根据当前天气应用不同效果
	switch (gameStore.weather.current) {
		case 'clear':
			gameStore.weather.effects.gatheringEfficiency = 1.1 // 采集效率+10%
			break
		case 'cloudy':
			gameStore.weather.effects.energyConsumption = 0.95 // 体力消耗-5%
			break
		case 'rainy':
			// 下雨时随机增加水资源
			if (Math.random() < 0.2) {
				const lossAmount = Math.floor(gameStore.resources.water * 0.2)
				gameStore.addResource('water', lossAmount)
			}
			break
		case 'heavyRain':
			// 暴雨时更多水资源，但有洪水风险
			if (Math.random() < 0.4) {
				const waterAmount = Math.floor(gameStore.resources.water * 0.4)
				gameStore.addResource('water', waterAmount)
			}
			// 洪水风险
			if (Math.random() < 0.05) {
				// 随机损失资源
				const resources = ['food', 'wood', 'herb']
				const randomResource = resources[Math.floor(Math.random() * resources.length)]
				const lossAmount = Math.floor(gameStore.resources[randomResource] * 0.05)
				gameStore.consumeResource(randomResource, lossAmount)
				gameStore.addToEventLog(`暴雨引发了洪水，你损失了${lossAmount}%单位的${gameStore.getResourceName(randomResource)}！`)

			}
			gameStore.weather.effects.gatheringEfficiency = 0.7 // 采集效率-30%
			// 极端天气成就跟踪
			gameStore.achievements.extremeWeatherSurvived = true
			break
		case 'foggy':
			gameStore.weather.effects.explorationEfficiency = 0.8 // 探索效率-20%
			break
		case 'windy':
			gameStore.weather.effects.energyConsumption = 1.1 // 体力消耗+10%
			// 有机会发现特殊资源
			if (Math.random() < 0.1) {
				const specialResources = ['metal', 'parts', 'techFragment']
				const randomResource = specialResources[Math.floor(Math.random() * specialResources.length)]
				gameStore.addResource(randomResource, 1)
				gameStore.addToEventLog(`大风带来了一些特殊资源，你获得了1单位${gameStore.getResourceName(randomResource)}！`)
			}
			break
		case 'hot':
			gameStore.weather.effects.waterConsumption = 1.3 // 水分消耗+30%
			// 有中暑风险
			if (Math.random() < 0.1 && gameStore.resources.water < 5) {
				gameStore.player.health -= gameStore.player.maxHealth * 0.05
				gameStore.addToEventLog('酷热天气导致你中暑，健康下降了！')
			}
			// 极端天气成就跟踪
			gameStore.achievements.extremeWeatherSurvived = true
			break
		case 'cold':
			gameStore.weather.effects.foodConsumption = 1.3 // 食物消耗+30%
			// 有冻伤风险
			if (Math.random() < 0.1 && gameStore.resources.food < 5) {
				gameStore.player.health -= gameStore.player.maxHealth * 0.05
				gameStore.addToEventLog('寒冷天气导致你受冻，健康下降了！')
			}
			// 极端天气成就跟踪
			gameStore.achievements.extremeWeatherSurvived = true
			break
		case 'snow':
			gameStore.weather.effects.gatheringEfficiency = 0.8 // 采集效率-20%
			gameStore.weather.effects.foodConsumption = 1.2 // 食物消耗+20%
			break
		case 'storm':
			// 风暴天气有灾害风险

			// 应用技能中的天气抵抗效果
			if (gameStore.skillTreeEffects.weatherResistance > 0) {
				// 减轻负面天气效果
				const resistance = gameStore.skillTreeEffects.weatherResistance
				// 只有当天气效果是负面的时候才应用抵抗
				if (gameStore.weather.effects.gatheringEfficiency < 1.0) {
					gameStore.weather.effects.gatheringEfficiency = Math.min(1.0,
						gameStore.weather.effects.gatheringEfficiency * (1 + resistance))
				}
				if (gameStore.weather.effects.energyConsumption > 1.0) {
					gameStore.weather.effects.energyConsumption = Math.max(1.0,
						gameStore.weather.effects.energyConsumption / (1 + resistance))
				}
				if (gameStore.weather.effects.waterConsumption > 1.0) {
					gameStore.weather.effects.waterConsumption = Math.max(1.0,
						gameStore.weather.effects.waterConsumption / (1 + resistance))
				}
				if (gameStore.weather.effects.foodConsumption > 1.0) {
					gameStore.weather.effects.foodConsumption = Math.max(1.0,
						gameStore.weather.effects.foodConsumption / (1 + resistance))
				}
				if (gameStore.weather.effects.explorationEfficiency < 1.0) {
					gameStore.weather.effects.explorationEfficiency = Math.min(1.0,
						gameStore.weather.effects.explorationEfficiency * (1 + resistance))
				}
			}
			if (Math.random() < 0.2) {
				// 检查是否有庇护所
				const hasShelter = gameStore.buildings.some(b => b.id === 'shelter' && b.level >= 1)
				if (hasShelter) {
					gameStore.addToEventLog('风暴肆虐，但你的庇护所提供了保护。')
					gameStore.player.health -= gameStore.player.maxHealth * 0.05 // 仍有轻微影响
				} else {
					gameStore.addToEventLog('风暴肆虐，你的健康都受到了严重影响！')
					gameStore.player.health -= gameStore.player.maxHealth * 0.1
					// 随机损失资源
					const resources = ['food', 'water', 'wood', 'herb']
					for (let i = 0; i < 2; i++) {
						const randomResource = resources[Math.floor(Math.random() * resources.length)]
						const lossAmount = Math.floor(gameStore.resources[randomResource] * 0.05)
						gameStore.consumeResource(randomResource, lossAmount)
						gameStore.addToEventLog(`风暴肆虐，你损失了${lossAmount}%单位的${gameStore.getResourceName(randomResource)}！`)
					}
				}
			}
			// 极端天气成就跟踪
			gameStore.achievements.extremeWeatherSurvived = true
			break
	}
}

// 开始游戏时间循环
const startGameTimer = () => {
	if (gameTimerId.value) return
	gameTimerId.value = setInterval(() => {
		// 每秒推进游戏时间
		if (gameState.value === 'playing') advanceTime(gameStore.clockSpeed)
	}, 1000)
}

// 初始化游戏：优先恢复 auto 档，其次提示迁移旧存档，最后开新档
const initGame = async () => {
	const loaded = await gameStore.loadGame()
	// 兼容旧存档中持久化的布局选择，布局改为自动识别
	if (gameStore.settings && 'layoutMobile' in gameStore.settings) delete gameStore.settings.layoutMobile
	if (loaded) {
		ElMessage.success('已恢复上次进度')
	} else if (gameStore.hasLegacySave()) {
		gameStore.initGame()
		ElMessage.info('已开始新游戏，检测到旧版存档')
		saveManagerRef.value?.openLegacyDialog()
	} else {
		gameStore.initGame()
		ElMessage.success('新游戏已开始')
	}
	startGameTimer()
}

// 重新开始游戏（只重置当前对局，不删除已保存的档位）
const restartGame = () => {
	ElMessageBox.confirm('确定要重新开始当前对局吗？已保存的档位不会被删除。', '提示', {
		type: 'warning',
		distinguishCancelAndClose: true,
		confirmButtonText: '确定',
		cancelButtonText: '不确定',
	}).then(() => {
		gameStore.initGame()
		ElMessage.success('游戏已重新开始')
		startGameTimer()
	}).catch(() => { })
}

// 暂停/继续游戏
const togglePause = () => {
	// 所有活动队列统计
	const activeQueues = gameStore.currentActivities.length + gameStore.pendingActivities.length +
		gameStore.researchActivities.length + gameStore.pendingResearchActivities.length +
		gameStore.explorationActivities.length + gameStore.pendingExplorationActivities.length +
		gameStore.buildingActivities.length + gameStore.pendingBuildingActivities.length +
		gameStore.skillActivities.length + gameStore.pendingSkillActivities.length
	if (gameStore.gameState === 'playing') {
		if (activeQueues) {
			ElMessage.warning('活动队列正在进行中, 无法暂停游戏')
			return
		}
		gameStore.gameState = 'paused'
		ElMessage.info('游戏已暂停')
	} else if (gameStore.gameState === 'paused') {
		gameStore.gameState = 'playing'
		ElMessage.info('游戏已继续')
	}
}

// 主题：默认跟随系统，手动切换后锁定（themeManual），可在设置页恢复跟随系统
const colorScheme = window.matchMedia('(prefers-color-scheme: dark)')
const applyDarkMode = (dark) => {
	gameStore.settings.darkMode = dark
	document.documentElement.classList.toggle('dark', dark)
}
const onColorSchemeChange = (event) => {
	// 用户手动锁定主题后不再跟随系统变化
	if (gameStore.settings.themeManual) return
	applyDarkMode(event.matches)
}
// mode: 'system' | 'light' | 'dark'
const setTheme = (mode) => {
	if (mode === 'system') {
		gameStore.settings.themeManual = false
		applyDarkMode(colorScheme.matches)
	} else {
		gameStore.settings.themeManual = true
		applyDarkMode(mode === 'dark')
	}
	gameStore.saveGame()
}
// 标题栏一键切换日/夜
const toggleTheme = () => {
	const nextDark = !gameStore.settings.darkMode
	setTheme(nextDark ? 'dark' : 'light')
}
const themeIcon = computed(() => gameStore.settings.darkMode ? '☀️' : '🌙')

// 读档会异步改写 darkMode，watch 保证 DOM 主题类始终与 store 同步
watch(() => gameStore.settings.darkMode, (dark) => {
	document.documentElement.classList.toggle('dark', !!dark)
})

// 页面卸载前尽量把待写入的自动存档刷到服务端
const handleBeforeUnload = () => {
	gameStore.flushSave()
}

// 组件挂载时
onMounted(() => {
	// 手动锁定主题时沿用存档值；否则跟随系统
	if (gameStore.settings.themeManual) applyDarkMode(!!gameStore.settings.darkMode)
	else applyDarkMode(colorScheme.matches)
	colorScheme.addEventListener('change', onColorSchemeChange)
	initGame()
	// 加载存档后校验休息状态（睡眠到6点、小鼾满1小时自动醒）
	gameStore.autoEndRestIfNeeded()
	window.addEventListener('beforeunload', handleBeforeUnload)
})

// 组件卸载时清除定时器
onUnmounted(() => {
	if (gameTimerId.value) clearInterval(gameTimerId.value)
	colorScheme.removeEventListener('change', onColorSchemeChange)
	window.removeEventListener('beforeunload', handleBeforeUnload)
})
</script>

<template>
	<div class="game-container" :class="{ 'mobile-layout': isMobile }">

		<!-- ========== 移动端（v6 设计稿） ========== -->
		<template v-if="isMobile">
			<MobileStickyBar @save="openSaveDrawer" @layout="setLayoutMode" />
			<!-- 竖屏也需挂载随机事件组件：跨天触发与事件弹窗都依赖它 -->
			<RandomEventSystem />
			<div class="mobile-scroll">
				<div class="panel mob-event-log" v-if="showGlobalEventLog">
					<div class="panel-head">📜 事件日志</div>
					<EventLog />
				</div>
				<div class="panel mob-tab-panel" v-if="centerPanelTab === 'activity'">
					<div class="panel-head">🔨 活动 · 采集</div>
					<ActivityPanel />
				</div>
				<div class="panel mob-tab-panel" v-else-if="centerPanelTab === 'building'">
					<div class="panel-head">🏗️ 建筑</div>
					<BuildingPanel />
				</div>
				<div class="panel mob-tab-panel" v-else-if="centerPanelTab === 'research'">
					<div class="panel-head">🔬 研究</div>
					<ResearchPanel />
				</div>
				<div class="panel mob-tab-panel" v-else-if="centerPanelTab === 'exploration'">
					<div class="panel-head">🗺️ 探索</div>
					<ExplorationPanel />
				</div>
				<div class="panel mob-tab-panel" v-else-if="centerPanelTab === 'trading'">
					<div class="panel-head">🛒 交易</div>
					<TradingSystem :key="'m-trading'" />
				</div>
				<div class="panel mob-tab-panel" v-else-if="centerPanelTab === 'quests'">
					<div class="panel-head">🎯 任务</div>
					<QuestSystem />
				</div>
				<div class="panel mob-tab-panel" v-else-if="centerPanelTab === 'skilltree'">
					<div class="panel-head">📖 技能</div>
					<SkillTreeSystem />
				</div>
				<div class="panel mob-tab-panel" v-else-if="centerPanelTab === 'achievements'">
					<div class="panel-head">🏆 成就</div>
					<AchievementSystem />
				</div>
				<div class="panel mob-tab-panel" v-else-if="centerPanelTab === 'settings'">
					<div class="panel-head">⚙️ 设置</div>
					<div class="settings-modules">
						<section class="settings-module">
							<div class="settings-module-title">💾 存档管理</div>
							<div class="settings-module-body">
								<div class="settings-row">当前档位：<strong>{{ gameStore.currentSlot }}</strong></div>
								<div class="settings-row">
									<el-button size="small" type="primary" @click="openSaveDrawer">📂 存档 / 读档</el-button>
									<el-button size="small" type="warning" @click="restartGame">🗑️ 重开当前对局</el-button>
								</div>
							</div>
						</section>
						<section class="settings-module">
							<div class="settings-module-title">🎨 显示主题</div>
							<div class="settings-module-body">
								<div class="settings-row">
									<el-radio-group :model-value="gameStore.settings.themeManual ? (gameStore.settings.darkMode ? 'dark' : 'light') : 'system'" size="small" @change="setTheme">
										<el-radio-button value="system">跟随系统</el-radio-button>
										<el-radio-button value="light">☀️ 日间</el-radio-button>
										<el-radio-button value="dark">🌙 夜间</el-radio-button>
									</el-radio-group>
								</div>
							</div>
						</section>
						<section class="settings-module">
							<div class="settings-module-title">🎮 时间流速</div>
							<div class="settings-module-body">
								<div class="settings-row">
									<span>时钟 / 生存消耗速度：</span>
									<el-select :model-value="gameStore.gameTime.timeScale" size="small" style="width:130px" @change="setTimeScale">
										<el-option v-for="n in mobileSpeedOptions" :key="n" :label="`×${n} 倍速`" :value="n" />
									</el-select>
								</div>
								<div class="settings-hint">仅影响时钟、生存消耗与天气事件；主动操作倍速请在修改器中调整。</div>
							</div>
						</section>
						<section class="settings-module">
							<div class="settings-module-title">📱 界面布局</div>
							<div class="settings-module-body">
								<div class="settings-row">
									<el-button size="small" @click="setLayoutMode(!isMobile)">{{ isMobile ? '切换为 PC 三栏布局' : '切换为竖屏布局' }}</el-button>
									<span class="settings-hint">下次刷新按浏览器类型自动识别</span>
								</div>
							</div>
						</section>
						<section class="settings-module">
							<div class="settings-module-title">❓ 帮助</div>
							<div class="settings-module-body">
								<div class="settings-row">
									<el-button size="small" type="info" plain @click="helpVisible = true">📖 物资获取指南</el-button>
									<span class="settings-hint">查看各物资的主动获取途径</span>
								</div>
							</div>
						</section>
					</div>
				</div>
				<div class="panel mob-tab-panel" v-else-if="centerPanelTab === 'log'">
					<div class="panel-head">📜 日志</div>
					<LogPanel />
				</div>
			</div>
			<MobileTabBar v-model="centerPanelTab" />
			<!-- 修改器保持原有浮窗模式 -->
			<ModifierPanel mobile />
			<SaveManager ref="saveManagerRef" />
		</template>

		<!-- ========== PC 端（保持原三栏） ========== -->
		<template v-else>
			<!-- 控制栏传送到标题栏右侧 -->
			<Teleport to="#app-header-actions">
				<div class="header-controls">
					<button class="header-icon-btn" title="删除数据" aria-label="删除数据" :disabled="gameState !== 'playing'" @click="restartGame">🗑️</button>
					<button class="header-icon-btn" :title="gameState === 'playing' ? '暂停游戏' : '继续游戏'" :aria-label="gameState === 'playing' ? '暂停游戏' : '继续游戏'" @click="togglePause">{{ gameState === 'playing' ? '⏸️' : '▶️' }}</button>
					<button class="header-icon-btn" :title="gameStore.settings.darkMode ? '切换到日间主题' : '切换到夜间主题'" :aria-label="gameStore.settings.darkMode ? '切换到日间主题' : '切换到夜间主题'" @click="toggleTheme">{{ themeIcon }}</button>
					<button class="header-icon-btn" title="切换到竖屏" aria-label="切换到竖屏" @click="setLayoutMode(true)">📱</button>
				</div>
			</Teleport>
			<div class="game-main">
				<div class="game-panel left-panel">
					<PlayerStatus />
					<ResourcePanel />
				</div>
				<div class="game-panel center-panel">
					<el-tabs v-model="centerPanelTab" class="full-height-tabs">
						<el-tab-pane label="活动" name="activity"><ActivityPanel /></el-tab-pane>
						<el-tab-pane label="建筑" name="building"><BuildingPanel /></el-tab-pane>
						<el-tab-pane label="研究" name="research"><ResearchPanel /></el-tab-pane>
						<el-tab-pane label="探索" name="exploration"><ExplorationPanel /></el-tab-pane>
						<el-tab-pane label="交易" name="trading"><TradingSystem :key="centerPanelTab == 'trading'" /></el-tab-pane>
						<el-tab-pane label="任务" name="quests"><QuestSystem /></el-tab-pane>
						<el-tab-pane label="技能" name="skilltree"><SkillTreeSystem /></el-tab-pane>
						<el-tab-pane label="成就" name="achievements"><AchievementSystem /></el-tab-pane>
						<el-tab-pane label="日志" name="log"><LogPanel /></el-tab-pane>
						<el-tab-pane label="设置" name="settings">
							<div class="settings-modules">
								<!-- 存档模块 -->
								<section class="settings-module">
									<div class="settings-module-title">💾 存档管理</div>
									<div class="settings-module-body">
										<div class="settings-row">当前档位：<strong>{{ gameStore.currentSlot }}</strong></div>
										<div class="settings-row">
											<el-button size="small" type="primary" @click="openSaveDrawer">📂 存档 / 读档</el-button>
											<el-button size="small" type="warning" @click="restartGame">🗑️ 重开当前对局</el-button>
										</div>
									</div>
								</section>
								<!-- 主题模块 -->
								<section class="settings-module">
									<div class="settings-module-title">🎨 显示主题</div>
									<div class="settings-module-body">
										<div class="settings-row">
											<el-radio-group :model-value="gameStore.settings.themeManual ? (gameStore.settings.darkMode ? 'dark' : 'light') : 'system'" size="small" @change="setTheme">
												<el-radio-button value="system">跟随系统</el-radio-button>
												<el-radio-button value="light">☀️ 日间</el-radio-button>
												<el-radio-button value="dark">🌙 夜间</el-radio-button>
											</el-radio-group>
										</div>
									</div>
								</section>
								<!-- 时间流速模块 -->
								<section class="settings-module">
									<div class="settings-module-title">🎮 时间流速</div>
									<div class="settings-module-body">
										<div class="settings-row">
											<span>时钟 / 生存消耗速度：</span>
											<el-select :model-value="gameStore.gameTime.timeScale" size="small" style="width:130px" @change="setTimeScale">
												<el-option v-for="n in mobileSpeedOptions" :key="n" :label="`×${n} 倍速`" :value="n" />
											</el-select>
										</div>
										<div class="settings-hint">仅影响时钟、生存消耗与天气事件；主动操作倍速请在修改器中调整。</div>
									</div>
								</section>
								<!-- 布局模块 -->
								<section class="settings-module">
									<div class="settings-module-title">📱 界面布局</div>
									<div class="settings-module-body">
										<div class="settings-row">
											<el-button size="small" @click="setLayoutMode(!isMobile)">{{ isMobile ? '切换为 PC 三栏布局' : '切换为竖屏布局' }}</el-button>
											<span class="settings-hint">下次刷新按浏览器类型自动识别</span>
										</div>
									</div>
								</section>
								<!-- 帮助模块 -->
								<section class="settings-module">
									<div class="settings-module-title">❓ 帮助</div>
									<div class="settings-module-body">
										<div class="settings-row">
											<el-button size="small" type="info" plain @click="helpVisible = true">📖 物资获取指南</el-button>
											<span class="settings-hint">查看各物资的主动获取途径</span>
										</div>
									</div>
								</section>
							</div>
						</el-tab-pane>
					</el-tabs>
				</div>
				<div class="game-panel right-panel">
					<TimeControl />
					<WeatherSystem />
					<RandomEventSystem />
					<EventLog v-if="showGlobalEventLog" />
				</div>
			</div>
			<ModifierPanel />
			<SaveManager ref="saveManagerRef" />
			<el-dialog :model-value="gameStore.gameState === 'gameover'"
				@update:model-value="gameStore.gameState = $event ? 'gameover' : 'playing'" title="游戏结束" width="30%"
				:close-on-click-modal="false" :show-close="false">
				<span>你没能在这个严酷的世界生存下来...</span>
				<span>生存天数: {{ gameStore.player.days }}</span>
				<template #footer>
					<span class="dialog-footer">
						<el-button @click="gameStore.initGame">重新开始</el-button>
					</span>
				</template>
			</el-dialog>
		</template>
		<!-- 物资获取指南浮窗：竖屏 / PC 共用 -->
		<el-dialog v-model="helpVisible" title="📖 物资获取指南" :width="helpDialogWidth"
			align-center append-to-body class="guide-dialog">
			<div class="guide-body">
				<section v-for="group in guideGroups" :key="group.title" class="guide-group">
					<div class="guide-group-title">{{ group.title }}</div>
					<ul class="guide-list">
						<li v-for="(item, i) in group.items" :key="i">{{ item }}</li>
					</ul>
				</section>
				<div class="guide-tip">{{ guideAutoTip }}</div>
			</div>
		</el-dialog>
	</div>
</template>

<style scoped>
.game-container {
	display: flex;
	flex-direction: column;
	height: calc(100vh - var(--app-header-height));
	padding: 10px;
	box-sizing: border-box;
	background-color: var(--el-bg-color);
	color: var(--el-text-color-primary);
}

/* 标题栏右侧控制栏（由 Teleport 渲染到 App 标题栏）
   按钮样式 .header-icon-btn 统一定义在 App.vue 全局块，PC 与手机共用，保证风格一致 */
.header-controls {
	display: flex;
	align-items: center;
	gap: 6px;
}

.game-main {
	display: flex;
	flex: 1;
	gap: 10px;
	overflow: hidden;
}

.game-panel {
	background-color: var(--el-bg-color-overlay);
	border-radius: 4px;
	box-shadow: 0 2px 12px 0 rgba(0, 0, 0, 0.1);
	padding: 15px;
	overflow-y: auto;
}

.left-panel {
	flex: 1;
	display: flex;
	flex-direction: column;
	gap: 15px;
}

.center-panel {
	flex: 2;
}

.right-panel {
	flex: 1;
}

/* 注：旧版「窄屏把 PC 三栏压成左右两列」的竖屏压缩布局已移除。
   现在仅保留两套页面：跟随浏览器 UA 的新版竖屏（.mobile-layout）与 PC 三栏横屏。 */

.full-height-tabs {
	height: auto;
}

.full-height-tabs :deep(.el-tabs__content) {
	flex: 1;
	overflow: hidden;
}

.full-height-tabs :deep(.el-tab-pane) {
	height: 100%;
	overflow-y: auto;
}

@media (max-width: 768px) {
	.full-height-tabs :deep(.el-tabs__content),
	.full-height-tabs :deep(.el-tab-pane) {
		height: auto;
		overflow: visible;
	}
}

/* ===== 移动端 v6 布局（mobile-layout 强制覆盖原 media query） ===== */
.game-container.mobile-layout {
	display: flex;
	flex-direction: column;
	height: calc(100dvh - var(--app-header-height));
	min-height: 0;
	padding: 0;
	overflow: hidden;
	background: var(--el-bg-color-page);
}
.game-container.mobile-layout .mobile-scroll {
	flex: 1;
	overflow-y: auto;
	overflow-x: hidden;
	/* 底部固定 TabBar 高度，避免内容被遮挡 */
	padding: 0 0 70px;
}
.game-container.mobile-layout .panel {
	background: var(--el-bg-color-overlay);
	margin: 8px;
	border-radius: 10px;
	box-shadow: 0 1px 4px rgba(0,0,0,0.06);
	overflow: hidden;
}
.game-container.mobile-layout .panel-head {
	display: flex; align-items: center; justify-content: space-between;
	padding: 10px 12px; font-size: 13px; font-weight: 600; color: var(--el-text-color-primary);
	border-bottom: 1px solid var(--el-border-color-lighter);
}
.game-container.mobile-layout :deep(.event-log-panel) {
	padding: 0; box-shadow: none;
}
.game-container.mobile-layout .mob-event-log { margin-top: 6px; }
.game-container.mobile-layout .mob-tab-panel { margin-bottom: 8px; }

/* ===== 设置页模块化卡片 ===== */
.settings-modules {
	display: flex;
	flex-direction: column;
	gap: 12px;
	padding: 12px;
}
.settings-module {
	background: var(--el-bg-color);
	border: 1px solid var(--el-border-color-lighter);
	border-radius: 6px;
	overflow: hidden;
}
.settings-module-title {
	padding: 8px 12px;
	font-size: 13px;
	font-weight: 600;
	color: var(--el-text-color-primary);
	background: var(--el-fill-color-light);
	border-bottom: 1px solid var(--el-border-color-lighter);
}
.settings-module-body {
	padding: 10px 12px;
	font-size: 13px;
	color: var(--el-text-color-regular);
	line-height: 1.7;
}
.settings-row {
	display: flex;
	align-items: center;
	flex-wrap: wrap;
	gap: 8px;
}
.settings-hint {
	font-size: 12px;
	color: var(--el-text-color-secondary);
}

/* 技能分支切换按钮：禁止标签换行（「研究」等两字标签不再折行） */
:deep(.skill-branches) {
	overflow-x: auto;
}
:deep(.skill-branches .el-radio-group) {
	display: flex;
	flex-wrap: nowrap;
	white-space: nowrap;
}
:deep(.skill-branches .el-radio-button) {
	flex: 0 0 auto;
}
:deep(.skill-branches .el-radio-button__inner) {
	white-space: nowrap;
	word-break: keep-all;
	padding: 8px 10px;
	font-size: 13px;
}

/* ===== 物资获取指南浮窗 ===== */
.guide-dialog :deep(.el-dialog__body) {
	padding: 12px 18px 18px;
}
.guide-body {
	max-height: 68vh;
	overflow-y: auto;
}
.guide-group {
	margin-bottom: 14px;
}
.guide-group:last-of-type {
	margin-bottom: 10px;
}
.guide-group-title {
	font-size: 13px;
	font-weight: 600;
	color: var(--el-color-primary);
	padding-bottom: 6px;
	margin-bottom: 6px;
	border-bottom: 1px solid var(--el-border-color-lighter);
}
.guide-list {
	margin: 0;
	padding-left: 18px;
}
.guide-list li {
	font-size: 13px;
	line-height: 1.7;
	color: var(--el-text-color-regular);
	margin-bottom: 4px;
	word-break: break-word;
	overflow-wrap: anywhere;
}
.guide-tip {
	margin-top: 8px;
	padding: 8px 10px;
	font-size: 12px;
	line-height: 1.6;
	color: var(--el-text-color-secondary);
	background: var(--el-fill-color-light);
	border-radius: 6px;
	word-break: break-word;
	overflow-wrap: anywhere;
}
</style>
