# workbuddy 分支说明

本分支是 WorkBuddy 的工作分支。`main` 分支保持不动，所有改动先提交到本分支。

## 版本规则

版本号格式：`[大版本号].[YYYYMMDD].[当天序号]`

- **大版本号**：由用户指定；若用户不指定，则沿用上一次的值（当前为 `3`）
- **YYYYMMDD**：当天日期（构建当天的年月日，如 `20261209`）
- **当天序号**：当天发布的顺序号，从 `1` 开始（如 `.1`）
- 当前版本：`3.20261209.2`（竖屏版）

版本号记录在 `package.json` 的 `version` 字段，构建脚本与 GitHub Actions 均从此处读取。

## 镜像命名

- 镜像名：`imws-vwb`（完整名称 `temp2580/imws-vwb`）
- 每次构建推送两个 tag：`latest` 与当前版本号（如 `3.20261209.1`）
- 修改位置：
  - `package.json` → `name` 与 `version`
  - `docker-build.sh` → `IMAGE_NAME`
  - `.github/workflows/idle-wild-my-survival-saga.yml` → 镜像 tag

## 构建与推送

- 由 GitHub Actions（`.github/workflows/idle-wild-my-survival-saga.yml`）构建并推送到 Docker Hub
- 触发方式：向 `main` push 或手动 `workflow_dispatch`
- 登录凭证：仓库 Secrets `DOCKERHUB_USERNAME` / `DOCKERHUB_TOKEN`
- 若需在 workbuddy 分支单独构建，通过 API 以 `ref=workbuddy` 触发 `workflow_dispatch`，避免改动 main

## 界面

- `test.html` 为竖屏版界面设计预览页（未接入主程序，仅供查看）
