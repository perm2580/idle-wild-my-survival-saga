FROM node:20-alpine

WORKDIR /app

# 用 corepack（Node 20+ 内置）启用 pnpm，不依赖 npm install
RUN corepack enable && corepack prepare pnpm@9 --activate

# 先复制锁文件，利用缓存
COPY package.json pnpm-lock.yaml* ./
RUN pnpm install --frozen-lockfile=false

# 复制源码
COPY . .

RUN pnpm run build

# 创建存档目录（宿主通过卷映射覆盖）
RUN mkdir -p /save/1 /save/2 /save/3 /save/4 /save/5 /save/auto

ENV SAVE_ROOT=/save \
    PORT=2543

EXPOSE 2543

CMD ["node", "server.mjs"]
