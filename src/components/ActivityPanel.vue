<script setup>
import { ref, computed, reactive, nextTick, onMounted, onUnmounted, watch } from 'vue'
import { useGameStore } from '../stores/gameStore'
import { recipes } from '../plugins/recipes'

const gameStore = useGameStore()

// 浮窗宽度：载入时按 UA 判定一次，尺寸自适应屏幕，不随窗口缩放变化
const isNarrow = /Android|iPhone|iPad|iPod|Mobile|HarmonyOS|Windows Phone/i.test(navigator.userAgent)

// 活动更新定时器
const activityTimerId = ref(null)

// 活动类型标签
const activityTabs = ref('gathering')

// 按类型分组的活动
const gatheringActivities = computed(() => {
  return recipes.filter(recipe =>
    recipe.id.startsWith('gather_') &&
    meetsSkillRequirements(recipe)
  )
})

const craftingActivities = computed(() => {
  return recipes.filter(recipe =>
    recipe.id.startsWith('craft_') &&
    meetsSkillRequirements(recipe)
  )
})

// 检查是否满足技能要求
const meetsSkillRequirements = (recipe) => {
  if (!recipe.skillRequired) return true
  for (const [skill, level] of Object.entries(recipe.skillRequired)) {
    if (gameStore.newSkills[skill].level < level) return false
  }
  return true
}

// 检查是否有足够的资源
const hasEnoughResources = (recipe) => {
  if (!recipe.inputs) return true
  // 检查体力是否足够
  if (recipe.inputs.energy && gameStore.player.energy < recipe.inputs.energy) {
    return false
  }
  // 检查其他资源是否足够
  for (const [resource, amount] of Object.entries(recipe.inputs)) {
    if (resource !== 'energy' && gameStore.resources[resource] < amount) {
      return false
    }
  }
  return true
}

// 开始活动
const startActivity = (recipeId) => {
  const recipe = recipes.find(r => r.id === recipeId)
  // 双重检查资源是否足够
  if (!hasEnoughResources(recipe)) {
    gameStore.addToEventLog('资源不足，无法开始制作')
    return
  }
  // 检查技能要求
  for (const [skill, level] of Object.entries(recipe.skillRequired)) {
    if (gameStore.newSkills[skill].level < level) {
      gameStore.addToEventLog(`你的${skill}技能等级不足，无法进行${recipe.name}`)
      return
    }
  }
  // 检查并消耗输入资源
  for (const [resource, amount] of Object.entries(recipe.inputs)) {
    if (resource === 'energy') {
      let energyAmount = amount
      if (recipe.category === 'gathering' && gameStore.skillTreeEffects.gatheringEnergyCost < 0) {
        energyAmount = Math.floor(energyAmount * (1 + gameStore.skillTreeEffects.gatheringEnergyCost))
      }
      if (gameStore.skillTreeEffects.energyConsumption < 0) {
        energyAmount = Math.floor(energyAmount * (1 + gameStore.skillTreeEffects.energyConsumption))
      }
      energyAmount = Math.max(1, energyAmount)
      if (gameStore.player.energy < energyAmount) {
        gameStore.addToEventLog('你的体力不足')
        return false
      }
      gameStore.player.energy -= energyAmount
    } else {
      if (!gameStore.consumeResource(resource, amount)) {
        gameStore.addToEventLog(`资源不足: ${gameStore.getResourceName(resource)}`)
        return false
      }
    }
  }
  // 计算活动持续时间
  let activityDuration = recipe.duration
  if (recipe.category === 'gathering' && gameStore.skillTreeEffects.gatheringEfficiency > 0) {
    activityDuration = Math.floor(activityDuration / (1 + gameStore.skillTreeEffects.gatheringEfficiency))
  }
  if (recipe.category === 'crafting' && gameStore.skillTreeEffects.craftingSpeed > 0) {
    activityDuration = Math.floor(activityDuration / (1 + gameStore.skillTreeEffects.craftingSpeed))
  }
  activityDuration = Math.max(1, activityDuration)
  const activity = {
    id: Date.now(),
    recipeId,
    name: recipe.name,
    duration: gameStore.scaledDurationMs(activityDuration),
    completed: false
  }
  const gathering = gameStore.currentActivities.filter(a => a.recipeId.startsWith('gather_')).length
  const crafting = gameStore.currentActivities.filter(a => a.recipeId.startsWith('craft_')).length
  // 如果没有正在进行的活动，立即开始
  if ((gathering + crafting) < gameStore.player.level) {
    activity.startTime = Date.now()
    gameStore.currentActivities.push(activity)
    activityTimer(activity)
    gameStore.addToEventLog(`开始${recipe.name}`)
  } else {
    // 否则加入等待队列
    gameStore.pendingActivities.push(activity)
    gameStore.addToEventLog(`已将${recipe.name}加入等待队列`)
  }
  gameStore.saveGame()
}

