# Wasil AI — production image (Next.js standalone + Bun runtime)
# Build:  docker build -t wasil-ai .
# Run:    docker run -p 3000:3000 --env-file .env.production -v wasil-data:/app/data wasil-ai

FROM oven/bun:1 AS base
WORKDIR /app

# ---- deps + build ----
FROM base AS build
COPY package.json bun.lock ./
COPY prisma ./prisma
RUN bun install --frozen-lockfile
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
# DATABASE_URL is only needed at runtime; a placeholder keeps prisma generate/build happy.
ENV DATABASE_URL=file:./build.db
RUN bun run db:generate && bun run build

# ---- runtime ----
FROM base AS runner
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
COPY --from=build /app/.next/standalone ./
COPY --from=build /app/prisma ./prisma
COPY --from=build /app/node_modules/.prisma ./node_modules/.prisma
# Prisma engines live in the standalone bundle for sqlite; keep query engine reachable
COPY --from=build /app/node_modules/@prisma ./node_modules/@prisma
RUN mkdir -p /app/data
VOLUME ["/app/data"]
EXPOSE 3000
# Apply schema on boot (idempotent) then start the standalone server.
CMD ["sh", "-c", "bunx prisma db push --skip-generate --accept-data-loss || true; exec bun server.js"]
