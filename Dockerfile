FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY index.html ./
COPY public ./public
COPY src ./src
COPY phone ./phone
RUN npm run build

FROM node:24-bookworm-slim
WORKDIR /app
RUN mkdir /data && chown node:node /data
COPY --from=build /app/dist ./dist
COPY package.json server.js backup.js backup-service.js phone-service.js storage.js LICENSE BRANDING.md SECURITY.md ./
ENV PIXLBOX_DATA=/data PIXLBOX_CONTAINER=1
USER node
EXPOSE 4377
CMD ["node","server.js"]
