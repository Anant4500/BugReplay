# Two images from one file:
#   app: the API, the worker and the setup commands. Node runs the TypeScript files directly.
#   web: Caddy with the built dashboard and demo shop. It also gets the HTTPS certificates.
# Neither contains an address or a secret, so the same images work for every installation.

# What npm needs to install. Apart from the code, so a change in the code does not install everything again.
FROM scratch AS manifests
COPY package.json package-lock.json .npmrc /
COPY apps/api/package.json /apps/api/
COPY apps/worker/package.json /apps/worker/
COPY apps/web/package.json /apps/web/
COPY apps/demo-shop/package.json /apps/demo-shop/
COPY packages/db/package.json packages/db/prisma.config.ts /packages/db/
COPY packages/db/prisma /packages/db/prisma
COPY packages/sdk/package.json /packages/sdk/
COPY packages/shared/package.json /packages/shared/
COPY packages/storage/package.json /packages/storage/

# The pages and the generated database client are the same on every processor. So this part always runs on
# the building computer's own, because imitating another one is slow.
FROM --platform=$BUILDPLATFORM node:26-slim AS pages
WORKDIR /app
COPY --from=manifests / ./
RUN npm ci --no-audit --no-fund
COPY . .
ENV VITE_API_URL=same-origin
RUN npm run build

FROM node:26-slim AS app
WORKDIR /app
# Prisma's migration tool needs OpenSSL. Certificates are needed to reach S3 and mail servers.
RUN apt-get update \
  && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*
COPY --from=manifests / ./
# Without the install scripts, because the only one that matters here is Prisma's. It downloads the migration
# tool for this processor.
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund \
    -w @bugreplay/api -w @bugreplay/worker -w @bugreplay/db -w @bugreplay/shared -w @bugreplay/storage \
  && npm rebuild @prisma/engines \
  && npm cache clean --force
COPY --from=pages /app/packages/db/src/generated packages/db/src/generated
COPY packages/db/src/index.ts packages/db/src/
COPY packages/shared/src packages/shared/src
COPY packages/storage/src packages/storage/src
COPY apps/api/src apps/api/src
COPY apps/api/scripts apps/api/scripts
COPY apps/worker/src apps/worker/src
ENV NODE_ENV=production
USER node
CMD ["node", "apps/api/src/index.ts"]

FROM caddy:2-alpine AS web
COPY deploy/Caddyfile /etc/caddy/Caddyfile
COPY --from=pages /app/apps/web/dist /srv/web
COPY --from=pages /app/apps/demo-shop/dist /srv/shop
