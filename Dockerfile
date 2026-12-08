FROM node:latest
WORKDIR /app
SHELL ["/bin/bash", "-lc"]
RUN echo "=== step 1: apt-get ===" && apt-get update && apt-get install -y --no-install-recommends dumb-init && rm -rf /var/lib/apt/lists/* && echo OK
RUN echo "=== step 2: npm registry ===" && npm config set registry https://registry.npmmirror.com && echo OK
COPY package.json pnpm-lock.yaml ./
RUN echo "=== step 3: pnpm install ===" && npm install -g pnpm@9 && pnpm install && echo OK
COPY . .
RUN echo "=== step 4: versions ===" && node --version && pnpm --version && echo OK
RUN echo "=== step 5: vite build ===" && npx vite build 2>&1 | tee /tmp/vite.log && echo OK
RUN echo "=== step 6: create save dirs ===" && mkdir -p /save/1 /save/2 /save/3 /save/4 /save/5 /save/auto && echo OK
ENV SAVE_ROOT=/save PORT=2543
EXPOSE 2543
ENTRYPOINT ["dumb-init", "--"]
CMD ["node", "server.mjs"]
