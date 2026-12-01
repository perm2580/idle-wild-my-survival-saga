# 我的荒野放置求生记
<img width="1466" height="883" alt="小Q截图-20261023193457" src="https://github.com/user-attachments/assets/50f9b512-1086-4978-bfe3-5c71e29920b1" />

## 来源声明

> **本仓库是原项目的二次开发副本，并非原创作品。**
>
> 本项目「我的荒野放置求生记」来自 **谦君（Jun Qian）** 创作，原仓库地址：<https://github.com/setube/idle-wild-my-survival-saga>。
> 本副本由 [perm2580](https://github.com/perm2580) 复制原项目后进行修改，仅用于个人学习娱乐，非商业性用途。
> 原作品采用 **知识共享署名-非商业性使用 4.0 国际许可协议（CC BY-NC 4.0）** 授权，本副本同样遵循该协议，**严禁用于任何商业目的**。

| 项目 | 信息 |
| --- | --- |
| 原作者 | 谦君（Jun Qian） |
| 原仓库 | <https://github.com/setube/idle-wild-my-survival-saga> |
| 本副本仓库 | <https://github.com/perm2580/idle-wild-my-survival-saga> |
| 许可协议 | CC BY-NC 4.0（署名-非商业性使用 4.0 国际） |

## 修改记录

| 日期 | 版本 | 修改内容 |
| --- | --- | --- |
| 2026-09-23 06点 | v1.26.0924.06 | 移动端自适应布局优化：顶部菜单按钮改为 4 列两行排布；整页改为两列布局（顶部整行显示事件日志/时间/天气，下方左列为玩家状态与资源、右列为活动控制区）；事件日志压缩高度并按「时间：<日志信息>」一条一行显示；时间流速与季节时间同行显示；天气面板改为左右两列；新增修改器面板等组件与构建产物 |
| 2026-09-24 17点 | v1.26.0924.17 | Docker 镜像由 ghcr.io 改为 Docker Hub temp2580/iwms（测试版）；修复容器手动停止报 137，加 dumb-init 处理 SIGTERM；补齐 CC BY-NC 4.0 署名声明与修改记录  经过测试，还是会有退出报错143，有空再去解决 |
| 2026-09-25 01点 | v1.26.0925.01 | 界面调整：顶部工具栏新增原版作者 QQ 群注释；开源地址按钮改为指向本副本仓库；活动面板卡片支持紧凑模式 / 宽松模式一键切换（紧凑模式两列并排、卡片更扁，按钮贴产出信息行末尾），设置写入存档持久化；新增 docker-compose.yml；修复 Docker 容器手动停止显示 143 红字（加 sh -c 把 SIGTERM 退出码转为 0），restart 策略改为 always，新增 healthcheck |
| 2026-10-20 19点 | v1.26.1020.19 | 彻底修复容器手动停止报 143 红字（此前 09-25 的 sh -c 末尾 case 捕获方案实际无效）：dumb-init 按进程组群发 SIGTERM，sh 自身被信号打死（退出 143），case 分支无机会执行；改用 trap 显式捕获 TERM/INT 并 exit 0，vite 放后台 wait，退出码稳定为 0，进程真崩溃仍原样透出；架构不变，历史镜像 tag 保留 |
| 2026-10-20 21点 | v1.26.1020.19 | 回退：撤销多阶段/nginx 构建改动（git revert 1edf01d），latest 恢复为单阶段 vite preview 镜像、容器内监听 2543；原因：飞牛手动建容器采用 2543:2543 端口映射，而 nginx 内部监听 80 导致实例无法打开。143 退出码修复保留；v1.26.1020.20 镜像 tag 仍保留，如需使用须将映射改为 2543:80 |
| 2026-11-30 00点 | v1.26.1130.00 | 新增免登录多档位存档：内置 Node 服务（server.mjs）托管静态页面并提供 /api/saves 接口，存档写入容器内 /save，Compose 映射宿主机 ./SAVE 下的 1、2、3、4、5 五个目录；页面右侧新增「更多」按钮，抽屉内管理 5 个档位，当前档位高亮，保存/读取/删除均有二次确认；自动存档写入隐藏的 auto 档，刷新默认恢复上次进度；旧版 localStorage 单档可在启动时弹窗迁移到指定档位；顶部移除导入/导出按钮，统一收进存档抽屉 |
| 2026-12-01 | 20261201.1 | 版本规则改为「YYYYMMDD.当天序号」：从本版本起不再使用 v1.26.YYMMDD.HH，改为日期加当天第几次改版，例如 20261201.1、20261201.2；Docker 镜像 tag 同步为「日期.序号」，不加 v 前缀 |

> 版本规则：`YYYYMMDD.当天序号`（如 20261201.1 为 2026-12-01 当天第一次改版，第二次为 20261201.2），Docker 镜像 tag 与版本号完全一致，**不加 `v` 前缀**；此前的 `v1.26.YYMMDD.HH` 规则仅用于历史版本。
>
> 说明：除上表所列改动外，其余代码、素材与游戏内容均来自原项目。
> 感谢AI助手 TraeCode 和模型 DeepSeek-v4.1-Flash 协助（说白了就是我提想法助手给我改代码🤣）。

## 项目简介
基于Vue3 + Pinia构建的生存模拟游戏，玩家需要在荒野中收集资源、建造设施、研究科技并应对天气变化。游戏包含完整的资源管理系统、技能成长系统和动态天气系统。

## 功能特性
- 🏡 建筑系统：建造/升级庇护所、仓库、工作坊等设施
- 🌟 技能成长：采集/制作/战斗/生存/研究五大技能体系
- ⚙️ 科技树：解锁科技，开启高级制作配方
- 🌦️ 动态天气：昼夜交替、季节变化影响游戏机制
- 📊 状态管理：使用Pinia管理复杂游戏状态
- 💾 游戏存档：支持本地存储和加密存档

## 技术栈
- 前端框架：Vue 3 + Composition API
- UI组件库：Element Plus
- 状态管理：Pinia
- 核心语言：JavaScript
- 构建工具：Vite
- 数据加密：CryptoJS

## 特别感谢
- Vue.js 团队提供了优秀的前端框架
- Element Plus 团队提供了高质量的UI组件
- Vite 团队提供了高效的构建工具
- Pinia 团队提供了简洁的状态管理方案

## 项目部署
### 安装项目
```bash
npm install
```

### 运行项目
```bash
npm run dev
```

### 编译项目
```bash
npm run build
```

## Docker 部署

> ⚠️ **此 Docker 镜像为测试版**，可能随开发迭代随时废弃，不保证长期可用。
>
> 镜像仓库（Docker Hub）：`temp2580/iwms`
>
> 副标题：《idle-wild：my survival saga》/《闲散野外：我的生存传奇》

### 拉取镜像
```bash
docker pull temp2580/iwms:latest
# 或指定版本
docker pull temp2580/iwms:20261201.1
```

### 运行容器
```bash
docker run -d -p 2543:2543 \
  -v "$(pwd)/SAVE:/save" \
  --name idle-wild-my-survival-saga \
  temp2580/iwms:latest
```
启动后访问 http://localhost:2543

### 存档目录映射（免登录 5 档位 + 自动存档）

#### 核心机制

游戏存档通过 **Docker 卷映射** 持久化到宿主机，容器重建不会丢失进度。

```
浏览器 ──静态资源──> Node 服务 (server.mjs, 端口 2543)
       └─/api/saves──> 容器内 /save/{1..5,auto}/save.json + meta.json
                        │
                        └─ docker compose volume 映射
                           宿主机 ./SAVE/{1..5,auto}/
```

#### Compose 完整示例

仓库根目录 [docker-compose.yml](docker-compose.yml)：

```yaml
name: idle-wild-my-survival-saga
services:
  iwms:
    image: temp2580/iwms:latest        # 或 20261201.1 固定版本，避免意外升级
    container_name: 2543-IWMS
    restart: always
    stop_grace_period: 30s
    ports:
      - "2543:2543"                    # 游戏网页访问端口
    volumes:
      - ./SAVE:/save                   # ← 存档目录映射（唯一必须项）
    environment:
      - SAVE_ROOT=/save
      - PORT=2543
    healthcheck:
      test: ["CMD-SHELL", "wget -qO- http://127.0.0.1:2543/ >/dev/null || exit 1"]
      interval: 30s
      timeout: 5s
      retries: 3
      start_period: 10s
```

#### 目录结构

存档文件按「档位号/自动档」分目录存放，**整个 `./SAVE` 目录就是全部玩家数据**：

```
宿主机 ./SAVE/
├── 1/
│   ├── save.json           # 加密存档 payload（AES 密文）
│   └── meta.json           # 元信息：{ savedAt, days, level, version }
├── 2/save.json  meta.json
├── 3/save.json  meta.json
├── 4/save.json  meta.json
├── 5/save.json  meta.json
└── auto/
    ├── save.json           # 自动存档（独立隐藏档，不污染 5 个手动位）
    └── meta.json
```

- **5 个手动档位**：玩家在右侧「更多 → 存档」抽屉里主动保存/读取/删除
- **auto 档**：每 1.5 秒防抖写入，刷新页面默认从 auto 恢复最新进度

#### 首次启动

```bash
# 1. 建存档目录（推荐，避免 Docker 以 root 创建后普通用户不可写）
mkdir -p SAVE/{1,2,3,4,5,auto}
chmod -R 777 SAVE/        # 或给容器指定 user，二选一

# 2. 启动
docker compose up -d

# 3. 确认容器健康 + 存档目录已就绪
docker compose ps
docker compose logs --tail=20
ls -la SAVE/auto/          # 玩 10 秒就会生成 save.json
```

#### 备份与迁移

```bash
# 整个 SAVE 目录就是全部数据，打包即可
tar czf iwms-backup-$(date +%Y%m%d-%H%M).tar.gz SAVE/

# 恢复
tar xzf iwms-backup-20261201-1430.tar.gz
docker compose restart
```

#### 升级镜像

```bash
# 方式一：latest 自动跟随最新发布
docker compose pull && docker compose up -d

# 方式二：固定到指定版本号（推荐生产环境）
# 编辑 docker-compose.yml，把 image 改为 temp2580/iwms:20261201.2
docker compose up -d

# 回滚
docker compose down
# 改回旧版本号...
docker compose up -d
```

#### 修改端口

```yaml
# docker-compose.yml
ports:
  - "8080:2543"           # 宿主机 8080 → 容器 2543
```

#### 纯 docker run（不用 compose）

```bash
docker run -d --name iwms \
  -p 2543:2543 \
  -v "$(pwd)/SAVE:/save" \
  -e SAVE_ROOT=/save \
  -e PORT=2543 \
  --restart always \
  temp2580/iwms:latest
```

> ⚠️ **安全提示**：存档接口 `/api/saves/*` 没有任何鉴权（免登录设计），任何能访问该页面的人都可以读取、覆盖、删除这 5 个档位。若要暴露到公网，请在反向代理层自行添加访问认证（Basic Auth / OAuth2 / IP 白名单等）。

### 本地开发调试存档接口

```bash
npm run build   # 生成 docs/
npm run serve   # 等价 SAVE_ROOT=./SAVE node server.mjs，监听 2543
```
`npm run dev` 只启动 Vite，没有存档接口，此时会自动降级为浏览器 localStorage 单档。

### 本地构建（仅开发者）
使用仓库根目录的构建脚本，自动读取 `package.json` 版本号并打双 tag（`latest` + `版本号`，版本 tag 不带 `v` 前缀）：
```bash
./docker-build.sh              # 构建镜像
./docker-build.sh --push       # 构建并推送到 Docker Hub
./docker-build.sh --run        # 构建并启动容器（端口 2543）
./docker-build.sh --push --run # 构建、推送并启动
```

也可手动执行：
```bash
docker build -t temp2580/iwms:latest -t temp2580/iwms:20261201.1 .
docker push temp2580/iwms:latest
docker push temp2580/iwms:20261201.1
```


## 版权声明
知识共享署名-非商业性使用 4.0 国际许可协议

本作品采用知识共享署名-非商业性使用 4.0 国际许可协议进行许可。
要查看此许可协议的副本，请访问 http://creativecommons.org/licenses/by-nc/4.0/。

您自由地：
共享 — 在任何媒介以任何形式复制、发行本作品
改编 — 修改、转换或以本作品为基础进行创作

惟须遵守以下条件：
署名 — 您必须给出适当的署名，提供指向本许可协议的链接，同时标明是否（对原始作品）作了修改。您可以用任何合理的方式来署名，但不得以任何方式暗示许可人为您或您的使用背书。

非商业性使用 — 您不得将本作品用于商业目的。

没有附加限制 — 您不得适用法律术语或者技术措施从而限制其他人做许可协议允许的事情。

声明：
原作品是作者（谦君）的原创作品，原仓库地址：https://github.com/setube/idle-wild-my-survival-saga
本仓库（perm2580/idle-wild-my-survival-saga）是上述原作品的二次开发副本。原作品版权归原作者所有，本副本修改与附加内容的版权归本副本维护者所有。整份作品同样遵循 CC BY-NC 4.0 协议，修改内容与日期见上方「修改记录」。
本授权条款不得被视为或解释为对任何版权的放弃或其他限制。

当您分享本作品的改编版本时，您必须：
- 在显著位置标注原作者的署名
- 保留本许可协议文档
- 明确说明修改内容及修改日期
- 使用相同的 CC BY-NC 4.0 协议进行分发

© 2025 谦君 - 原作品版权保留所有权利（根据本许可协议授予的权限除外）
© 2026 perm2580 - 本副本修改与附加内容版权保留所有权利，同样遵循 CC BY-NC 4.0 协议