// 计算当前效果
const getSkillEffect = (recipe) => {
  // 计算活动持续时间
  let activityDuration = recipe.duration
  if (recipe.category === 'gathering' && gameStore.skillTreeEffects.gatheringEfficiency > 0) {
    activityDuration = Math.floor(activityDuration / (1 + gameStore.skillTreeEffects.gatheringEfficiency))
  }
  if (recipe.category === 'crafting' && gameStore.skillTreeEffects.craftingSpeed > 0) {
    activityDuration = Math.floor(activityDuration / (1 + gameStore.skillTreeEffects.craftingSpeed))
  }
  // 按当前主动操作倍速换算为实际耗时
  return Math.max(1, Math.round(activityDuration / gameStore.playerActionSpeed))
}

const activityTimer = (activity) => {
  activity.timer = setTimeout(() => {
    completeActivity(activity.id)
    // 检查是否有等待中的活动
    startNextActivity()
  }, activity.duration)
}

// 开始下一个活动
const startNextActivity = () => {
  if (gameStore.pendingActivities.length) {
    const nextActivity = gameStore.pendingActivities.shift()
    nextActivity.startTime = Date.now()
    gameStore.currentActivities.push(nextActivity)
    activityTimer(nextActivity)
    gameStore.saveGame()
    gameStore.addToEventLog(`开始${nextActivity.name}`)
  }
}

// 完成活动
const completeActivity = (activityId) => {
  const activityIndex = gameStore.currentActivities.findIndex(a => a.id === activityId)
  if (activityIndex === -1) return false
  const activity = gameStore.currentActivities[activityIndex]
  const recipe = recipes.find(r => r.id === activity.recipeId)
  // 清除定时器
  if (activity.timer) clearTimeout(activity.timer)
  // 移除活动
  gameStore.currentActivities.splice(activityIndex, 1)
  // 应用技能效果到输出资源
  let modifiedOutputs = {}
  // 添加输出资源
  for (const [resource, output] of Object.entries(recipe.outputs)) {
    let amount
    // 处理不同类型的输出格式
    if (Array.isArray(output)) {
      // 如果是[min, max]范围
      const [min, max] = output
      amount = Math.floor(Math.random() * (max - min + 1)) + min
    } else if (typeof output === 'number') {
      // 如果是固定数量
      amount = output
    } else {
      // 其他格式跳过
      continue
    }
    // 应用技能效果
    if (recipe.category === 'gathering') {
      amount = applyGatheringSkillEffects(amount, resource) // 应用采集技能效果
    } else if (recipe.category === 'crafting') {
      modifiedOutputs[resource] = amount // 对于制作活动，先收集所有输出，稍后应用技能效果
    } else if (recipe.category === 'research' && resource === 'techFragment') {
      amount = applyResearchSkillEffects(amount) // 应用研究技能效果
    }
    // 如果不是制作活动，直接添加资源
    if (recipe.category !== 'crafting') {
      gameStore.addResource(resource, amount)
      gameStore.addToEventLog(`获得 ${amount} ${gameStore.getResourceName(resource)}`)
      // 更新成就系统的资源收集计数
      if (gameStore.achievements.resourcesCollected.hasOwnProperty(resource)) {
        gameStore.achievements.resourcesCollected[resource] += amount
      }
    }
  }
  // 对制作活动应用技能效果并添加资源
  if (recipe.category === 'crafting' && Object.keys(modifiedOutputs).length) {
    // 应用制作技能效果
    const finalOutputs = applyCraftingSkillEffects(recipe, modifiedOutputs)
    // 添加最终资源
    for (const [resource, amount] of Object.entries(finalOutputs)) {
      gameStore.addResource(resource, amount)
      gameStore.addToEventLog(`获得 ${amount} ${gameStore.getResourceName(resource)}`)
      // 更新成就系统的资源收集计数
      if (gameStore.achievements.resourcesCollected.hasOwnProperty(resource)) {
        gameStore.achievements.resourcesCollected[resource] += amount
      }
    }
  }
  // 如果是探索活动，增加探索计数
  if (recipe.category === 'exploration') gameStore.achievements.explorationCount += 1
  // 增加相关技能经验
  for (const skill in recipe.skillRequired) gameStore.addSkillExp(skill, 10)
  return true
}

