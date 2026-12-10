# Base image: Google's Docker Hub mirror of the official image. Docker Hub hit its anonymous pull limit (2026-10-09)
# and ECR Public its "Data limit exceeded" (2026-10-24 in CI, 2026-10-31 in the v0.4.15 release build).
# Pinned by the multi-arch index digest, the same on all three registries on 2026-10-31:
# docker.io/library/node:22-slim = public.ecr.aws/docker/library/node:22-slim = mirror.gcr.io/library/node:22-slim =
# sha256:c3de60bf2f9dd0ac6370e6117950ff62d6e339527e7472301c9c78a017978392 (`docker buildx imagetools inspect`).
# To update Node: all three FROM lines together, the new digest compared on all three registries.

# ── Stage 1: Install dependencies ─────────────────────────────────────────────
FROM mirror.gcr.io/library/node:22-slim@sha256:c3de60bf2f9dd0ac6370e6117950ff62d6e339527e7472301c9c78a017978392 AS deps

RUN corepack enable && corepack prepare pnpm@10.26.2 --activate

WORKDIR /app

COPY . .
RUN pnpm install --frozen-lockfile --prod=false

# ── Stage 2: Build ────────────────────────────────────────────────────────────
FROM mirror.gcr.io/library/node:22-slim@sha256:c3de60bf2f9dd0ac6370e6117950ff62d6e339527e7472301c9c78a017978392 AS build

RUN corepack enable && corepack prepare pnpm@10.26.2 --activate

WORKDIR /app

COPY --from=deps /app ./

# `.git` is not in the build context, so the build cannot ask git which commit
# it is. The release workflow passes SOURCE_COMMIT; Railway exposes its own
# variable to the build. Either lands in runtimeConfig.public.build.commit,
# which /about and /api/health report. Leave both unset and the build shows
# its version alone.
ARG SOURCE_COMMIT=""
ARG RAILWAY_GIT_COMMIT_SHA=""
ENV SOURCE_COMMIT=$SOURCE_COMMIT
ENV RAILWAY_GIT_COMMIT_SHA=$RAILWAY_GIT_COMMIT_SHA

RUN pnpm build

# ── Stage 3: Production runtime ───────────────────────────────────────────────
FROM mirror.gcr.io/library/node:22-slim@sha256:c3de60bf2f9dd0ac6370e6117950ff62d6e339527e7472301c9c78a017978392 AS runtime

# git is required for content operations (clone, branch, commit, push).
# libjemalloc2: sharp/libvips on glibc fragments native memory, so RSS climbs
# for weeks and is only returned on restart (prod: heap ~190 MB, RSS ~700 MB
# and rising). sharp's docs recommend jemalloc on glibc; it is preloaded below
# through a stable path so the same line works on amd64 and arm64.
RUN apt-get update && apt-get install -y --no-install-recommends \
    git \
    ca-certificates \
    libjemalloc2 \
  && ln -s "$(find /usr/lib -name libjemalloc.so.2 | head -n 1)" /usr/local/lib/libjemalloc.so.2 \
  && rm -rf /var/lib/apt/lists/*

# Non-root user for security
RUN groupadd -r studio && useradd -r -g studio -m studio

WORKDIR /app

# Copy built output
COPY --from=build /app/.output ./.output

# Contentrain content (needed for UI strings via @contentrain/query)
COPY --from=build /app/.contentrain ./.contentrain

# Database migration runner + SQL lineage. The managed pair does NOT migrate
# at app start; the Railway pre-deploy command (`node scripts/migrate-postgres.mjs`)
# runs this before the new image serves, so the schema is always applied ahead
# of the release. The app bundles its own pg inside .output; this standalone
# runner lives outside that tree, so it gets a self-contained pg (its only
# non-builtin import, matched to the app's resolved 8.22.0).
COPY --from=build /app/scripts/migrate-postgres.mjs /app/scripts/verify-managed-schema.mjs ./scripts/
COPY --from=build /app/postgres/migrations ./postgres/migrations
COPY --from=build /app/supabase/migrations ./supabase/migrations
RUN printf '{"name":"studio-migrations","private":true,"type":"module"}\n' > package.json \
  && npm install --no-fund --no-audit pg@8.22.0 \
  && npm cache clean --force

# Git needs a writable home for config
ENV HOME=/home/studio
ENV NODE_ENV=production
ENV NITRO_PORT=3000
ENV NITRO_HOST=0.0.0.0
# jemalloc for the app and its native modules (see the apt step above).
ENV LD_PRELOAD=/usr/local/lib/libjemalloc.so.2

RUN chown -R studio:studio /app

USER studio

EXPOSE 3000

CMD ["node", ".output/server/index.mjs"]
