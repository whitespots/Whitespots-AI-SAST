FROM node:20-bookworm-slim AS build

WORKDIR /app

RUN apt-get update \
  && apt-get install -y --no-install-recommends python3 make g++ ca-certificates \
  && rm -rf /var/lib/apt/lists/*

COPY package.json package-lock.json* .npmrc tsconfig.json ./
COPY src ./src

RUN npm install \
  && npm run build \
  && npm prune --omit=dev

FROM node:20-bookworm-slim

ENV NODE_ENV=production
ENV OLLAMA_HOST=http://127.0.0.1:11434
ENV OLLAMA_MODELS=/models

WORKDIR /app

RUN apt-get update \
  && apt-get install -y --no-install-recommends curl ca-certificates procps zstd \
  && curl -fsSL https://ollama.com/install.sh | sh \
  && apt-get remove -y curl \
  && apt-get autoremove -y \
  && rm -rf /var/lib/apt/lists/* \
  && mkdir -p /models

COPY --from=build /app/package.json ./package.json
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist

ARG PRELOAD_MODEL=false
ARG OLLAMA_MODEL=qwen2.5-coder
RUN if [ "$PRELOAD_MODEL" = "true" ]; then \
    ollama serve >/tmp/ollama.log 2>&1 & \
    pid="$!"; \
    sleep 5; \
    ollama pull "$OLLAMA_MODEL"; \
    kill "$pid"; \
  fi

ENTRYPOINT ["node", "/app/dist/cli.js"]
CMD ["--help"]