// 应用技能效果到资源收集
const applyGatheringSkillEffects = (baseAmount, resourceType) => {
  let amount = baseAmount
  // 应用采集效率加成
  if (gameStore.skillTreeEffects.gatheringEfficiency > 0) amount *= (1 + gameStore.skillTreeEffects.gatheringEfficiency)
  // 应用产出加成
  if (gameStore.skillTreeEffects.gatheringYield > 0) amount *= (1 + gameStore.skillTreeEffects.gatheringYield)
  // 对特定资源类型应用额外效果
  if (resourceType === 'herb' && gameStore.skillTreeEffects.rareHerbChance > 0) {
    // 有几率获得稀有草药
    if (Math.random() < gameStore.skillTreeEffects.rareHerbChance) {
      gameStore.addResource('rare_herb', 1)
      gameStore.addToEventLog('你的技能帮助你发现了一株稀有草药！')
    }
  }
  return Math.floor(amount)
}

// 应用技能效果到制作活动
const applyCraftingSkillEffects = (recipe, outputs) => {
  let modifiedOutputs = { ...outputs }
  // 应用制作质量加成
  if (gameStore.skillTreeEffects.craftingQuality > 0) {
    // 对于数值型输出，增加产量
    for (const [resource, amount] of Object.entries(modifiedOutputs)) {
      if (typeof amount === 'number') modifiedOutputs[resource] = Math.floor(amount * (1 + gameStore.skillTreeEffects.craftingQuality))
    }
  }
  // 应用额外产出几率
  if (gameStore.skillTreeEffects.extraCraftingOutput > 0 && Math.random() < gameStore.skillTreeEffects.extraCraftingOutput) {
    // 随机选择一种资源增加产量
    const resources = Object.keys(modifiedOutputs)
    if (resources.length) {
      const resource = resources[Math.floor(Math.random() * resources.length)]
      if (typeof modifiedOutputs[resource] === 'number') {
        modifiedOutputs[resource] += 1
        gameStore.addToEventLog(`你的制作技能帮助你获得了额外的 ${gameStore.getResourceName(resource)}！`)
      }
    }
  }
  return modifiedOutputs
}

// 应用技能效果到研究活动
const applyResearchSkillEffects = (techFragment) => {
  let amount = techFragment
  // 应用研究加成
  if (gameStore.skillTreeEffects.techFragmentYield > 0) amount = Math.floor(amount * (1 + gameStore.skillTreeEffects.techFragmentYield))
  // 应用突破性发现几率
  if (gameStore.skillTreeEffects.breakthroughChance > 0 && Math.random() < gameStore.skillTreeEffects.breakthroughChance) {
    amount += 1
    gameStore.addToEventLog('你取得了突破性的研究发现！')
  }
  return amount
}

// 计算活动时间文本
const getActivityDuration = (seconds) => {
  if (seconds < 60) return `${seconds}秒`
  return `${Math.floor(seconds / 60)}分${seconds % 60}秒`
}

// 获取资源输入文本
const getInputText = (inputs) => {
  if (!inputs) return '无消耗'
  return Object.entries(inputs).map(([resource, amount]) => {
    if (resource === 'energy') return `体力x${amount}`
    return `${gameStore.getResourceName(resource)}x${amount}`
  }).join(', ')
}

// 获取资源输出文本
const getOutputText = (outputs) => {
  if (!outputs) return '无产出'
  return Object.entries(outputs).map(([resource, range]) => {
    if (Array.isArray(range)) return `${gameStore.getResourceName(resource)} ${range[0]}~${range[1]}`
    return `${gameStore.getResourceName(resource)}x${range}`
  }).join(', ')
}

// 获取技能要求文本
const getSkillRequirementText = (skillRequired) => {
  if (!skillRequired) return '无要求'
  const skillNames = {
    gathering: '采集',
    crafting: '制作',
    combat: '战斗',
    survival: '生存',
    research: '研究'
  }
  return Object.entries(skillRequired).map(([skill, level]) => {
    return `${skillNames[skill] || skill} Lv.${level}`
  }).join(', ')
}

