FROM node:24-slim AS build
WORKDIR /app/server
COPY server/package.json server/package-lock.json ./
RUN npm ci
COPY server/ ./
COPY src/shared /app/src/shared
RUN npm run build && npm prune --omit=dev

FROM node:24-slim
ARG VERSION=dev
ENV NODE_ENV=production INCREMENTAL_DATA_DIR=/data PORT=8787 INCREMENTAL_VERSION=$VERSION
WORKDIR /app
COPY --from=build /app/server/node_modules ./node_modules
COPY --from=build /app/server/dist ./dist
COPY server/package.json ./
VOLUME /data
EXPOSE 8787
HEALTHCHECK --interval=30s --timeout=5s CMD node -e "fetch('http://localhost:'+process.env.PORT+'/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
CMD ["node", "dist/main.mjs"]
