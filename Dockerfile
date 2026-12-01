FROM node:latest

WORKDIR /app

# 安装 dumb-init：作为 PID 1 处理 SIGTERM/SIGINT，转发给 vite preview
# 否则 npx/vite 不处理信号，docker stop 会等到 10 秒超时后被 SIGKILL → 退出码 137
RUN apt-get update \
 && apt-get install -y --no-install-recommends dumb-init \
 && rm -rf /var/lib/apt/lists/*

RUN npm config set registry https://registry.npmmirror.com

# 先安装依赖，利用 Docker 层缓存
COPY package.json pnpm-lock.yaml ./
# 固定 pnpm 9：新版 pnpm 默认禁止依赖执行构建脚本（esbuild 等）会导致安装失败
RUN npm install -g pnpm@9 && pnpm install

# 复制本地源码（含修改器改动）
COPY . .

RUN npx vite build

# 创建存档目录（宿主机会通过卷映射覆盖，这里保证容器内路径存在）
RUN mkdir -p /save/1 /save/2 /save/3 /save/4 /save/5 /save/auto

ENV SAVE_ROOT=/save \
    PORT=2543

EXPOSE 2543

ENTRYPOINT ["dumb-init", "--"]
# 使用内置 http 服务同时托管静态资源与 /api/saves 存档接口
# server.mjs 内已处理 SIGTERM/SIGINT，docker stop 退出码为 0
CMD ["node", "server.mjs"]