// 获取技能效果加成文本
const getSkillEffectText = (recipe) => {
  const effects = []
  const category = recipe.category
  if (category === 'gathering') {
    // 采集效率加成
    if (gameStore.skillTreeEffects.gatheringEfficiency > 0) effects.push(`采集效率 +${Math.round(gameStore.skillTreeEffects.gatheringEfficiency * 100)}%`)
    // 采集产出加成
    if (gameStore.skillTreeEffects.gatheringYield > 0) effects.push(`产出增加 +${Math.round(gameStore.skillTreeEffects.gatheringYield * 100)}%`)
    // 体力消耗减少
    if (gameStore.skillTreeEffects.gatheringEnergyCost < 0) effects.push(`体力消耗 ${Math.round(gameStore.skillTreeEffects.gatheringEnergyCost * 100)}%`)
    // 稀有资源几率
    if (recipe.id.includes('herb') && gameStore.skillTreeEffects.rareHerbChance > 0) effects.push(`稀有草药几率 +${Math.round(gameStore.skillTreeEffects.rareHerbChance * 100)}%`)
  } else if (category === 'crafting') {
    // 制作速度加成
    if (gameStore.skillTreeEffects.craftingSpeed > 0) effects.push(`制作速度 +${Math.round(gameStore.skillTreeEffects.craftingSpeed * 100)}%`)
    // 资源节约几率
    if (gameStore.skillTreeEffects.resourceSaving > 0) effects.push(`资源节约几率 +${Math.round(gameStore.skillTreeEffects.resourceSaving * 100)}%`)
    // 额外产出几率
    if (gameStore.skillTreeEffects.extraCraftingOutput > 0) effects.push(`额外产出几率 +${Math.round(gameStore.skillTreeEffects.extraCraftingOutput * 100)}%`)
    // 工具耐久度
    if (recipe.id.includes('tool') && gameStore.skillTreeEffects.toolDurability > 0) effects.push(`工具耐久度 +${Math.round(gameStore.skillTreeEffects.toolDurability * 100)}%`)
  } else if (category === 'research') {
    // 研究速度加成
    if (gameStore.skillTreeEffects.researchSpeed > 0) effects.push(`研究速度 +${Math.round(gameStore.skillTreeEffects.researchSpeed * 100)}%`)
    // 科技碎片产出
    if (gameStore.skillTreeEffects.techFragmentYield > 0) effects.push(`科技碎片产出 +${Math.round(gameStore.skillTreeEffects.techFragmentYield * 100)}%`)
    // 突破性发现几率
    if (gameStore.skillTreeEffects.breakthroughChance > 0) effects.push(`突破性发现几率 +${Math.round(gameStore.skillTreeEffects.breakthroughChance * 100)}%`)
  }
  // 通用体力消耗减少
  if (gameStore.skillTreeEffects.energyConsumption < 0 && !effects.some(e => e.includes('体力消耗'))) effects.push(`体力消耗 ${Math.round(gameStore.skillTreeEffects.energyConsumption * 100)}%`)
  return effects.length ? effects.join('，') : '无加成效果'
}

// 活动进度和时间的响应式数据
const activityProgress = ref({})
const activityRemainingTime = ref({})

// 更新所有进行中活动的进度和时间
const updateActivitiesStatus = () => {
  gameStore.currentActivities.forEach(activity => {
    const now = Date.now()
    const elapsed = now - activity.startTime
    const progress = Math.min(100, (elapsed / activity.duration) * 100)
    if (progress >= 100) {
      completeActivity(activity.id)
      startNextActivity()
      return
    }
    activityProgress.value[activity.id] = progress
    const remaining = Math.max(0, activity.duration - elapsed)
    const seconds = Math.floor(remaining / 1000)
    activityRemainingTime.value[activity.id] = seconds < 60 ? `${seconds}秒` : `${Math.floor(seconds / 60)}分${seconds % 60}秒`
  })
}

// 计算进行中的活动完成百分比
const getActivityProgress = (activity) => {
  if (activityProgress.value[activity.id] !== undefined) return activityProgress.value[activity.id]
  // 初始计算
  const now = Date.now()
  const elapsed = now - activity.startTime
  const progress = Math.min(100, (elapsed / activity.duration) * 100)
  return progress
}

// 计算活动剩余时间
const getActivityRemainingTime = (activity) => {
  if (activityRemainingTime.value[activity.id] !== undefined) return activityRemainingTime.value[activity.id]
  // 初始计算
  const now = Date.now()
  const elapsed = now - activity.startTime
  const remaining = Math.max(0, activity.duration - elapsed)
  const seconds = Math.floor(remaining / 1000)
  if (seconds < 60) return `${seconds}秒`
  return `${Math.floor(seconds / 60)}分${seconds % 60}秒`
}

// 启动活动状态更新定时器
const startActivityTimer = () => {
  if (activityTimerId.value) return
  // 每秒更新一次活动状态
  activityTimerId.value = setInterval(() => {
    if (gameStore.gameState === 'playing' && gameStore.currentActivities.length) updateActivitiesStatus()
  }, 1000)
}

