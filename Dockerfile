FROM node:20-alpine AS builder

WORKDIR /app

COPY package.json package-lock.json* ./
RUN npm install

COPY web/package.json web/
RUN cd web && npm install

COPY web ./web
RUN cd web && npm run build

COPY tsconfig.json ./
COPY src ./src
RUN npm run build

FROM node:20-alpine

WORKDIR /app

COPY package.json package-lock.json* ./
RUN npm install --only=production

COPY --from=builder /app/dist ./dist
COPY --from=builder /app/web/dist ./web/dist

ENV PORT=3000
EXPOSE 3000

CMD ["node", "dist/server.js"]

