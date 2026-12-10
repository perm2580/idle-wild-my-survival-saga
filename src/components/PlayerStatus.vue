<script setup>
import { computed, ref } from 'vue'
import { useGameStore } from '../stores/gameStore'
import { skills } from '../plugins/skillTree'

const gameStore = useGameStore()

// 技能信息是否折叠（默认展开，可点击标题收起）
const skillsExpanded = ref(true)

// 计算玩家属性百分比
const healthPercentage = computed(() => {
	return Math.min(100, (gameStore.player.health / gameStore.player.maxHealth) * 100)
})

const energyPercentage = computed(() => {
	return Math.min(100, (gameStore.player.energy / gameStore.player.maxEnergy) * 100)
})

// 计算健康状态文本和颜色
const healthStatus = computed(() => {
	if (healthPercentage.value > 70) return { text: '健康', color: '#67C23A' }
	if (healthPercentage.value > 30) return { text: '受伤', color: '#E6A23C' }
	return { text: '危险', color: '#F56C6C' }
})

// 计算体力状态文本和颜色
const energyStatus = computed(() => {
	if (energyPercentage.value > 70) return { text: '精力充沛', color: '#67C23A' }
	if (energyPercentage.value > 30) return { text: '有些疲惫', color: '#E6A23C' }
	return { text: '精疲力尽', color: '#F56C6C' }
})

// 计算玩家技能总和
const totalSkillLevel = computed(() => {
  const validSkills = Object.values(gameStore.newSkills).map((item, index) => {
    if (typeof item === 'string') {
      return Object.values(skills)[index]
    }
    return item
  })
  return validSkills.reduce((sum, skill) => sum + skill.level, 0)
})

const plusPlayerHealth = () => {
	if (!gameStore.resources.medicine) {
		ElMessage.error('药品不足')
		return
	}
	if (gameStore.player.health === gameStore.player.maxHealth) {
		ElMessage.error('暂时不需要药品恢复健康')
		return
	}
	const healAmount = Math.min(Math.floor(gameStore.player.maxHealth * 0.1), gameStore.player.maxHealth)
	gameStore.player.health += healAmount
	gameStore.resources.medicine -= 1
	gameStore.addToEventLog('你使用了药品，恢复了10%健康')
}

// 提升人口
const checkLevelUp = () => {
	while (gameStore.player.exp >= gameStore.player.expToNextLevel) {
		gameStore.player.exp -= gameStore.player.expToNextLevel
		gameStore.player.level += 1
		// 增加下一级所需经验
		gameStore.player.expToNextLevel = Math.floor(gameStore.player.expToNextLevel * 1.5)
		// 升级奖励
		gameStore.player.maxHealth += gameStore.player.maxHealth * 0.05
		gameStore.player.health = gameStore.player.maxHealth
		gameStore.player.maxEnergy += gameStore.player.maxEnergy * 0.05
		gameStore.player.energy = gameStore.player.maxEnergy
		gameStore.addToEventLog(`幸存者增加了！当前幸存者: ${gameStore.player.level}人`)
	}
}
</script>

<template>
	<div class="player-status">
		<!-- 三个核心信息卡：幸存者 / 健康 / 体力，占一行；左上图标+文字，右上现值/总值，进度条三色 -->
		<div class="stat-row">
			<div class="stat-item stat-survivor">
				<div class="stat-head">
					<div class="stat-title">
						<span class="stat-icon">👨‍🔧</span>
						<span>幸存者</span>
						<span class="stat-icon-plus" @click="checkLevelUp"
							v-if="gameStore.player.exp >= gameStore.player.expToNextLevel">
							<el-icon><Plus /></el-icon>
						</span>
					</div>
					<div class="stat-value">{{ gameStore.player.level }}<span class="stat-total">/人</span></div>
				</div>
				<el-progress :percentage="Math.min(100, (gameStore.player.exp / gameStore.player.expToNextLevel) * 100)"
					:show-text="false" :stroke-width="7" color="#8e44ad" />
			</div>
			<div class="stat-item stat-health">
				<div class="stat-head">
					<div class="stat-title">
						<span class="stat-icon">❤️</span>
						<span>健康</span>
						<span class="stat-icon-plus" @click="plusPlayerHealth"
							v-if="gameStore.player.health !== gameStore.player.maxHealth">
							<el-icon><Plus /></el-icon>
						</span>
					</div>
					<div class="stat-value">{{ Math.floor(gameStore.player.health) }}<span class="stat-total">/{{ Math.floor(gameStore.player.maxHealth) }}</span></div>
				</div>
				<el-progress :percentage="healthPercentage" color="#f56c6c" :stroke-width="7" :show-text="false" />
			</div>
			<div class="stat-item stat-energy">
				<div class="stat-head">
					<div class="stat-title">
						<span class="stat-icon">⚡</span>
						<span>体力</span>
					</div>
					<div class="stat-value">{{ Math.floor(gameStore.player.energy) }}<span class="stat-total">/{{ Math.floor(gameStore.player.maxEnergy) }}</span></div>
				</div>
				<el-progress :percentage="energyPercentage" color="#409eff" :stroke-width="7" :show-text="false" />
			</div>
		</div>

		<div class="player-skills">
			<h4 class="skills-toggle" @click="skillsExpanded = !skillsExpanded">
				<span class="skills-caret" :class="{ collapsed: !skillsExpanded }">▾</span>
				技能 <span class="skill-total">(总等级: {{ totalSkillLevel }})</span>
			</h4>
			<div class="skill-grid" v-show="skillsExpanded">
				<div v-for="(item, index) in Object.values(gameStore.newSkills)" :key="index" class="skill-item">
					<div class="skill-name">{{ gameStore.getResourceName(item.name) }}</div>
					<div class="skill-level">Lv.{{ item.level }}</div>
					<div class="skill-progress-bar">
						<div class="progress-fill" :style="{ width: (item.exp / item.expToNextLevel) * 100 + '%' }"></div>
					</div>
				</div>
			</div>
		</div>
		<div class="survival-info">
			<div class="survival-item">
				<span class="survival-icon">📅</span>
				<span>生存天数: {{ gameStore.player.days }}</span>
			</div>
			<div class="survival-item">
				<span class="survival-icon">🔄</span>
				<span>四季循环: {{ Math.floor(gameStore.player.days / 120) }}</span>
			</div>
		</div>
	</div>