// 取消活动
const cancelActivity = (activityId) => {
  // 先检查当前活动
  const currentIndex = gameStore.currentActivities.findIndex(a => a.id === activityId)
  if (currentIndex !== -1) {
    const activity = gameStore.currentActivities[currentIndex]
    const recipe = recipes.find(r => r.id === activity.recipeId)
    // 返还资源
    if (recipe) {
      // 返还体力
      if (recipe.inputs.energy) {
        let energyAmount = recipe.inputs.energy
        if (recipe.category === 'gathering' && gameStore.skillTreeEffects.gatheringEnergyCost < 0)
          energyAmount = Math.floor(energyAmount * (1 + gameStore.skillTreeEffects.gatheringEnergyCost))
        if (gameStore.skillTreeEffects.energyConsumption < 0)
          energyAmount = Math.floor(energyAmount * (1 + gameStore.skillTreeEffects.energyConsumption))
        energyAmount = Math.max(1, energyAmount)
        gameStore.player.energy = Math.min(gameStore.player.maxEnergy, gameStore.player.energy + energyAmount)
      }
      // 返还其他资源
      for (const [resource, amount] of Object.entries(recipe.inputs)) {
        if (resource !== 'energy') {
          gameStore.addResource(resource, amount)
        }
      }
    }
    // 移除活动
    if (activity.timer) clearTimeout(activity.timer)
    gameStore.currentActivities.splice(currentIndex, 1)
    gameStore.addToEventLog(`取消了${activity.name}活动并返还了资源`)
    gameStore.saveGame()
    // 检查并启动等待队列中的下一个活动
    startNextActivity()
  }
  // 检查等待队列
  const pendingIndex = gameStore.pendingActivities.findIndex(a => a.id === activityId)
  if (pendingIndex !== -1) {
    const activity = gameStore.pendingActivities[pendingIndex]
    const recipe = recipes.find(r => r.id === activity.recipeId)
    // 返还资源
    if (recipe) {
      // 返还体力
      if (recipe.inputs.energy) {
        let energyAmount = recipe.inputs.energy
        if (recipe.category === 'gathering' && gameStore.skillTreeEffects.gatheringEnergyCost < 0)
          energyAmount = Math.floor(energyAmount * (1 + gameStore.skillTreeEffects.gatheringEnergyCost))
        if (gameStore.skillTreeEffects.energyConsumption < 0)
          energyAmount = Math.floor(energyAmount * (1 + gameStore.skillTreeEffects.energyConsumption))
        energyAmount = Math.max(1, energyAmount)
        gameStore.player.energy = Math.min(gameStore.player.maxEnergy, gameStore.player.energy + energyAmount)
      }
      // 返还其他资源
      for (const [resource, amount] of Object.entries(recipe.inputs)) {
        if (resource !== 'energy') {
          gameStore.addResource(resource, amount)
        }
      }
    }
    gameStore.pendingActivities.splice(pendingIndex, 1)
    gameStore.addToEventLog(`取消了等待中的${activity.name}活动并返还了资源`)
    gameStore.saveGame()
  }
}

// 组件挂载时启动定时器
onMounted(() => startActivityTimer())

// 组件卸载时清除定时器
onUnmounted(() => {
  if (activityTimerId.value) {
    clearInterval(activityTimerId.value)
    activityTimerId.value = null
  }
})

const currentActivities = computed(() =>
  gameStore.currentActivities.filter(a => {
    const recipe = recipes.find(r => r.id === a.recipeId)
    return recipe && ['gathering', 'crafting'].includes(recipe.category)
  })
)

const pendingActivities = computed(() =>
  gameStore.pendingActivities.filter(a => {
    const recipe = recipes.find(r => r.id === a.recipeId)
    return recipe && ['gathering', 'crafting'].includes(recipe.category)
  })
)

// 切换活动卡片紧凑/宽松模式
const toggleLayoutMode = () => {
  gameStore.settings.activityLayoutMode =
    gameStore.settings.activityLayoutMode === 'compact' ? 'relaxed' : 'compact'
  // 立即持久化，刷新后保留
  gameStore.saveGame()
}

// ===== 制作卡「加成」截断详情浮窗（仅制作 tab，采集不启用）=====
const detailRecipe = ref(null)
const detailVisible = ref(false)
// 记录每个配方加成文字是否被截断：{ [recipeId]: boolean }
const bonusOverflow = reactive({})
const bonusRefs = {}

// 统一测量：scrollWidth > clientWidth 即被 ellipsis 截断
const measureBonusOverflow = () => {
  nextTick(() => {
    for (const [id, el] of Object.entries(bonusRefs)) {
      if (el && el.scrollWidth > el.clientWidth + 1) bonusOverflow[id] = true
      else bonusOverflow[id] = false
    }
  })
}

