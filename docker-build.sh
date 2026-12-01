#!/usr/bin/env bash
set -euo pipefail

# ============================================
# idle-wild-my-survival-saga Docker 构建脚本
# 版本: 20261201.1
# ============================================

VERSION=$(node -e "console.log(require('./package.json').version)")
DOCKER_USER="${DOCKER_USER:-temp2580}"
IMAGE_NAME="${DOCKER_USER}/iwms"
VERSION_TAG="${VERSION}"
LATEST_TAG="latest"

echo "========================================"
echo "Building: ${IMAGE_NAME}:${VERSION_TAG}"
echo "========================================"

# 构建镜像
docker build -t "${IMAGE_NAME}:${VERSION_TAG}" .
docker tag "${IMAGE_NAME}:${VERSION_TAG}" "${IMAGE_NAME}:${LATEST_TAG}"
echo "✓ Build complete"

# 推送镜像
if [[ "${PUSH:-0}" == "1" ]]; then
    echo "Pushing to Docker Hub..."
    docker push "${IMAGE_NAME}:${VERSION_TAG}"
    docker push "${IMAGE_NAME}:${LATEST_TAG}"
    echo "✓ Push complete"
fi

# 本地运行
if [[ "${RUN:-0}" == "1" ]]; then
    SAVE_DIR="$(pwd)/SAVE"
    mkdir -p "${SAVE_DIR}"
    echo "Running container on port 2543, saves at ${SAVE_DIR}"
    docker run -d --name iwms-dev \
        -p 2543:2543 \
        -v "${SAVE_DIR}:/save" \
        "${IMAGE_NAME}:${VERSION_TAG}"
    echo "✓ Container running"
fi

echo "Done. Image: ${IMAGE_NAME}:${VERSION_TAG}"
