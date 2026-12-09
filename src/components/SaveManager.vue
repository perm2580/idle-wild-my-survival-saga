<script setup>
import { computed, ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { saveAs } from 'file-saver'
import { useGameStore, MANUAL_SAVE_SLOTS, AUTO_SAVE_SLOT } from '../stores/gameStore'
import { readSave, writeSave, deleteSave } from '../plugins/saveApi'
import { decryptData } from '../plugins/crypto'

const gameStore = useGameStore()

const drawerVisible = ref(false)
const slots = ref([])
const loading = ref(false)
const legacyVisible = ref(false)
const legacySlot = ref('1')

const currentSlot = computed(() => gameStore.currentSlot)
const serverOnline = computed(() => gameStore.serverOnline)

// 抽屉宽度：移动端占九成，桌面固定 420px
const drawerSize = computed(() => (window.innerWidth < 768 ? '90%' : '420px'))

const refresh = async () => {
  loading.value = true
  try {
    const list = await gameStore.listSlots()
    const map = new Map(list.map((item) => [item.slot, item]))
    slots.value = MANUAL_SAVE_SLOTS.map((slot) => map.get(slot) || { slot, exists: false })
  } finally {
    loading.value = false
  }
}

const openDrawer = () => {
  drawerVisible.value = true
  refresh()
}

// 统一的二次确认
const confirmAction = (message, title = '请确认') =>
  ElMessageBox.confirm(message, title, {
    type: 'warning',
    confirmButtonText: '确定',
    cancelButtonText: '取消',
    distinguishCancelAndClose: true,
  })
    .then(() => true)
    .catch(() => false)

const formatTime = (iso) => {
  if (!iso) return ''
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  const pad = (value) => String(value).padStart(2, '0')
  return `${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

const slotSummary = (slot) => {
  if (!slot.exists) return '空档位'
  const day = slot.days ? `第 ${slot.days} 天` : '进度未知'
  const level = slot.level ? `Lv.${slot.level}` : ''
  const time = formatTime(slot.savedAt)
  return [day, level, time && `保存于 ${time}`].filter(Boolean).join(' · ')
}

// 保存到档位
const handleSave = async (slot) => {
  const ok = await confirmAction(
    slot.exists ? `档位 ${slot.slot} 已有存档，保存将覆盖旧进度，确定保存吗？` : `确定保存到档位 ${slot.slot} 吗？`,
    '保存存档'
  )
  if (!ok) return
  try {
    await gameStore.saveSlot(slot.slot)
    ElMessage.success(`已保存到档位 ${slot.slot}`)
    await refresh()
  } catch (error) {
    ElMessage.error(`保存失败：${error.message}`)
  }
}

// 读取档位
const handleLoad = async (slot) => {
  if (!slot.exists) return
  const ok = await confirmAction(`读取档位 ${slot.slot} 将覆盖当前进度，确定读取吗？`, '读取存档')
  if (!ok) return
  try {
    await gameStore.loadSlot(slot.slot)
    ElMessage.success(`已读取档位 ${slot.slot}`)
    drawerVisible.value = false
  } catch (error) {
    ElMessage.error(`读取失败：${error.message}`)
  }
}

// 删除档位
const handleDelete = async (slot) => {
  if (!slot.exists) return
  const ok = await confirmAction(`删除后档位 ${slot.slot} 的存档将无法恢复，确定删除吗？`, '删除存档')
  if (!ok) return
  try {
    await gameStore.deleteSlot(slot.slot)
    ElMessage.success(`已删除档位 ${slot.slot}`)
    await refresh()
  } catch (error) {
    ElMessage.error(`删除失败：${error.message}`)
  }
}

// 导出当前档位
const handleExport = async () => {
  const ok = await confirmAction(`导出档位 ${currentSlot.value} 的存档文件吗？`, '导出存档')
  if (!ok) return
  try {
    const { payload } = await readSave(currentSlot.value)
    saveAs(
      new Blob([payload], { type: 'application/json' }),
      `${__APP_TITLE__}-档位${currentSlot.value}-${new Date().toISOString().slice(0, 10)}.json`
    )
    ElMessage.success('存档已导出')
  } catch (error) {
    ElMessage.error(`导出失败：${error.message}`)
  }
}

// 导入前确认
const beforeImport = async () => {
  return confirmAction(`导入存档将覆盖档位 ${currentSlot.value} 的现有进度，确定导入吗？`, '导入存档')
}

// 导入存档到当前档位
const handleImport = async (data) => {
  try {
    const text = await data.file.text()
    let payload = ''
    try {
      const parsed = JSON.parse(text)
      payload = typeof parsed === 'string' ? parsed : parsed.payload || ''
    } catch {
      payload = text
    }
    payload = (payload || '').trim().replace(btoa(`+++${__APP_NAME__}`), '')
    if (!payload) throw new Error('文件内容不是有效存档')
    const state = decryptData(payload)
    const meta = {
      days: state?.gameTime?.day || 0,
      level: state?.player?.level || 1,
      version: __APP_VERSION__,
    }
    await writeSave(currentSlot.value, payload, meta)
    await gameStore.loadSlot(currentSlot.value)
    ElMessage.success('存档已导入并读取')
    await refresh()
  } catch (error) {
    ElMessage.error(`导入失败：${error.message}`)
  }
}

// 旧版单档存档迁移
const openLegacyDialog = () => {
  legacySlot.value = currentSlot.value || '1'
  legacyVisible.value = true
}

const confirmLegacyMigration = async () => {
  try {
    await gameStore.migrateLegacySave(legacySlot.value)
    await gameStore.loadSlot(legacySlot.value)
    legacyVisible.value = false
    ElMessage.success(`旧存档已导入档位 ${legacySlot.value}`)
    await refresh()
  } catch (error) {
    ElMessage.error(`迁移失败：${error.message}`)
  }
}

const skipLegacyMigration = () => {
  legacyVisible.value = false
}

defineExpose({ openLegacyDialog, openDrawer })

// 重生：清空当前浏览器存档 + 服务端各档，重新开始
const handleRebirth = async () => {
	const ok = await ElMessageBox.confirm(
		'是否放弃一切重新来过？\n所有档位与进度将被永久清空，你将从第 1 天重新开始。',
		'重生',
		{
			type: 'warning',
			confirmButtonText: '确认重生',
			cancelButtonText: '取消',
			distinguishCancelAndClose: true,
			confirmButtonClass: 'el-button--danger',
		}
	).then(() => true).catch(() => false)
	if (!ok) return
	try {
		// 清空浏览器本地存档键（兼容新旧应用名，避免残留旧存档）
		const names = [__APP_NAME__, 'idle-wild-my-survival-saga']
		try {
			Object.keys(localStorage).forEach((key) => {
				if (names.some((n) => key === n || key.startsWith(`${n}:`))) {
					localStorage.removeItem(key)
				}
			})
		} catch { /* 忽略存储异常 */ }
		// 清空服务端所有档位（含 auto），失败不阻断
		for (const slot of [...MANUAL_SAVE_SLOTS, AUTO_SAVE_SLOT]) {
			try { await deleteSave(slot) } catch { /* 忽略单档失败 */ }
		}
		gameStore.initGame()
		drawerVisible.value = false
		ElMessage.success('已重生，一切从头开始')
		await refresh()
	} catch (error) {
		ElMessage.error(`重生失败：${error.message}`)
	}
}
</script>

<template>
  <div class="save-manager">
    <!-- 页面边缘入口 -->
    <button class="edge-trigger" type="button" title="更多" @click="openDrawer">
      <el-icon>
        <MoreFilled />
      </el-icon>
      <span>更多</span>
    </button>

    <!-- 存档管理抽屉 -->
    <el-drawer v-model="drawerVisible" :size="drawerSize" direction="rtl" :close-on-click-modal="true">
      <template #header>
        <div class="drawer-header">
          <div>
            <h3>存档管理</h3>
            <p>免登录 · 全局共享 · {{ serverOnline ? '服务端在线' : '本地模式' }}</p>
          </div>
          <el-button text :loading="loading" @click="refresh">
            <el-icon>
              <Refresh />
            </el-icon>
          </el-button>
        </div>
      </template>

      <div class="slot-list">
        <div v-for="slot in slots" :key="slot.slot" class="slot-card"
          :class="{ 'is-current': slot.exists && slot.slot === currentSlot }">
          <div class="slot-info">
            <div class="slot-title">
              <span>档位 {{ slot.slot }}</span>
              <el-tag v-if="slot.exists && slot.slot === currentSlot" type="success" size="small">当前</el-tag>
            </div>
            <div class="slot-summary">{{ slotSummary(slot) }}</div>
          </div>
          <div class="slot-actions">
            <el-button size="small" type="primary" plain @click="handleSave(slot)">保存</el-button>
            <el-button size="small" :disabled="!slot.exists" @click="handleLoad(slot)">读取</el-button>
            <el-button size="small" type="danger" plain :disabled="!slot.exists" @click="handleDelete(slot)">
              删除
            </el-button>
          </div>
        </div>
      </div>

      <div class="transfer-area">
        <el-button size="small" @click="handleExport">
          <el-icon>
            <Download />
          </el-icon>
          导出当前档位
        </el-button>
        <el-upload action="#" :show-file-list="false" accept="application/json" :before-upload="beforeImport"
          :http-request="handleImport">
          <el-button size="small">
            <el-icon>
              <Upload />
            </el-icon>
            导入到当前档位
          </el-button>
        </el-upload>
      </div>

      <div class="rebirth-area">
        <el-button class="rebirth-button" type="danger" plain @click="handleRebirth">
          ♻️ 重生 · 清空全部存档从头开始
        </el-button>
      </div>
    </el-drawer>

    <!-- 旧存档迁移弹窗 -->
    <el-dialog v-model="legacyVisible" title="发现旧版存档" width="92%" top="12vh" append-to-body>
      <p class="legacy-tip">
        检测到浏览器里还有旧版单档存档。是否将它导入到一个档位？导入后会自动读取，原数据仍保留作为备份。
      </p>
      <el-select v-model="legacySlot" style="width: 100%">
        <el-option v-for="slot in MANUAL_SAVE_SLOTS" :key="slot" :label="`档位 ${slot}`" :value="slot" />
      </el-select>
      <template #footer>
        <el-button @click="skipLegacyMigration">跳过</el-button>
        <el-button type="primary" @click="confirmLegacyMigration">导入并读取</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<style scoped>
.edge-trigger {
  position: fixed;
  right: 0;
  top: 45%;
  z-index: 20;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
  padding: 10px 6px;
  border: none;
  border-radius: 8px 0 0 8px;
  background-color: var(--el-color-primary);
  color: var(--el-color-white);
  cursor: pointer;
  box-shadow: 0 2px 10px rgba(0, 0, 0, .18);
  font-size: 12px;
  line-height: 1.1;
  writing-mode: vertical-rl;
}

.edge-trigger .el-icon {
  writing-mode: horizontal-tb;
  font-size: 16px;
}

.edge-trigger:hover {
  background-color: var(--el-color-primary-light-3);
}

.drawer-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.drawer-header h3 {
  margin: 0;
  font-size: 1.05rem;
}

.drawer-header p {
  margin: 4px 0 0;
  font-size: 0.75rem;
  color: var(--el-text-color-secondary);
}

.slot-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.slot-card {
  border: 1px solid var(--el-border-color-light);
  border-radius: 8px;
  padding: 10px 12px;
  transition: border-color .2s, box-shadow .2s;
}

.slot-card.is-current {
  border-color: var(--el-color-success);
  box-shadow: 0 0 0 1px var(--el-color-success) inset;
}

.slot-title {
  display: flex;
  align-items: center;
  gap: 8px;
  font-weight: 600;
  font-size: 0.95rem;
}

.slot-summary {
  margin-top: 4px;
  font-size: 0.78rem;
  color: var(--el-text-color-secondary);
}

.slot-actions {
  display: flex;
  gap: 6px;
  margin-top: 10px;
}

.slot-actions .el-button {
  flex: 1;
  margin-left: 0;
}

.transfer-area {
  display: flex;
  gap: 8px;
  margin-top: 18px;
  padding-top: 14px;
  border-top: 1px dashed var(--el-border-color);
}

.transfer-area .el-button {
  margin-left: 0;
}

.rebirth-area {
  margin-top: 14px;
  padding-top: 14px;
  border-top: 1px dashed var(--el-color-danger-light-5);
}

.rebirth-button {
  width: 100%;
  font-weight: 700;
}

.legacy-tip {
  margin: 0 0 12px;
  font-size: 0.85rem;
  line-height: 1.6;
  color: var(--el-text-color-regular);
}
</style>
