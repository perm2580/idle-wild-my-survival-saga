<script setup>
import { ref, computed, onMounted, onUnmounted } from 'vue'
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

// 移动端自动识别：窄屏或移动 UA 自动使用竖屏；手动切换仅在本次会话生效
const viewportNarrow = ref(window.innerWidth < 768)
const isMobileUA = /Android|iPhone|iPad|iPod|Mobile|HarmonyOS|Windows Phone/i.test(navigator.userAgent)
const layoutOverride = ref(null)
const isMobile = computed(() => {
  if (layoutOverride.value !== null) return layoutOverride.value
  return viewportNarrow.value || isMobileUA
})

// 切换横竖屏布局（true = 竖屏，false = 横屏），仅本次会话生效
const setLayoutMode = (mobile) => {
  layoutOverride.value = mobile
}

// 视口宽度跨过断点或设备横竖屏变化时，恢复自动识别
const onViewportResize = () => {
  viewportNarrow.value = window.innerWidth < 768
  layoutOverride.value = null
}

// 打开存档抽屉（竖屏顶栏、横屏控制栏共用）
const openSaveDrawer = () => saveManagerRef.value?.openDrawer?.()

// 竖屏设置页可选的时间流速档位
const mobileSpeedOptions = [1, 2, 5, 10, 20]

// 时间流速只影响时钟/生存消耗等，不改动主动操作倍速
const setTimeScale = (value) => {
	gameStore.gameTime.timeScale = value
}