// 收集加成 span 的 DOM 引用
const setBonusRef = (id) => (el) => {
  if (el) bonusRefs[id] = el
  else delete bonusRefs[id]
}

// 打开详情浮窗（仅被截断的加成可点）
const openBonusDetail = (recipe) => {
  if (!bonusOverflow[recipe.id]) return
  detailRecipe.value = recipe
  detailVisible.value = true
}

// 加成完整文本（按当前技能效果实时计算）
const detailBonusText = computed(() => {
  if (!detailRecipe.value) return ''
  return getSkillEffectText(detailRecipe.value)
})

// 在技能效果变化时重新测量（技能升级会改变加成文案长度）
watch(
  () => JSON.stringify(gameStore.skillTreeEffects),
  () => measureBonusOverflow()
)

// 首次渲染后测量
onMounted(() => {
  measureBonusOverflow()
})
</script>
<template>
  <el-scrollbar class="activity-panel">
    <div class="current-activities" v-if="currentActivities.length || pendingActivities.length">
      <h4>活动队列</h4>
      <el-scrollbar max-height="260" always>
        <div class="activity-list" :class="`layout-${gameStore.settings.activityLayoutMode}`">
          <div v-for="activity in currentActivities" :key="activity.id" class="activity-card in-progress">
            <div class="activity-header">
              <div class="activity-name">{{ activity.name }}</div>
              <div class="activity-time">剩余: {{ getActivityRemainingTime(activity) }}</div>
            </div>
            <el-progress :percentage="getActivityProgress(activity)" :stroke-width="10" :show-text="false" />
            <div class="activity-actions">
              <el-button style="width: 100%;margin-top: 5px;" type="danger" size="small"
                @click="cancelActivity(activity.id)" :disabled="!gameStore.canAct">
                取消
              </el-button>
            </div>
          </div>
          <div v-for="activity in pendingActivities" :key="activity.id" class="activity-card pending">
            <div class="activity-header">
              <div class="activity-name">{{ activity.name }}</div>
              <div class="activity-time">等待中</div>
            </div>
            <el-progress :percentage="0" :stroke-width="10" :show-text="false" status="warning" />
            <div class="activity-actions">
              <el-button style="width: 100%;margin-top: 5px;" type="danger" size="small"
                @click="cancelActivity(activity.id)" :disabled="!gameStore.canAct">
                取消
              </el-button>
            </div>
          </div>
        </div>
      </el-scrollbar>
    </div>
    <div class="available-activities">
      <h4 class="available-activities-header">
        <span>可用活动</span>
        <el-button
          size="small"
          :type="gameStore.resting ? 'warning' : (gameStore.canSleep ? 'primary' : 'success')"
          @click="gameStore.toggleRest()"
          :title="gameStore.resting
            ? (gameStore.restMode === 'sleep' ? '结束睡眠（6点自动醒）' : '结束小鼾（约1小时自动醒）')
            : (gameStore.canSleep ? '开始睡眠：大幅恢复体力与健康，暂停食物和水消耗（6点自动醒，期间无法主动行动）' : (gameStore.hasShelter ? '白天打个小盹，约1小时自动醒，小幅恢复' : '露天小憩，约1小时自动醒，恢复更弱'))"
          style="margin-right:8px"
        >
          <template v-if="gameStore.resting">
            {{ gameStore.restMode === 'sleep' ? '🛌 结束睡眠(6点醒)' : '😪 结束小鼾' }}
          </template>
          <template v-else>
            {{ gameStore.canSleep ? '🛌 睡眠' : '😪 小鼾' }}
          </template>
        </el-button>
        <el-button
          size="small"
          link
          type="primary"
          @click="toggleLayoutMode"
          :title="gameStore.settings.activityLayoutMode === 'compact' ? '切换为宽松模式（按钮独占一行、详情更宽松）' : '切换为紧凑模式（按钮贴右侧、详情更紧凑）'"
        >
          {{ gameStore.settings.activityLayoutMode === 'compact' ? '切换宽松模式' : '切换紧凑模式' }}
        </el-button>
      </h4>
      <el-tabs v-model="activityTabs" @tab-change="measureBonusOverflow">
        <el-tab-pane label="采集" name="gathering">
          <div class="activity-list" :class="`layout-${gameStore.settings.activityLayoutMode}`">
            <div v-for="recipe in gatheringActivities" :key="recipe.id"
                 class="activity-card"
                 :class="`layout-${gameStore.settings.activityLayoutMode}`">
              <div class="activity-header">
                <div class="activity-name">{{ recipe.name }}</div>
                <div class="activity-time">{{ getActivityDuration(getSkillEffect(recipe)) }}</div>
              </div>
              <div class="activity-details">
                <div class="activity-inputs">消耗: {{ getInputText(recipe.inputs) }}</div>
                <div class="activity-requirements">需求: {{ getSkillRequirementText(recipe.skillRequired) }}</div>
                <div class="activity-output-row">
                  <span class="activity-outputs">产出: {{ getOutputText(recipe.outputs) }}</span>
                  <span class="activity-requirements" v-if="getSkillEffectText(recipe) !== '无加成效果'">
                    加成: {{ getSkillEffectText(recipe) }}
                  </span>
                  <div class="activity-actions">
                    <el-button type="primary" size="small" @click="startActivity(recipe.id)"
                      :disabled="!hasEnoughResources(recipe) || !gameStore.canAct">
                      {{ hasEnoughResources(recipe) ? '开始' : '资源不足' }}
                    </el-button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </el-tab-pane>
        <el-tab-pane label="制作" name="crafting">
          <div class="activity-list" :class="`layout-${gameStore.settings.activityLayoutMode}`">
            <div v-for="recipe in craftingActivities" :key="recipe.id"
                 class="activity-card"
                 :class="`layout-${gameStore.settings.activityLayoutMode}`">
              <div class="activity-header">
                <div class="activity-name">{{ recipe.name }}</div>
                <div class="activity-time">{{ getActivityDuration(getSkillEffect(recipe)) }}</div>
              </div>
              <div class="activity-details">
                <div class="activity-inputs">消耗: {{ getInputText(recipe.inputs) }}</div>
                <div class="activity-requirements">需求: {{ getSkillRequirementText(recipe.skillRequired) }}</div>
                <div class="activity-output-row">
                  <span class="activity-outputs">产出: {{ getOutputText(recipe.outputs) }}</span>
                  <span :ref="setBonusRef(recipe.id)" class="activity-requirements bonus-text"
                        :class="{ 'bonus-clickable': bonusOverflow[recipe.id] }"
                        v-if="getSkillEffectText(recipe) !== '无加成效果'"
                        @click="openBonusDetail(recipe)">
                    加成: {{ getSkillEffectText(recipe) }}
                  </span>
                  <div class="activity-actions">
                    <el-button type="primary" size="small" @click="startActivity(recipe.id)"
                      :disabled="!hasEnoughResources(recipe) || !gameStore.canAct">
                      {{ hasEnoughResources(recipe) ? '开始' : '资源不足' }}
                    </el-button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </el-tab-pane>
      </el-tabs>
    </div>

    <!-- 加成详情浮窗：上下居中、宽度自适应屏幕、两端贴边时文字留边距 -->
    <el-dialog v-model="detailVisible" align-center append-to-body
      :width="isNarrow ? '94%' : '560px'" class="bonus-detail-dialog"
      title="加成详情">
      <div class="bonus-detail-body" v-if="detailRecipe">
        <div class="bonus-detail-name">{{ detailRecipe.name }}</div>
        <div class="bonus-detail-line">
          <span class="bonus-detail-label">技能需求：</span>
          <span>{{ getSkillRequirementText(detailRecipe.skillRequired) }}</span>
        </div>
        <div class="bonus-detail-line">
          <span class="bonus-detail-label">全部加成：</span>
          <span>{{ detailBonusText }}</span>
        </div>
        <div class="bonus-detail-line">
          <span class="bonus-detail-label">耗时：</span>
          <span>{{ getActivityDuration(getSkillEffect(detailRecipe)) }}</span>
        </div>
      </div>
    </el-dialog>
  </el-scrollbar>
