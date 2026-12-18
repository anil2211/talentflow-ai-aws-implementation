# Build from the repository root:
# docker build -f apps/web/Dockerfile -t talentflow-web:local .
FROM node:22-alpine AS build
WORKDIR /workspace

RUN corepack enable && corepack prepare pnpm@9.15.0 --activate
COPY package.json pnpm-workspace.yaml tsconfig.base.json ./
COPY apps/api/package.json apps/api/package.json
COPY apps/web/package.json apps/web/package.json
COPY apps/web/index.html apps/web/index.html
COPY apps/web/src apps/web/src
COPY apps/web/tailwind.config.js apps/web/tailwind.config.js
COPY apps/web/postcss.config.js apps/web/postcss.config.js
COPY apps/web/tsconfig.json apps/web/tsconfig.json
COPY apps/web/vite.config.ts apps/web/vite.config.ts

ARG VITE_API_URL=
ENV VITE_API_URL=${VITE_API_URL}
RUN pnpm install --no-frozen-lockfile
RUN pnpm --filter @talentflow/web build

FROM nginxinc/nginx-unprivileged:1.27-alpine AS runtime
COPY --from=build /workspace/apps/web/dist /usr/share/nginx/html
COPY apps/web/nginx.conf /etc/nginx/conf.d/default.conf
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 CMD wget -q -O /dev/null http://127.0.0.1:8080/ || exit 1
