<script setup>
import { ref, computed, onMounted, onUnmounted, nextTick } from 'vue'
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
import { ElMessage, ElMessageBox } from 'element-plus'

const gameStore = useGameStore()
const gameName = __APP_TITLE__
const gameTimerId = ref(null)
const saveManagerRef = ref(null)

const gameState = computed(() => gameStore.gameState)

// 中央面板标签页
const centerPanelTab = ref('activity')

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

// 保存到当前档位
const saveGame = async () => {
	try {
		await gameStore.saveSlot(gameStore.currentSlot)
		ElMessage.success(`已保存到档位 ${gameStore.currentSlot}`)
	} catch (error) {
		ElMessage.error(`保存失败：${error.message}`)
	}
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

// 切换暗黑模式
const toggleDarkMode = () => {
	gameStore.settings.darkMode = !gameStore.settings.darkMode
	clickDarkMode()
}

const clickDarkMode = () => document.documentElement.classList.toggle('dark', gameStore.settings.darkMode)

// 页面卸载前尽量把待写入的自动存档刷到服务端
const handleBeforeUnload = () => {
	gameStore.flushSave()
}

// ============ 竖屏固定顶部区 ============
const modifierRef = ref(null)
const vwMoreVisible = ref(false)
const isCompact = ref(false)
const speedMenuVisible = ref(false)

// 当前时间流速倍率（与 TimeControl 面板共用同一 store 状态）
const currentSpeed = computed(() => gameStore.gameTime.timeScale || 1)

// 设置时间流速（可选 2/5/10/20 倍，复用全局流速逻辑）
const setSpeed = (value) => {
  gameStore.setClockSpeed(value)
  gameStore.addToEventLog(`时间流速调整为 ${value}x`)
  speedMenuVisible.value = false
}

// 当前季节（与 TimeControl 口径一致：每季 30 天）
const vwSeason = computed(() => {
	const day = gameStore.gameTime.day
	const seasonLength = gameStore.season?.seasonLength || 30
	const index = Math.floor((day - 1) % (seasonLength * 4) / seasonLength)
	const seasons = [
		{ name: '春季', icon: '🌱' },
		{ name: '夏季', icon: '☀️' },
		{ name: '秋季', icon: '🍂' },
		{ name: '冬季', icon: '❄️' }
	]
	const progress = (((day - 1) % seasonLength) / seasonLength) * 100
	return { ...seasons[index], progress: progress.toFixed(0) }
})

// 当前天气（复用 store 的名称方法，图标做映射）
const vwWeather = computed(() => {
	const icons = {
		clear: '☀️', cloudy: '☁️', rainy: '🌧️', foggy: '🌫️', windy: '💨',
		hot: '🔥', cold: '🥶', snow: '❄️', storm: '⛈️', heavyRain: '🌧️'
	}
	const current = gameStore.weather.current
	return { icon: icons[current] || '🌤️', name: gameStore.getWeatherName() }
})

// 时钟
const vwClock = computed(() => {
	const { hour, minute } = gameStore.gameTime
	return `${hour.toString().padStart(2, '0')}:${minute.toString().padStart(2, '0')}`
})

// 固定区资源横条：覆盖 gameStore 全部 16 种资源，完整显示
const VW_RESOURCE_DEFS = [
	{ key: 'food', name: '食物', icon: '🍖' },
	{ key: 'water', name: '水', icon: '💧' },
	{ key: 'wood', name: '木材', icon: '🌲' },
	{ key: 'stone', name: '石头', icon: '🗿' },
	{ key: 'herb', name: '草药', icon: '🌿' },
	{ key: 'rare_herb', name: '稀有草药', icon: '🌱' },
	{ key: 'metal', name: '金属', icon: '⚙️' },
	{ key: 'medicine', name: '药品', icon: '💊' },
	{ key: 'tools', name: '工具', icon: '🔨' },
	{ key: 'parts', name: '零件', icon: '🔧' },
	{ key: 'advanced_parts', name: '高级零件', icon: '🛠️' },
	{ key: 'electronic_components', name: '电子元件', icon: '🔌' },
	{ key: 'fuel', name: '燃料', icon: '⛽' },
	{ key: 'crystal', name: '水晶', icon: '💎' },
	{ key: 'ancientRelic', name: '古代遗物', icon: '🏺' },
	{ key: 'techFragment', name: '科技碎片', icon: '💾' }
]
const vwResources = computed(() => VW_RESOURCE_DEFS.map((d) => ({
	...d,
	amount: Math.ceil(gameStore.resources[d.key] || 0)
})))

// 顶部固定区高度恒定，不随滚动收缩。
// 旧实现滚动时切换 isCompact 改变 vw-fixed 高度，而它是 sticky 元素、参与文档流，
// 高度骤变会让文档可滚空间消失、scrollTop 被强制归零，形成"滚动→收缩→归零→展开"的抖动死循环，
// 导致手机端无法滚动/操作。现在移除滚动切换，固定区始终保持展开态，页面可正常滚动。

// 动态测量固定区高度，写入 CSS 变量给内容区预留 padding-top，避免下方内容被 fixed 固定区遮挡
const syncVwFixedHeight = () => {
  if (window.innerWidth > 768) {
    document.documentElement.style.removeProperty('--vw-fixed-h')
    return
  }
  const el = document.querySelector('.vw-fixed')
  if (el) document.documentElement.style.setProperty('--vw-fixed-h', `${Math.ceil(el.getBoundingClientRect().height) + 8}px`)
}

// 控制栏动作
const openVwSave = () => saveManagerRef.value?.openDrawer?.()
const openVwModifier = () => modifierRef.value?.open?.()
const openVwMore = () => { vwMoreVisible.value = true }

// 顶部标题栏「更多」按钮触发（跨组件）
const onAppOpenMore = () => { vwMoreVisible.value = true }

// 组件挂载时
onMounted(() => {
	initGame()
	clickDarkMode()
	window.addEventListener('beforeunload', handleBeforeUnload)
	window.addEventListener('app:open-more', onAppOpenMore)
	window.addEventListener('resize', syncVwFixedHeight)
	nextTick(syncVwFixedHeight)
})

// 组件卸载时清除定时器
onUnmounted(() => {
	if (gameTimerId.value) clearInterval(gameTimerId.value)
	window.removeEventListener('beforeunload', handleBeforeUnload)
	window.removeEventListener('app:open-more', onAppOpenMore)
	window.removeEventListener('resize', syncVwFixedHeight)
	document.documentElement.classList.remove('vw-compact')
})
</script>

<template>
	<div class="game-container">
		<!-- 竖屏固定顶部区：控制栏 → 环境卡片 → 物资卡片（滚动时缩小，尺寸固定不抖动） -->
		<div class="vw-fixed" :class="{ compact: isCompact }">
			<!-- ① 控制栏：暂停/继续 · 存档 · 日间/夜间，右对齐 -->
			<div class="vw-ctrl">
				<button class="vw-ctrl-btn" @click="togglePause" :title="gameState === 'playing' ? '暂停游戏' : '继续游戏'">
					<el-icon v-if="gameState === 'playing'"><VideoPause /></el-icon>
					<el-icon v-else><VideoPlay /></el-icon>
					<span>{{ gameState === 'playing' ? '暂停' : '继续' }}</span>
				</button>
				<button class="vw-ctrl-btn" @click="openVwSave" title="存档">
					<el-icon><FolderOpened /></el-icon>
					<span>存档</span>
				</button>
				<button class="vw-ctrl-btn" @click="toggleDarkMode" :title="gameStore.settings.darkMode ? '日间模式' : '夜间模式'">
					<el-icon v-if="gameStore.settings.darkMode"><Sunny /></el-icon>
					<el-icon v-else><Moon /></el-icon>
					<span>{{ gameStore.settings.darkMode ? '日间' : '夜间' }}</span>
				</button>
			</div>
			<!-- ② 环境信息卡片：天数 · 季节 · 天气 · 时间 + 时间流速 -->
			<div class="vw-env-card">
				<span class="env-day">📅 {{ gameStore.gameTime.day }} 天</span>
				<span class="env-season">{{ vwSeason.icon }} {{ vwSeason.name }} {{ vwSeason.progress }}%</span>
				<span class="env-weather">{{ vwWeather.icon }} {{ vwWeather.name }}</span>
				<span class="env-spacer"></span>
				<span class="env-clock">{{ vwClock }}</span>
				<div class="env-speed-wrap">
					<button class="env-speed-btn" @click="speedMenuVisible = !speedMenuVisible" title="时间流速">
						<el-icon><Timer /></el-icon><b>{{ currentSpeed }}x</b>
					</button>
					<div v-if="speedMenuVisible" class="env-speed-menu" @click.stop>
						<div class="speed-menu-title">时间流速</div>
						<button v-for="s in [1, 2, 5, 10, 20]" :key="s" class="speed-menu-item"
							:class="{ active: currentSpeed === s }" @click="setSpeed(s)">{{ s }}x</button>
					</div>
				</div>
			</div>
			<!-- ③ 物资信息卡片：食物/水/木材……（3 列多行，可扩展） -->
			<div class="vw-res-card">
				<div v-for="r in vwResources" :key="r.key" class="vw-res-cell">
					<span class="res-icon">{{ r.icon }}</span>
					<span class="res-text">{{ r.name }}</span>
					<span class="res-num">{{ r.amount }}</span>
				</div>
			</div>
		</div>

		<div class="game-header">
			<div class="game-controls">
				<el-button class="button" @click="toggleDarkMode" size="small">
					<el-icon v-if="gameStore.settings.darkMode">
						<Sunny />
					</el-icon>
					<el-icon v-else>
						<Moon />
					</el-icon>
					{{ !gameStore.settings.darkMode ? '夜间模式' : '白天模式' }}
				</el-button>
				<el-button class="button" @click="saveGame" :disabled="gameState !== 'playing'" size="small">
					<el-icon>
						<MessageBox />
					</el-icon>
					保存数据
				</el-button>
				<el-button class="button" @click="restartGame" :disabled="gameState !== 'playing'" size="small">
					<el-icon>
						<Delete />
					</el-icon>
					删除数据
				</el-button>
				<el-button class="button" @click="togglePause" size="small">
					<el-icon v-if="gameState === 'playing'">
						<VideoPause />
					</el-icon>
					<el-icon v-else>
						<VideoPlay />
					</el-icon>
					{{ gameState === 'playing' ? '暂停游戏' : '继续游戏' }}
				</el-button>
				<el-button tag="a" target="_blank" href="https://github.com/perm2580/idle-wild-my-survival-saga" class="button"
					size="small">
					<el-icon>
						<Link />
					</el-icon>
					开源地址
				</el-button>
				<!-- 原版作者的QQ群:920930589 -->
				<!--
				<el-popover class="box-item" content="QQ群:920930589" placement="top-start">
					<template #reference>
						<el-button class="button" size="small">
							<el-icon>
								<Position />
							</el-icon>
							游戏群聊
						</el-button>
					</template>
				</el-popover>
				-->
			</div>
		</div>
		<div class="game-main">
			<div class="game-panel left-panel">
				<PlayerStatus />
				<ResourcePanel />
			</div>
			<div class="game-panel center-panel">
				<el-tabs v-model="centerPanelTab" class="full-height-tabs">
					<el-tab-pane label="活动" name="activity">
						<ActivityPanel />
					</el-tab-pane>
					<el-tab-pane label="建筑" name="building">
						<BuildingPanel />
					</el-tab-pane>
					<el-tab-pane label="研究" name="research">
						<ResearchPanel />
					</el-tab-pane>
					<el-tab-pane label="探索" name="exploration">
						<ExplorationPanel />
					</el-tab-pane>
					<el-tab-pane label="交易" name="trading">
						<TradingSystem :key="centerPanelTab == 'trading'" />
					</el-tab-pane>
					<el-tab-pane label="任务" name="quests">
						<QuestSystem />
					</el-tab-pane>
					<el-tab-pane label="技能" name="skilltree">
						<SkillTreeSystem />
					</el-tab-pane>
					<el-tab-pane label="成就" name="achievements">
						<AchievementSystem />
					</el-tab-pane>
				</el-tabs>
			</div>
			<div class="game-panel right-panel">
				<TimeControl />
				<WeatherSystem />
				<RandomEventSystem />
				<EventLog />
			</div>
		</div>
		<ModifierPanel ref="modifierRef" />
		<SaveManager ref="saveManagerRef" />

		<!-- 「更多」抽屉：收纳次要入口（顶部标题栏按钮触发；开源链接已并入「关于」） -->
		<el-drawer v-model="vwMoreVisible" direction="rtl" size="86%" title="更多" class="vw-more-drawer">
			<div class="vw-more-list">
				<button class="vw-more-item" :disabled="gameState !== 'playing'" @click="saveGame">
					<span>💾</span>保存数据
				</button>
				<button class="vw-more-item" @click="openVwSave">
					<span>🎒</span>存档管理（含重生）
				</button>
			</div>
		</el-drawer>

		<!-- 竖屏底部主导航：由中央标签页改造为固定 tabbar -->
		<nav class="vw-tabbar">
			<button class="vw-tabbar-item" :class="{ active: centerPanelTab === 'activity' }" @click="centerPanelTab = 'activity'">
				<el-icon><House /></el-icon><span>活动</span>
			</button>
			<button class="vw-tabbar-item" :class="{ active: centerPanelTab === 'building' }" @click="centerPanelTab = 'building'">
				<el-icon><OfficeBuilding /></el-icon><span>建筑</span>
			</button>
			<button class="vw-tabbar-item" :class="{ active: centerPanelTab === 'research' }" @click="centerPanelTab = 'research'">
				<el-icon><DataAnalysis /></el-icon><span>研究</span>
			</button>
			<button class="vw-tabbar-item" :class="{ active: centerPanelTab === 'exploration' }" @click="centerPanelTab = 'exploration'">
				<el-icon><Compass /></el-icon><span>探索</span>
			</button>
			<button class="vw-tabbar-item" :class="{ active: centerPanelTab === 'trading' }" @click="centerPanelTab = 'trading'">
				<el-icon><Money /></el-icon><span>交易</span>
			</button>
			<button class="vw-tabbar-item" :class="{ active: centerPanelTab === 'quests' }" @click="centerPanelTab = 'quests'">
				<el-icon><Tickets /></el-icon><span>任务</span>
			</button>
			<button class="vw-tabbar-item" :class="{ active: centerPanelTab === 'skilltree' }" @click="centerPanelTab = 'skilltree'">
				<el-icon><Star /></el-icon><span>技能</span>
			</button>
			<button class="vw-tabbar-item" :class="{ active: centerPanelTab === 'achievements' }" @click="centerPanelTab = 'achievements'">
				<el-icon><Trophy /></el-icon><span>成就</span>
			</button>
		</nav>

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
	</div>
</template>

<style scoped>
.game-container {
	display: flex;
	flex-direction: column;
	height: 100vh;
	padding: 10px;
	box-sizing: border-box;
	background-color: var(--el-bg-color);
	color: var(--el-text-color-primary);
}

.game-header {
	display: grid;
	justify-content: end;
	align-items: center;
	padding: 10px;
	margin-bottom: 10px;
}

.game-controls {
	display: flex;
	flex-wrap: wrap;
}

.game-controls {
	display: flex;
	flex-wrap: wrap;
}

@media (max-width: 768px) {
	.game-header {
		/* 移动端让按钮区占满整行，便于按比例排布 */
		display: block;
	}

	.game-controls {
		/* 固定 4 列，按钮按比例排布 */
		display: grid;
		grid-template-columns: repeat(4, minmax(0, 1fr));
		gap: 6px;
	}

	/* 顶部菜单按钮收窄（提高选择器权重，覆盖 element-plus 的按钮间距） */
	.game-controls .button {
		width: 100%;
		min-width: 0;
		margin: 0;
		padding: 5px 2px;
		font-size: 11px;
		white-space: nowrap;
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

/* ============ 竖屏固定顶部区（默认桌面隐藏） ============ */
.vw-fixed { display: none; }
.vw-tabbar { display: none; }
.vw-more-list { display: flex; flex-direction: column; gap: 8px; }
.vw-more-item {
	display: flex; align-items: center; gap: 10px; width: 100%;
	padding: 12px 14px; border: 1px solid var(--el-border-color-light);
	border-radius: 8px; background: var(--el-bg-color-overlay);
	color: var(--el-text-color-primary); font-size: 14px; text-decoration: none; cursor: pointer;
}
.vw-more-item span { font-size: 18px; }
.vw-more-item:disabled { opacity: .5; cursor: not-allowed; }

@media (max-width: 768px) {
	/* 整页滚动，高度贴合视口，避免内容溢出导致的尺寸错位 */
	.game-container {
		height: auto;
		min-height: calc(100dvh - var(--app-header-height));
		padding: 8px;
		/* vw-fixed 改为 fixed 脱离文档流，这里预留其高度（展开态恒定约 367px），
		   避免下方内容被固定区遮挡；--vw-fixed-h 由脚本按实测高度动态写入 */
		padding-top: var(--vw-fixed-h, 375px);
	}

	/* 顶部标题栏(App.vue)为最顶；本区在其下 sticky 固定
	   关键：紧凑态尺寸写死为固定 px，切换只改这一次，不做 height 过渡，避免抖动 */
	.vw-fixed {
		display: flex; flex-direction: column;
		/* 固定在视口顶部（标题栏下方）。原 sticky 因 html/body 的 overflow-x:hidden
		   创建滚动容器而失效，滚动时会跟着滚走，环境信息无法常驻顶部。 */
		position: fixed; top: var(--app-header-height); left: 0; right: 0;
		z-index: 12; background: var(--el-bg-color-overlay);
		box-shadow: 0 2px 10px rgba(0, 0, 0, .12);
		width: 100%; max-width: 100vw; overflow: hidden;
	}

	/* ① 控制栏：右对齐 3 按钮 */
	.vw-ctrl {
		display: flex; justify-content: flex-end; align-items: center; gap: 8px;
		height: 40px; padding: 0 10px;
		background: linear-gradient(90deg, var(--el-fill-color-blank), var(--el-fill-color-light));
		border-bottom: 1px solid var(--el-border-color-lighter);
	}
	.vw-ctrl-btn {
		display: flex; align-items: center; gap: 3px;
		padding: 5px 9px; border: 1px solid var(--el-border-color-light); border-radius: 8px;
		background: var(--el-bg-color); color: var(--el-text-color-regular);
		font-size: 11px; cursor: pointer; line-height: 1;
	}
	.vw-ctrl-btn .el-icon { font-size: 14px; }
	.vw-ctrl-btn:active { color: var(--el-color-primary); border-color: var(--el-color-primary); }

	/* ② 环境信息卡片 */
	.vw-env-card {
		display: flex; align-items: center; gap: 8px;
		height: 38px; padding: 0 11px; font-size: 12px; font-weight: 600; white-space: nowrap;
		width: 100%; max-width: 100%; overflow: hidden;
		border-bottom: 1px solid var(--el-border-color-lighter);
	}
	.vw-env-card>span { flex: none; }
	.env-day { font-weight: 700; }
	.env-season { color: var(--el-color-success); }
	.env-weather { background: var(--el-color-warning-light-9); color: var(--el-color-warning); border-radius: 10px; padding: 2px 8px; font-size: 11px; }
	.env-spacer { flex: 1; }
	.env-clock { font-size: 15px; font-weight: 800; color: var(--el-color-primary); }
	.env-speed-wrap { position: relative; }
	.env-speed-btn {
		display: flex; align-items: center; gap: 3px;
		padding: 3px 8px; border: 1px solid var(--el-color-primary-light-5); border-radius: 8px;
		background: var(--el-color-primary-light-9); color: var(--el-color-primary);
		font-size: 12px; cursor: pointer; line-height: 1;
	}
	.env-speed-btn b { font-weight: 800; }
	.env-speed-menu {
		position: absolute; right: 0; top: calc(100% + 6px); z-index: 30;
		width: 96px; padding: 5px; border-radius: 9px;
		background: var(--el-bg-color-overlay); border: 1px solid var(--el-border-color-light);
		box-shadow: 0 6px 18px rgba(0, 0, 0, .18);
	}
	.speed-menu-title { font-size: 10px; color: var(--el-text-color-secondary); padding: 3px 6px 5px; }
	.speed-menu-item {
		display: block; width: 100%; padding: 6px; margin: 1px 0;
		border: none; border-radius: 6px; background: transparent;
		color: var(--el-text-color-primary); font-size: 13px; cursor: pointer; text-align: left;
	}
	.speed-menu-item:hover { background: var(--el-fill-color-light); }
	.speed-menu-item.active { background: var(--el-color-primary); color: #fff; font-weight: 700; }

	/* ③ 物资信息卡片：2 列多行，完整显示 16 种资源；每格 图标左 / 文字中 / 数值右 */
	.vw-res-card {
		display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 5px;
		padding: 6px 9px 8px;
	}
	.vw-res-cell {
		display: flex; flex-direction: row; align-items: center; gap: 5px;
		min-width: 0; height: 30px; padding: 0 8px;
		border-radius: 9px; background: var(--el-fill-color-light);
		border: 1px solid var(--el-border-color-lighter);
	}
	.vw-res-cell .res-icon { flex: none; font-size: 15px; line-height: 1; width: 18px; text-align: center; }
	.vw-res-cell .res-text { flex: 1; min-width: 0; font-size: 10px; color: var(--el-text-color-secondary); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
	.vw-res-cell .res-num { flex: none; font-size: 11px; font-weight: 800; color: var(--el-color-primary); }

	/* 紧凑态：高度/间距全部写死为固定值，不用 transition，避免滚动抖动；
	   资源图标切成文字标签 */
	.vw-fixed.compact .vw-ctrl { height: 30px; padding: 0 8px; }
	.vw-fixed.compact .vw-ctrl-btn { padding: 3px 7px; font-size: 10px; }
	.vw-fixed.compact .vw-ctrl-btn .el-icon { font-size: 12px; }
	.vw-fixed.compact .vw-env-card { height: 26px; font-size: 10px; padding: 0 9px; }
	.vw-fixed.compact .env-weather { font-size: 9px; padding: 1px 6px; }
	.vw-fixed.compact .env-clock { font-size: 11px; }
	.vw-fixed.compact .env-speed-btn { padding: 1px 6px; font-size: 10px; }
	.vw-fixed.compact .vw-res-card { padding: 3px 9px 4px; gap: 2px; }
	.vw-fixed.compact .vw-res-cell { height: 17px; padding: 0 6px; gap: 4px; }
	.vw-fixed.compact .vw-res-cell .res-icon { font-size: 11px; width: 13px; }
	.vw-fixed.compact .vw-res-cell .res-text { font-size: 9px; font-weight: 700; color: var(--el-text-color-primary); }
	.vw-fixed.compact .vw-res-cell .res-num { font-size: 9px; }

	/* 竖屏下原顶部按钮行不再需要（已进控制栏 / 更多 / 关于） */
	.game-header { display: none; }

	/* 面板单列化：玩家状态 / 时间 / 天气 在最上，再是标签页，最后日志等
	   底部预留 tabbar 高度，避免遮挡内容 */
	.game-main {
		display: flex; flex-direction: column; overflow: visible;
		padding-bottom: 62px;
	}
	.left-panel, .right-panel { display: contents; }
	.game-panel { padding: 10px; overflow-y: visible; }
	.player-status, .time-control, .weather-system, .resource-panel, .center-panel,
	.random-event-system, .event-log-panel { min-width: 0; width: 100%; }

	/* 中央标签页：隐藏顶部标签头，改由底部 tabbar 切换 */
	.center-panel :deep(.el-tabs__header) { display: none; }
	.center-panel :deep(.el-tabs__content) { padding: 0; }

	/* 资源面板：固定区已展示资源，竖屏下原面板收起 */
	.resource-panel { display: none; }

	/* 底部主导航 tabbar：科技感深色玻璃拟态 */
	.vw-tabbar {
		display: grid; grid-template-columns: repeat(8, 1fr);
		position: fixed; left: 0; right: 0; bottom: 0; z-index: 20;
		height: 56px; padding: 4px 2px calc(4px + env(safe-area-inset-bottom));
		box-sizing: border-box;
		background: linear-gradient(180deg, rgba(24, 28, 40, .86), rgba(12, 15, 24, .96));
		backdrop-filter: blur(10px);
		border-top: 1px solid rgba(64, 158, 255, .35);
		box-shadow: 0 -4px 18px rgba(0, 0, 0, .25);
	}
	.vw-tabbar-item {
		display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px;
		border: none; background: transparent; cursor: pointer;
		color: #8b93a7; font-size: 10px; line-height: 1; padding: 0;
	}
	.vw-tabbar-item .el-icon { font-size: 18px; }
	.vw-tabbar-item.active { color: #409eff; }
	.vw-tabbar-item.active .el-icon { filter: drop-shadow(0 0 5px rgba(64, 158, 255, .8)); }
	.vw-tabbar-item.active span { font-weight: 700; }
}
</style>
