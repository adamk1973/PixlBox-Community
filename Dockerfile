# The digest covers amd64 and arm64. Dependabot proposes newer ones.
# The interface is the same everywhere, so build it once without emulation.
FROM --platform=$BUILDPLATFORM node:26-bookworm-slim@sha256:91800df00693b328158b9ed5ed77eb28d63afdba500fed37789eed57dc17e214 AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY index.html ./
COPY public ./public
COPY src ./src
COPY phone ./phone
RUN npm run build

FROM node:26-bookworm-slim@sha256:91800df00693b328158b9ed5ed77eb28d63afdba500fed37789eed57dc17e214
WORKDIR /app
RUN mkdir /data && chown node:node /data
COPY --from=build /app/dist ./dist
COPY package.json server.js access.js backup.js backup-service.js phone-service.js storage.js worker.js LICENSE BRANDING.md SECURITY.md ./
ENV PIXLBOX_DATA=/data PIXLBOX_CONTAINER=1
USER node
EXPOSE 4377
CMD ["node","server.js"]