// 推进游戏时间
const advanceTime = (minutes) => {
	gameStore.gameTime.minute += minutes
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
	// 应用天气效果
	applyWeatherEffects()
	// 消耗基本资源（考虑天气和技能影响）
	let waterConsumptionRate = 1 * gameStore.weather.effects.waterConsumption
	let foodConsumptionRate = 1 * gameStore.weather.effects.foodConsumption
	// 应用技能效果 - 水和食物消耗减少
	if (gameStore.skillTreeEffects.waterConsumption < 0) waterConsumptionRate *= (1 + gameStore.skillTreeEffects.waterConsumption) // 负值表示减少消耗
	if (gameStore.skillTreeEffects.foodConsumption < 0) foodConsumptionRate *= (1 + gameStore.skillTreeEffects.foodConsumption) // 负值表示减少消耗
	const waterConsumption = Math.max(1, Math.ceil(waterConsumptionRate)) // 至少消耗1点
	const foodConsumption = Math.max(1, Math.ceil(foodConsumptionRate)) // 至少消耗1点
	gameStore.consumeResource('water', waterConsumption)
	gameStore.consumeResource('food', foodConsumption)
	// 应用建筑的小时效果
	applyBuildingEffectsHourly()
	// 根据时间段自然恢复体力
	let baseEnergyRecovery = 0
	// 夜间休息恢复更多体力
	baseEnergyRecovery = gameStore.gameTime.hour >= 22 || gameStore.gameTime.hour <= 6 ? 0.05 : 0.01
	// 应用天气对体力恢复的影响
	if (gameStore.weather.current === 'hot' || gameStore.weather.current === 'cold') baseEnergyRecovery *= 0.8 // 极端天气减少体力恢复
	// 应用基础体力恢复
	gameStore.player.energy = Math.min(gameStore.player.energy + gameStore.player.maxEnergy * baseEnergyRecovery, gameStore.player.maxEnergy)
	// 应用技能中的健康恢复效果
	if (gameStore.skillTreeEffects.healthRecovery > 0) {
		const healthRecovery = Math.floor(gameStore.player.maxHealth * 0.01 * gameStore.skillTreeEffects.healthRecovery)
		gameStore.player.health = Math.min(gameStore.player.health + healthRecovery, gameStore.player.maxHealth)
	}
	// 检查资源状态并影响健康
	if (gameStore.resources.food == 0 || gameStore.resources.water == 0) {
		// 极端天气下，缺乏资源的影响更严重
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

// 跟随浏览器/系统主题（不再提供手动夜间模式按钮）
const colorScheme = window.matchMedia('(prefers-color-scheme: dark)')
const applyColorScheme = (dark) => {
	gameStore.settings.darkMode = dark
	document.documentElement.classList.toggle('dark', dark)
}
const onColorSchemeChange = (event) => applyColorScheme(event.matches)

// 页面卸载前尽量把待写入的自动存档刷到服务端
const handleBeforeUnload = () => {
	gameStore.flushSave()
}

// 组件挂载时
onMounted(() => {
	applyColorScheme(colorScheme.matches)
	colorScheme.addEventListener('change', onColorSchemeChange)
	window.addEventListener('resize', onViewportResize)
	window.addEventListener('orientationchange', onViewportResize)
	initGame()
	window.addEventListener('beforeunload', handleBeforeUnload)
})

// 组件卸载时清除定时器
onUnmounted(() => {
	if (gameTimerId.value) clearInterval(gameTimerId.value)
	colorScheme.removeEventListener('change', onColorSchemeChange)
	window.removeEventListener('resize', onViewportResize)
	window.removeEventListener('orientationchange', onViewportResize)
	window.removeEventListener('beforeunload', handleBeforeUnload)
})
</script>

<template>
	<div class="game-container" :class="{ 'mobile-layout': isMobile }">

		<!-- ========== 移动端（v6 设计稿） ========== -->
		<template v-if="isMobile">
			<MobileStickyBar @save="openSaveDrawer" @layout="setLayoutMode" />
			<div class="mobile-scroll">
				<div class="panel mob-event-log">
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
					<div style="padding:12px;font-size:13px;color:var(--el-text-color-regular);line-height:1.8">
						<div>💾 当前档位：{{ gameStore.currentSlot }} （点击顶部「存档」按钮管理）</div>
						<div style="margin-top:4px;display:flex;align-items:center;gap:6px">
							<span>🎮 时间流速：</span>
							<el-select :model-value="gameStore.gameTime.timeScale" size="small" style="width:120px" @change="setTimeScale">
								<el-option v-for="n in mobileSpeedOptions" :key="n" :label="`×${n} 倍速`" :value="n" />
							</el-select>
						</div>
						<div style="margin-top:10px">
							<el-button size="small" @click="restartGame" type="warning">🗑️ 重开当前对局</el-button>
						</div>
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
					<el-button class="button" @click="openSaveDrawer" size="small">
						<el-icon><FolderOpened /></el-icon><span class="btn-text">存档</span>
					</el-button>
					<el-button class="button" @click="restartGame" :disabled="gameState !== 'playing'" size="small">
						<el-icon><Delete /></el-icon><span class="btn-text">删除数据</span>
					</el-button>
					<el-button class="button" @click="togglePause" size="small">
						<el-icon v-if="gameState === 'playing'"><VideoPause /></el-icon>
						<el-icon v-else><VideoPlay /></el-icon>
						<span class="btn-text">{{ gameState === 'playing' ? '暂停游戏' : '继续游戏' }}</span>
					</el-button>
					<el-button tag="a" target="_blank" href="https://github.com/perm2580/idle-wild-my-survival-saga" class="button" size="small">
						<el-icon><Link /></el-icon><span class="btn-text">开源地址</span>
					</el-button>
					<el-button class="button layout-switch" size="small" title="切换到竖屏" aria-label="切换到竖屏" @click="setLayoutMode(true)">📱</el-button>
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
					</el-tabs>
				</div>
				<div class="game-panel right-panel">
					<TimeControl />
					<WeatherSystem />
					<RandomEventSystem />
					<EventLog />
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

/* 标题栏右侧控制栏（由 Teleport 渲染到 App 标题栏） */
.header-controls {
	display: flex;
	align-items: center;
	gap: 6px;
}

.header-controls .button {
	margin-left: 0;
	--el-button-bg-color: transparent;
	--el-button-text-color: var(--el-color-white);
	--el-button-border-color: rgba(255, 255, 255, 0.6);
	--el-button-hover-bg-color: rgba(255, 255, 255, 0.2);
	--el-button-hover-text-color: var(--el-color-white);
	--el-button-hover-border-color: var(--el-color-white);
	--el-button-active-bg-color: rgba(255, 255, 255, 0.3);
	--el-button-active-text-color: var(--el-color-white);
	--el-button-active-border-color: var(--el-color-white);
}

/* 横竖屏切换按钮：纯图标，无文字 */
.layout-switch {
	padding: 5px 10px;
	font-size: 15px;
	line-height: 1;
}

/* 窄屏时标题栏控制按钮只保留图标，避免挤压标题 */
@media (max-width: 1080px) {
	.header-controls .btn-text {
		display: none;
	}

	.header-controls .button {
		padding: 5px 7px;
	}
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

@media (max-width: 768px) {
	.game-container {
		/* 移动端改为整页滚动：避免三个面板各自嵌套滚动，把可操作区域压得过小 */
		height: auto;
		min-height: calc(100dvh - var(--app-header-height));
		padding: 8px;
	}

	/* 移动端：日志/时间/天气占整行置顶，其余分为左右两列 */
	.game-main {
		display: grid;
		grid-template-columns: 42% minmax(0, 1fr);
		gap: 8px;
		overflow: visible;
		align-items: start;
	}

	/* 把左右面板拆开，子面板直接参与分列 */
	.left-panel,
	.right-panel {
		display: contents;
	}

	/* 允许网格项收缩，避免内容撑破列宽导致整页横向溢出 */
	.game-main>*,
	.game-main .event-log-panel,
	.game-main .time-control,
	.game-main .weather-system,
	.game-main .player-status,
	.game-main .resource-panel {
		min-width: 0;
	}

	.game-panel {
		padding: 10px;
		overflow-y: visible;
	}

	/* 事件日志：压缩高度、占满整行置顶，不参与分列 */
	.event-log-panel {
		grid-column: 1 / -1;
		grid-row: 1;
	}

	/* 时间、天气：整行显示（位于玩家状态上方） */
	.time-control {
		grid-column: 1 / -1;
		grid-row: 2;
	}

	.weather-system {
		grid-column: 1 / -1;
		grid-row: 3;
	}

	/* 左列（窄）：玩家状态、资源 */
	.player-status {
		grid-column: 1;
		grid-row: 4;
		align-self: start;
	}

	.resource-panel {
		grid-column: 1;
		grid-row: 5;
		align-self: start;
	}

	/* 右列（宽）：控制区，放主动活动选项 */
	.center-panel {
		grid-column: 2;
		grid-row: 4 / 6;
		align-self: stretch;
	}

	/* 随机事件指示器放到最后整行，避免占用分列单元格 */
	.random-event-system {
		grid-column: 1 / -1;
		grid-row: 6;
	}
}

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
</style>
