# Build from the repository root. Needs the committed package-lock.json.
FROM node:22-bookworm-slim AS build
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends openssl && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json ./
COPY packages ./packages
COPY apps/api ./apps/api
COPY apps/web/package.json ./apps/web/
RUN npm ci -w @krikbuzz/api -w @krikbuzz/shared

FROM build AS pruned
RUN cp -r node_modules/.prisma /tmp/prisma && npm ci --omit=dev --ignore-scripts -w @krikbuzz/api -w @krikbuzz/shared && cp -r /tmp/prisma node_modules/.prisma

FROM node:22-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production
RUN apt-get update && apt-get install -y --no-install-recommends openssl && rm -rf /var/lib/apt/lists/*
COPY --from=pruned /app ./
USER node
EXPOSE 4000
HEALTHCHECK --interval=10s --timeout=3s CMD node -e "fetch('http://127.0.0.1:4000/api/health/ready').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
CMD ["node", "apps/api/src/server.js"]
