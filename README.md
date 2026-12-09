# IWMS 我的荒野放置求生记

**二次开发副本** · 原作者 谦君(@setube) · 遵循 CC BY-NC 4.0

## Docker 镜像
- 🐳 **镜像名**：`temp2580/iwms-vtr`
- 🏷️ **版本规则**：`2.` 前缀 + `YYYYMMDD.序号`（例：`2.20261209.8`）
- 📦 **拉取**：`docker pull temp2580/iwms-vtr:latest`

## 部署
```bash
docker run -d -p 2543:2543 -v $(pwd)/SAVE:/save temp2580/iwms-vtr:2.20261209.8
```