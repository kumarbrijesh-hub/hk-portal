# Disruption Management System - Vite SPA + Express API in one container.
#
# Source staging: srcv7 (single consolidated tarball).
#
# The MCP deploy path cannot upload this tree as plain files: it ships file
# contents as JSON text, which does not round-trip ~1MB of source byte-exactly,
# and the staging bundle has a hard size ceiling somewhere just over 700KB.
# So the whole tree travels as one xz tarball split into 1500-byte chunks
# (srcv7.part-000.xz ... srcv7.part-136.xz), reassembled here.
#
# This replaces the old srcv3 + deltav1..deltav13 overlay stack. That scheme
# grew a new chunk family per release until the staged bundle crossed the size
# ceiling and every build failed in kaniko with "error resolving source context"
# before the Dockerfile ran at all. The dead families are zeroed to 1 byte in
# staging and ignored here; from this generation on, a release re-uploads one
# tarball instead of layering another delta on top.
#
# The local CLI path (blinkit-apps-cli) copies the real files and ships no
# chunks at all, so the reassembly below is skipped entirely there.
FROM node:22-bookworm-slim AS build

WORKDIR /app
COPY . .

# tar -J needs the xz binary; install it only if the base image lacks it.
RUN if ! command -v xz >/dev/null 2>&1; then \
      apt-get update && apt-get install -y --no-install-recommends xz-utils && \
      rm -rf /var/lib/apt/lists/*; \
    fi

# Reassemble and unpack the source tarball. Every step is checked: a chunk that
# failed to upload, or arrived corrupt, must break the build here rather than
# produce an image silently built from a stale tree.
RUN set -eu; \
    if ls srcv7.part-*.xz >/dev/null 2>&1; then \
      n="$(ls srcv7.part-*.xz | wc -l)"; \
      if [ "$n" -ne 137 ]; then \
        echo "FATAL: expected 137 srcv7 chunks, found $n" >&2; exit 1; \
      fi; \
      cat srcv7.part-*.xz > srcv7.tar.xz; \
      rm -f srcv7.part-*.xz; \
      xz -t srcv7.tar.xz; \
      rm -rf src; \
      tar -xJf srcv7.tar.xz; \
      rm -f srcv7.tar.xz; \
      echo "srcv7: unpacked $(find src -type f | wc -l) files under src/"; \
    fi; \
    rm -f appsrc.part-*.gz appsrc.tar.gz \
          srcpack.part-*.gz srcpack.tar.gz \
          srcv3.part-*.gz srcv3.tar.gz \
          deltav*.part-*.gz deltav*.tar.gz

# Guards for the nine reported items this generation ships. Each greps for a
# string that only the fixed code contains, so a half-transferred tree fails
# loudly at build time instead of quietly deploying the previous behaviour.
RUN set -eu; \
    grep -q 'auditOnly' src/types.ts; \
    grep -q 'auditOnly' server.ts; \
    grep -q 'auditOnly' src/utils/liveUpdateLog.ts; \
    grep -q 'hasReadableContent' src/utils/liveUpdateLog.ts; \
    grep -q 'startConfirmed' src/components/LiveTrackerForm.tsx; \
    grep -q 'Check the Disruption Start' src/components/LiveTrackerForm.tsx; \
    grep -q 'buildDailyTrendMatrix' src/utils/dailyTrendMatrix.ts; \
    grep -q 'TrendMatrix' src/components/CityTrendsView.tsx; \
    grep -q 'dms-heat-5' src/index.css; \
    grep -q 'BucketBadge' src/components/ActiveDisruptionsView.tsx; \
    grep -q 'viewerWriteRefused' server.ts; \
    grep -q 'viewerEmails' src/types.ts; \
    grep -q "sticky top-0 z-30" src/components/LiveTrackerTable.tsx; \
    echo "source guards: all nine items present"

RUN npm install --no-audit --no-fund
RUN npm run build

FROM node:22-bookworm-slim AS runtime

WORKDIR /app
ENV NODE_ENV=production
ENV PORT=8080
# JSON store lives on a mounted volume so records survive restarts.
ENV DATA_DIR=/data

COPY --from=build /app/package.json /app/package-lock.json* ./
RUN npm install --omit=dev --no-audit --no-fund

COPY --from=build /app/dist ./dist

RUN mkdir -p /data
VOLUME ["/data"]

EXPOSE 8080
CMD ["node", "dist/server.cjs"]