</template>

<style scoped>
/* 添加等待中活动的样式 */
.activity-card.pending {
  border-left: 4px solid #E6A23C;
  opacity: 0.8;
}

.activity-panel {
  background-color: var(--el-bg-color-overlay);
  border-radius: 4px;
  padding: 15px;
  height: 100%;
  display: flex;
  flex-direction: column;
}

.activity-panel h3 {
  margin-top: 0;
  margin-bottom: 15px;
}

.current-activities {
  margin-bottom: 20px;
}

.activity-list {
  display: grid;
  gap: 15px;
  margin: 10px;
}

/* 宽松：卡片宽一些（默认 250px），一行摆得少 */
.activity-list.layout-relaxed {
  grid-template-columns: repeat(auto-fill, minmax(250px, 1fr));
}

/* 紧凑：卡片列最小宽度压到 ~200px，一行能摆两列 */
.activity-list.layout-compact {
  grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
  gap: 10px;
  margin: 6px;
}

/* —— 活动卡片：紧凑/宽松 双模式 ——
   结构（两套模式相同）：
     .activity-header    标题左 + 耗时右
     .activity-details
       .activity-inputs       消耗
       .activity-requirements 需求
       .activity-output-row   产出(可含加成) + 末尾 .activity-actions 按钮
*/
.activity-card {
  background-color: var(--el-bg-color);
  border-radius: 4px;
  box-shadow: 0 2px 12px 0 rgba(0, 0, 0, 0.1);
  transition: transform 0.2s ease;
}

