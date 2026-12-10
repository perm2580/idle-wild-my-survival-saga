<script setup>
import { computed, onUnmounted, ref } from 'vue'
import GameInterface from './components/GameInterface.vue'

const gameName = __APP_TITLE__
// 完整版本号：2. 前缀 + package.json 版本（随版本号自动更新，无需手动改关于页）
const appVersion = `2.${__APP_VERSION__}`

// 关于浮窗是否打开
const showAbout = ref(false)

// 原版信息（依据 CC BY-NC 4.0 需标注署名、协议与修改说明）
const originalAuthor = '谦君'
const originalRepo = 'https://github.com/setube/idle-wild-my-survival-saga'
const licenseName = '知识共享署名-非商业性使用 4.0 国际许可协议（CC BY-NC 4.0）'
const licenseUrl = 'https://creativecommons.org/licenses/by-nc/4.0/'
const initialModifyDate = '2026-09-23'
const modifyDate = '2026-12-09'
const repoUrl = 'https://github.com/perm2580/idle-wild-my-survival-saga'
const aiAssistant = 'TRAE'
const aiModel = 'DeepSeek-V4.1-Flash'

// 视口宽度，用于浮窗自适应
const viewportWidth = ref(window.innerWidth)
const onViewportResize = () => {
  viewportWidth.value = window.innerWidth
}
window.addEventListener('resize', onViewportResize)
onUnmounted(() => window.removeEventListener('resize', onViewportResize))

// 手机端占满可用宽度，桌面端固定 520px
const aboutWidth = computed(() => (viewportWidth.value < 768 ? '94%' : '520px'))
</script>

<template>
  <div class="app-container">
    <header class="app-header">
      <div class="app-logo">
        <el-button class="about-button" size="small" @click="showAbout = true">
          <el-icon>
            <InfoFilled />
          </el-icon>
          <span>关于</span>
        </el-button>
        <h1>{{ gameName }}</h1>
        <!-- 游戏控制栏挂载点已移至 index.html（Vue 组件树之外），由 Teleport 传送至此 -->
      </div>
    </header>
    <main class="app-main">
      <GameInterface />
    </main>

    <el-dialog v-model="showAbout" title="关于" :width="aboutWidth" top="8vh" append-to-body class="about-dialog">
      <div class="about-body">
        <h3 class="about-name">{{ gameName }}</h3>
        <p class="about-line">原作者：{{ originalAuthor }}</p>
        <p class="about-line">
          原版源码：<a :href="originalRepo" target="_blank" rel="noopener noreferrer">{{ originalRepo }}</a>
        </p>
        <p class="about-line">
          本作品采用<strong>{{ licenseName }}</strong>进行许可。本版本在原作者作品的基础上作了修改，并以相同协议非商业性分发。
        </p>
        <p class="about-line">
          查看协议副本：<a :href="licenseUrl" target="_blank" rel="noopener noreferrer">{{ licenseUrl }}</a>
        </p>
        <p class="about-line">修改内容：新增游戏修改器、主动操作与时间流速双倍速控制、移动端自适应等。</p>
        <p class="about-line">当前版本：v{{ appVersion }}</p>
        <p class="about-line">初改日期：{{ initialModifyDate }}</p>
        <p class="about-line">修改日期：{{ modifyDate }}</p>
        <p class="about-line">
          本仓库地址：<a :href="repoUrl" target="_blank" rel="noopener noreferrer">{{ repoUrl }}</a>
        </p>
        <p class="about-line">修改助力：感谢 {{ aiAssistant }}（AI 编程助手）与模型 {{ aiModel }} 协助完成本次修改；感谢模型 seed-code 提供美化效果。</p>
        <p class="about-line about-tip">
          {{ gameName }}（作弊器版） &copy; 2026。本版本为个人修改版，仅供学习与交流使用，请勿用于商业用途；
          游戏存档默认保存在部署服务器的挂载目录中。
        </p>
      </div>
    </el-dialog>
  </div>
</template>

<style>
:root {
  --app-bg-color: #f5f7fa;
  --app-text-color: #303133;
  /* 顶部标题栏高度（压缩，留更多内容空间） */
  --app-header-height: 42px;
}

a {
  text-decoration: inherit;
}

html.dark {
  --app-bg-color: #1e1e1e;
  --app-text-color: #e5eaf3;
}

