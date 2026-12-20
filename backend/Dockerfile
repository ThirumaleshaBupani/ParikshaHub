FROM node:24-bookworm-slim

WORKDIR /app

RUN apt-get update && \
    apt-get install -y openssl ca-certificates && \
    rm -rf /var/lib/apt/lists/*

COPY package*.json ./
COPY prisma ./prisma

RUN npm ci

RUN npx prisma generate

COPY src ./src
COPY scripts ./scripts
COPY tsconfig.json ./

EXPOSE 5000

CMD ["node", "--import", "tsx", "src/server.ts"]