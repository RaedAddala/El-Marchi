FROM node:26.15.1-alpine AS build
ENV NX_DAEMON=false
WORKDIR /repo
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN npm install --global "$(node --print 'require("./package.json").packageManager')" && pnpm fetch
COPY . .
RUN pnpm install --frozen-lockfile --offline --trust-lockfile
RUN pnpm nx run-many --target=build --projects=api,web
RUN pnpm --filter @el-marchi/api deploy --prod --legacy /out/api

FROM node:26.15.1-alpine AS runtime
ENV NODE_ENV=production
WORKDIR /app

FROM runtime AS api
COPY --from=build /out/api/package.json ./
COPY --from=build /out/api/node_modules node_modules
COPY --from=build /repo/apps/api/drizzle drizzle
COPY --from=build /repo/apps/api/dist dist
RUN mkdir /storage && chown node:node /storage
USER node
EXPOSE 3000
CMD ["sh", "-c", "node dist/migrate.js && exec node dist/main.js"]

FROM runtime AS web
COPY --from=build /repo/apps/web/dist dist
USER node
EXPOSE 4000
CMD ["node", "dist/server/server.mjs"]

FROM caddy:2.11.9-alpine AS proxy
COPY infra/caddy /etc/caddy
RUN chown -R 1000:1000 /data /config
USER 1000

FROM build AS seed
ENV NODE_ENV=development
WORKDIR /repo/apps/api
RUN mkdir -p /storage /repo/var && chown node:node /storage /repo/var
USER node
ENTRYPOINT ["node", "scripts/seed/seed.ts"]
