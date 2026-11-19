FROM node:24-alpine

WORKDIR /app

ENV NODE_OPTIONS="--max-old-space-size=512"

RUN corepack enable

COPY . .

RUN pnpm install --frozen-lockfile --prod=false --filter @workspace/worker...

ENV NODE_ENV=production

USER node

CMD ["pnpm", "--filter", "@workspace/worker", "start"]
