# For Fly.io / Railway / any container host. Build from the repo root:
#   docker build -f deploy/Dockerfile -t ecovara .
# Mount a persistent volume at /app/data — that is the world.
FROM node:24-bookworm-slim
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build
ENV NODE_ENV=production HOST=0.0.0.0 PORT=8787
EXPOSE 8787
VOLUME /app/data
CMD ["node_modules/.bin/tsx", "server.ts", "--prod"]
