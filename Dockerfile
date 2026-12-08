FROM node:latest

WORKDIR /app

# 安装 dumb-init：作为 PID 1 处理 SIGTERM/SIGINT
RUN apt-get update \
 && apt-get install -y --no-install-recommends dumb-init \
 && rm -rf /var/lib/apt/lists/*

RUN npm config set registry https://registry.npmmirror.com

# 先安装依赖，利用 Docker 层缓存
COPY package.json pnpm-lock.yaml ./
# 固定 pnpm@9：新版 pnpm 默认禁止依赖执行构建脚本（esbuild 等）会导致安装失败
RUN npm install -g pnpm@9 && pnpm install

# 复制源码（含 build.js 混淆、server.mjs）
COPY . .

RUN npx vite build

# 创建存档目录
RUN mkdir -p /save/1 /save/2 /save/3 /save/4 /save/5 /save/auto

ENV SAVE_ROOT=/save \
    PORT=2543

EXPOSE 2543

ENTRYPOINT ["dumb-init", "--"]
# server.mjs 托管静态资源 + /api/saves 存档接口，已处理 SIGTERM/SIGINT
CMD ["node", "server.mjs"]
