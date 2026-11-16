# Wasil AI — production image (Next.js standalone + Bun runtime)
# Build:  docker build -t wasil-ai .
# Run:    docker run -p 3000:3000 --env-file .env.production -v wasil-data:/app/data wasil-ai
#
# ISSUE-034 hardening: non-root USER (oven/bun:1 ships `bun`), HEALTHCHECK on
# /api/health (db check included), and the boot-time destructive
# `prisma db push --accept-data-loss` is no longer unconditional — set
# BOOTSTRAP_DB=1 for first-boot provisioning (loud warning, no `|| true`,
# failures visible). Once ISSUE-014 (migrations) lands, the documented deploy
# step is `prisma migrate deploy` run OUTSIDE the container boot; this flag
# stays emergency-only.
#
# Signals: ENABLE_DRAIN=1 activates the lifecycle policy in
# src/lib/server/lifecycle.ts — SIGTERM drains in-flight requests + SSE
# (grace window, DRAIN_GRACE_MS) then exits 0; uncaughtException/
# unhandledRejection log structured and exit 1. `exec bun server.js` keeps
# bun as the direct child of PID 1 so the signal actually arrives.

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
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0 \
    ENABLE_DRAIN=1 DRAIN_GRACE_MS=10000
COPY --from=build /app/.next/standalone ./
COPY --from=build /app/prisma ./prisma
COPY --from=build /app/node_modules/.prisma ./node_modules/.prisma
# Prisma engines live in the standalone bundle for sqlite; keep query engine reachable
COPY --from=build /app/node_modules/@prisma ./node_modules/@prisma
# ISSUE-034 req 1: /app/data is the SQLite volume — writable by the non-root
# `bun` user (ships in oven/bun:1); everything else stays root-owned read-only.
RUN mkdir -p /app/data && chown -R bun:bun /app/data
VOLUME ["/app/data"]
USER bun
EXPOSE 3000
# ISSUE-034 req 2: healthcheck the real probe (db liveness included).
# Start-up period is generous — schema bootstrap and cold caches make first
# boot slower than steady state.
HEALTHCHECK --interval=30s --timeout=5s --start-period=40s --retries=3 \
  CMD bun -e "fetch('http://127.0.0.1:3000/api/health').then(r=>{if(!r.ok)process.exit(1)}).catch(()=>process.exit(1))"
# ISSUE-034 req 3: no unconditional destructive push. Default boot is the
# server only; BOOTSTRAP_DB=1 performs the (still risky) push with a loud
# warning and visible failure — never silent.
CMD ["sh", "-c", "case \"$BOOTSTRAP_DB\" in 1|true) echo 'WARNING: BOOTSTRAP_DB=1 — running prisma db push --accept-data-loss (destructive boot bootstrap; migrate deploy is the documented deploy step)'; bunx prisma db push --skip-generate --accept-data-loss || exit 1;; esac; exec bun server.js"]