</template>

<style scoped>
.player-status {
	background-color: var(--el-bg-color-overlay);
	border-radius: 4px;
	padding: 15px;
}

/* 三个核心信息卡占一行 */
.stat-row {
	display: grid;
	grid-template-columns: repeat(3, minmax(0, 1fr));
	gap: 8px;
	margin-bottom: 14px;
}

.stat-item {
	min-width: 0;
	padding: 8px 9px;
	border-radius: 8px;
	background: var(--el-fill-color-light);
	border: 1px solid var(--el-border-color-lighter);
	transition: padding .18s;
}
.stat-survivor .stat-value { color: #8e44ad; }
.stat-health .stat-value { color: #f56c6c; }
.stat-energy .stat-value { color: #409eff; }

.stat-head {
	display: flex;
	flex-direction: column;
	gap: 3px;
	margin-bottom: 6px;
}

.stat-title {
	display: flex;
	align-items: center;
	gap: 4px;
	font-size: .82em;
	color: var(--el-text-color-regular);
	white-space: nowrap;
}

.stat-icon {
	font-size: 1.1em;
	line-height: 1;
}

.stat-value {
	font-size: 1.05em;
	font-weight: 800;
	line-height: 1.1;
}
.stat-total {
	font-size: .72em;
	font-weight: 500;
	color: var(--el-text-color-secondary);
}

.stat-icon-plus {
	display: inline-flex;
	align-items: center;
	margin-left: 2px;
	cursor: pointer;
	color: var(--el-color-primary);
}

.stat-status {
	font-size: 0.8em;
	text-align: right;
	margin-top: 2px;
	font-weight: bold;
}

.player-skills h4 {
	margin-top: 0;
	margin-bottom: 10px;
	display: flex;
	align-items: center;
}

/* 技能标题可点击折叠 */
.skills-toggle {
	cursor: pointer;
	user-select: none;
}
.skills-caret {
	display: inline-block;
	margin-right: 4px;
	transition: transform .18s;
}
.skills-caret.collapsed {
	transform: rotate(-90deg);
}

.skill-total {
	font-size: 0.8em;
	color: var(--el-text-color-secondary);
	margin-left: 10px;
	font-weight: normal;
}

.skill-grid {
	display: grid;
	grid-template-columns: repeat(3, 1fr);
	gap: 10px;
}

.skill-item {
	background-color: var(--el-bg-color);
	padding: 8px;
	border-radius: 4px;
	display: flex;
	flex-wrap: wrap;
	justify-content: space-between;
	align-items: center;
}

.skill-name {
	font-size: 0.9em;
}

.skill-level {
	font-weight: bold;
	color: #409EFF;
}

.skill-progress-bar {
	height: 4px;
	width: 100%;
	background-color: var(--el-border-color-lighter);
	border-radius: 2px;
	overflow: hidden;
	margin: 2px 0;
}

.progress-fill {
	height: 100%;
	background-color: var(--el-color-primary);
	border-radius: 2px;
}

.survival-info {
	margin-top: 20px;
	display: flex;
	justify-content: space-between;
}

.survival-item {
	display: flex;
	align-items: center;
}

.survival-icon {
	margin-right: 8px;
}

@media (max-width: 768px) {
	.player-status {
		padding: 10px;
	}

	/* 三信息卡占一行：更紧凑的间距与字号 */
	.stat-row {
		gap: 6px;
		margin-bottom: 10px;
	}

	.stat-item {
		padding: 7px 6px;
	}

	.stat-title {
		font-size: .74em;
		gap: 2px;
	}

	.stat-value {
		font-size: .92em;
	}

	.skill-grid {
		grid-template-columns: repeat(3, minmax(0, 1fr));
		gap: 5px;
	}

	.skill-item {
		padding: 6px 4px;
	}

	.survival-info {
		margin-top: 10px;
		gap: 10px;
	}

	/* 跟随固定区 compact：页面滚动时个人信息卡同步缩小（尺寸写死，无过渡抖动） */
	:global(html.vw-compact) .stat-item {
		padding: 4px 5px;
	}
	:global(html.vw-compact) .stat-head {
		flex-direction: row;
		align-items: center;
		justify-content: space-between;
		gap: 4px;
		margin-bottom: 3px;
	}
	:global(html.vw-compact) .stat-title {
		font-size: .68em;
	}
	:global(html.vw-compact) .stat-value {
		font-size: .8em;
	}
	:global(html.vw-compact) .survival-info {
		display: none;
	}
}
</style>