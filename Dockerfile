# syntax=docker/dockerfile:1

# ── deps ──────────────────────────────────────────────────────────────────────
# Also the stage the dev compose override targets (it mounts the source over /app
# and runs `pnpm dev`), which is why deps live in their own named stage.
FROM node:20-alpine AS deps
# Pinned major, not `corepack enable`: corepack with no packageManager field grabs the newest pnpm,
# which is now built for a newer Node than this image (ERR_UNKNOWN_BUILTIN_MODULE). pnpm 10 is what
# wrote pnpm-lock.yaml (lockfileVersion 9.0) locally.
RUN npm install -g pnpm@10
WORKDIR /app
COPY package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile

# ── build ─────────────────────────────────────────────────────────────────────
FROM deps AS build
COPY . .
# Vite inlines VITE_* at BUILD time, so a baked absolute URL would pin the image to one backend.
# Empty string instead → client.ts computes API_BASE = "/api" (relative), and nginx below proxies
# it. Same image runs anywhere, and there is no cross-origin request, so CORS never applies.
# It must be set explicitly: leaving it undefined makes client.ts fall back to localhost:8090.
ENV VITE_API_BASE_URL=""
RUN pnpm build

# ── runtime ───────────────────────────────────────────────────────────────────
FROM nginx:alpine AS runtime
# The image's entrypoint envsubst's /etc/nginx/templates/*.template into conf.d at start, so the
# upstream is a runtime setting instead of being baked in. The filter keeps envsubst to API_*/PORT —
# without it, nginx's own $uri / $host / $remote_addr would be substituted away.
# PORT=80 is the compose/local default; Render overrides it and routes traffic to that port.
ENV API_UPSTREAM=http://backend:8090 \
    PORT=80 \
    NGINX_ENVSUBST_FILTER='^(API_|PORT)'
COPY nginx.conf.template /etc/nginx/templates/default.conf.template
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s \
    CMD wget -qO- http://127.0.0.1:$PORT/ >/dev/null || exit 1