body {
  margin: 0;
  padding: 0;
  font-family: 'Helvetica Neue', Helvetica, 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', '微软雅黑', Arial, sans-serif;
  background-color: var(--app-bg-color);
  color: var(--app-text-color);
  transition: background-color 0.3s, color 0.3s;
}

::-webkit-scrollbar {
  width: 6px;
  background: transparent;
}

::-webkit-scrollbar:horizontal {
  height: 6px
}

::-webkit-scrollbar-track {
  border-radius: 10px
}

::-webkit-scrollbar-thumb {
  background-color: #0003;
  border-radius: 10px;
  transition: all .2s ease-in-out
}

::-webkit-scrollbar-thumb:hover {
  cursor: pointer;
  background-color: #0000004d;
}

/* 游戏控制栏挂载点：静态节点，位于 Vue 树外（index.html），供 Teleport 使用。
   用固定定位叠到标题栏右侧，视觉上等价于原 .app-logo 内的右对齐布局。
   注意：此节点无 scoped 属性，样式必须写在全局块中。 */
#app-header-actions.header-actions {
  position: fixed;
  top: 0;
  right: 20px;
  z-index: 4;
  height: var(--app-header-height);
  display: flex;
  align-items: center;
  gap: 6px;
}

/* 标题栏控制按钮：PC 与手机共用同一套“磨砂圆形图标”样式，风格完全一致。
   放在全局块中（节点位于 Vue 树外），保证两端渲染一致。 */
#app-header-actions .header-icon-btn {
  width: 34px;
  height: 34px;
  padding: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  box-sizing: border-box;
  border-radius: 50%;
  border: 1px solid rgba(255, 255, 255, 0.6);
  background: rgba(255, 255, 255, 0.12);
  color: #fff;
  font-size: 20px; /* PC 图标放大 */
  line-height: 1;
  cursor: pointer;
  transition: background-color 0.15s, transform 0.1s;
  -webkit-tap-highlight-color: transparent;
}
#app-header-actions .header-icon-btn:hover {
  background: rgba(255, 255, 255, 0.28);
}
#app-header-actions .header-icon-btn:active {
  background: rgba(255, 255, 255, 0.36);
  transform: scale(0.94);
}
#app-header-actions .header-icon-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

@media (max-width: 768px) {
  #app-header-actions.header-actions {
    right: 10px;
  }
  /* 手机端按钮略小，避免挤压标题 */
  #app-header-actions .header-icon-btn {
    width: 30px;
    height: 30px;
    font-size: 17px;
  }
}

/* 仅「新版手机竖屏布局」的活动页紧凑模式改双列；
   限定 .mobile-layout 祖先，避免影响桌面 UA 窄屏下的 PC 三栏活动页 */
@media (max-width: 768px) {
  .game-container.mobile-layout .activity-list.layout-compact {
    grid-template-columns: repeat(2, minmax(0, 1fr)) !important;
    gap: 6px !important;
    margin: 4px !important;
  }
}
</style>

<style scoped>
.app-container {
  display: flex;
  flex-direction: column;
}

.app-header {
  position: fixed;
  width: 100%;
  height: var(--app-header-height);
  z-index: 3;
  background-color: var(--el-color-primary);
  box-shadow: 0px 5px 40px 0px rgba(17, 58, 93, .1);
}

.app-logo {
  display: flex;
  justify-content: flex-start;
  align-items: center;
  gap: 12px;
  height: 100%;
  min-width: 0;
  padding: 0 20px;
  box-sizing: border-box;
  color: var(--el-color-white)
}

.app-logo h1 {
  margin: 0;
  font-size: 1.5rem;
  line-height: 1.2;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.about-button {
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

.about-body {
  font-size: 0.9rem;
  line-height: 1.7;
}

.about-name {
  margin: 0 0 10px;
  font-size: 1.05rem;
}

.about-line {
  margin: 0 0 8px;
  word-break: break-all;
}

.about-line a {
  color: var(--el-color-primary);
}

.app-main {
  flex: 1;
  padding: 0;
  margin-top: var(--app-header-height);
}

.about-tip {
  margin-top: 12px;
  padding-top: 10px;
  border-top: 1px dashed var(--el-border-color-lighter);
  color: var(--el-text-color-secondary);
  font-size: 0.82rem;
}

@media (max-width: 768px) {
  .app-logo {
    padding: 0 10px;
    gap: 6px;
  }

  .app-logo h1 {
    font-size: 1.05rem;
  }
}
</style>
