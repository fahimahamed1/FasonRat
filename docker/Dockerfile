FROM node:24-slim AS frontend-build

WORKDIR /app/frontend
COPY frontend/package.json ./
RUN npm install --no-audit --no-fund --no-package-lock
COPY frontend/ ./
COPY project.config.json /app/project.config.json
RUN npm run build

FROM node:24-slim AS backend-build

WORKDIR /app/backend
COPY backend/package.json ./
RUN npm install --no-audit --no-fund --no-package-lock
COPY backend/tsconfig.json ./
COPY backend/tsconfig.build.json ./
COPY backend/src ./src
RUN npm run build

FROM node:24-slim AS backend-deps

WORKDIR /app/backend
COPY backend/package.json ./
RUN npm install --omit=dev --no-audit --no-fund --no-package-lock \
    && npm cache clean --force

FROM node:24-slim

ENV NODE_ENV=production

# tini: PID 1 signal handling
# gosu: drop privileges to non-root app user
# wget: used by HEALTHCHECK below
RUN apt-get update && apt-get install -y --no-install-recommends \
        wget \
        tini \
        gosu \
    && rm -rf /var/lib/apt/lists/*

RUN groupadd --gid 1001 app \
    && useradd --system --uid 1001 --gid 1001 --create-home app

WORKDIR /app

COPY --from=backend-build /app/backend/dist ./backend/dist
COPY --from=backend-deps /app/backend/node_modules ./backend/node_modules
COPY backend/package.json ./backend/

COPY --from=frontend-build /app/frontend/dist ./frontend/dist

COPY backend/app ./backend/app
COPY backend/drizzle ./backend/drizzle

RUN mkdir -p /app/backend/data \
    && chown -R app:app /app

COPY docker/docker-entrypoint.sh /usr/local/bin/docker-entrypoint.sh
RUN chmod +x /usr/local/bin/docker-entrypoint.sh

ENTRYPOINT ["/usr/bin/tini", "--", "/usr/local/bin/docker-entrypoint.sh"]

EXPOSE 32766

HEALTHCHECK --interval=30s --timeout=10s --start-period=15s --retries=3 \
    CMD wget --spider -q http://localhost:32766/api/health || exit 1

CMD ["node", "backend/dist/main.js"]
