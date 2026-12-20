FROM node:24-bookworm-slim

WORKDIR /app

COPY package*.json ./

RUN npm ci --include=dev

COPY src ./src
COPY tsconfig.json ./

EXPOSE 5002

CMD ["node", "--import", "tsx", "src/server.ts"]