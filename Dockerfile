FROM node:latest

WORKDIR /app

# dumb-init 作为 PID 1 转发 SIGTERM/SIGINT，保证 docker stop 退出码为 0
RUN apt-get update \
 && apt-get install -y --no-install-recommends dumb-init \
 && rm -rf /var/lib/apt/lists/*

RUN npm config set registry https://registry.npmmirror.com

# 先装依赖，利用层缓存
COPY package.json pnpm-lock.yaml ./
# 固定 pnpm 9：pnpm 10 默认禁止依赖执行构建脚本（esbuild 等）会装不出二进制
RUN npm install -g pnpm@9 && pnpm install

# 复制源码（docs 已被 .dockerignore 排除，静态产物由下面的构建生成）
COPY . .

# 构建静态产物：不加管道，失败即失败（管道会把 vite 的退出码吞掉，导致镜像缺 docs 却构建成功）
RUN npx vite build
# 硬校验：产物必须存在，否则直接让镜像构建失败，避免上线后页面 404
RUN test -f docs/index.html && ls -la docs && ls -la docs/assets

# 存档目录（宿主通过卷映射覆盖，这里保证容器内路径存在）
RUN mkdir -p /save/1 /save/2 /save/3 /save/4 /save/5 /save/auto

ENV SAVE_ROOT=/save \
    PORT=2543

EXPOSE 2543

ENTRYPOINT ["dumb-init", "--"]
# 内置 http 服务同时托管 docs/ 静态资源与 /api/saves 存档接口
CMD ["node", "server.mjs"]
