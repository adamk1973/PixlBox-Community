FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY index.html ./
COPY public ./public
COPY src ./src
RUN npm run build

FROM node:24-bookworm-slim
WORKDIR /app
RUN mkdir /data && chown node:node /data
COPY --from=build /app/dist ./dist
COPY package.json server.js backup.js LICENSE BRANDING.md SECURITY.md ./
ENV PIXLBOX_DATA=/data PIXLBOX_CONTAINER=1
USER node
EXPOSE 4377
CMD ["node","server.js"]