.activity-card:hover {
  transform: translateY(-2px);
}

.activity-card.in-progress {
  border-left: 4px solid #409EFF;
}

/* —— 公共：头部 & 详情行 —— */
.activity-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.activity-name {
  font-weight: bold;
}

.activity-time {
  color: var(--el-text-color-secondary);
}

.activity-details {
  color: var(--el-text-color-secondary);
}

.activity-output-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
}

.activity-output-row > span {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.activity-actions {
  flex: 0 0 auto;
}

/* ===== 紧凑模式：目标高度 ~115px ===== */
.activity-card.layout-compact {
  padding: 8px 10px;
}

.activity-card.layout-compact .activity-header {
  margin-bottom: 2px;
  font-size: 0.92em;
}

.activity-card.layout-compact .activity-time {
  font-size: 0.78em;
}

.activity-card.layout-compact .activity-details {
  font-size: 0.82em;
  line-height: 1.35;
}

.activity-card.layout-compact .activity-inputs,
.activity-card.layout-compact .activity-requirements {
  margin-bottom: 1px;
}

/* ===== 宽松模式（原版风格）：目标高度 ~150px ===== */
.activity-card.layout-relaxed {
  padding: 12px;
}

.activity-card.layout-relaxed .activity-header {
  margin-bottom: 6px;
}

.activity-card.layout-relaxed .activity-time {
  font-size: 0.8em;
}

.activity-card.layout-relaxed .activity-details {
  font-size: 0.88em;
  line-height: 1.55;
}

.activity-card.layout-relaxed .activity-inputs,
.activity-card.layout-relaxed .activity-requirements {
  margin-bottom: 2px;
}

/* —— 标题 —— */
.available-activities-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin: 0 0 8px;
}

.available-activities-header span {
  font-size: 0.95em;
  font-weight: 600;
}

.available-activities {
  flex: 1;
  overflow-y: auto;
}

/* —— 移动端：紧凑模式下详情允许换行 —— */
@media (max-width: 768px) {
  .activity-panel {
    padding: 10px;
    height: auto;
  }

  /* 手机竖屏：宽松模式保持单列 */
  .activity-list {
    grid-template-columns: 1fr;
    gap: 8px;
    margin: 6px;
  }

  /* 手机竖屏紧凑双列规则见 App.vue 全局块（需带 .mobile-layout 祖先，scoped 无法表达），
     避免影响桌面 UA 下窄屏的 PC 三栏活动页 */

  .activity-card.layout-compact {
    padding: 6px;
  }

  .activity-card.layout-compact .activity-details {
    font-size: 0.72em;
    line-height: 1.3;
  }

  .activity-card.layout-compact .activity-output-row {
    flex-wrap: wrap;
  }

  /* 手机竖屏：宽松模式按钮调高一点 */
  .activity-card.layout-relaxed .activity-actions :deep(.el-button) {
    height: 36px;
    line-height: 34px;
  }

  .available-activities {
    overflow-y: visible;
  }
}

/* ===== 加成截断可点提示 & 详情浮窗 ===== */
.bonus-text.bonus-clickable {
  cursor: pointer;
  text-decoration: underline dashed;
  text-underline-offset: 2px;
}

.bonus-detail-dialog :deep(.el-dialog__body) {
  padding: 12px 18px 18px;
}
.bonus-detail-body {
  line-height: 1.8;
  font-size: 13px;
  color: var(--el-text-color-regular);
  /* 两端贴边时，文字两侧留边距 */
  padding: 0 2px;
  overflow-wrap: anywhere;
  word-break: break-word;
}
.bonus-detail-name {
  font-weight: 600;
  font-size: 14px;
  color: var(--el-text-color-primary);
  margin-bottom: 8px;
}
.bonus-detail-line {
  margin-bottom: 4px;
}
.bonus-detail-label {
  color: var(--el-text-color-secondary);
}
</style>
