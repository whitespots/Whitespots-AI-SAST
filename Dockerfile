ARG OLLAMA_IMAGE=ollama/ollama:latest

FROM node:20-bookworm-slim AS build

ARG SAST_REPO=https://github.com/whitespots/Whitespots-AI-SAST.git
ARG SAST_REF=main

WORKDIR /app

RUN apt-get update \
  && apt-get install -y --no-install-recommends git python3 make g++ ca-certificates \
  && rm -rf /var/lib/apt/lists/*

RUN git clone --depth 1 --branch "$SAST_REF" "$SAST_REPO" . \
  && npm ci --legacy-peer-deps \
  && npm run build \
  && npm prune --omit=dev --legacy-peer-deps

FROM ${OLLAMA_IMAGE}

ENV NODE_ENV=production
ENV OLLAMA_HOST=http://127.0.0.1:11434
ENV OLLAMA_MODELS=/models

WORKDIR /app

COPY --from=build /usr/local/bin/node /usr/local/bin/node
COPY --from=build /app/package.json ./package.json
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist

RUN mkdir -p /models \
  && printf '%s\n' '#!/bin/sh' 'set -e' '' 'exec node /app/dist/cli.js "$@"' > /usr/bin/whitespots-ai-sast \
  && chmod +x /usr/bin/whitespots-ai-sast

ARG PRELOAD_MODEL=false
ARG OLLAMA_MODEL=qwen2.5-coder
RUN if [ "$PRELOAD_MODEL" = "true" ]; then \
    ollama serve >/tmp/ollama.log 2>&1 & \
    pid="$!"; \
    sleep 5; \
    ollama pull "$OLLAMA_MODEL"; \
    kill "$pid"; \
  fi

ENTRYPOINT ["/usr/bin/whitespots-ai-sast"]
CMD ["--help"]
