FROM --platform=$BUILDPLATFORM node:26-alpine AS frontend-builder

WORKDIR /build
RUN npm install --global corepack@0.36.0 \
    && corepack enable
COPY frontend/package.json frontend/pnpm-lock.yaml frontend/pnpm-workspace.yaml ./
RUN --mount=type=cache,target=/root/.local/share/pnpm/store \
    pnpm install --frozen-lockfile

COPY ./frontend .
COPY scripts/pack-frontend.mjs ./scripts/pack-frontend.mjs
ENV NODE_OPTIONS="--max-old-space-size=4096"
RUN pnpm build && node scripts/pack-frontend.mjs /build/dist /build/embedded-dist

# Copy dist to a stage with the target platform to avoid architecture mismatch
FROM alpine AS frontend-dist
COPY --from=frontend-builder /build/embedded-dist /dist

FROM golang:1.27.5-alpine3.24 AS backend-builder

WORKDIR /build

RUN apk add --no-cache git ca-certificates tzdata

COPY go.mod go.sum ./
COPY llm/go.mod llm/go.sum llm/
RUN --mount=type=cache,target=/go/pkg/mod \
    --mount=type=cache,target=/root/.cache/go-build \
    GOTOOLCHAIN=auto go mod download

COPY . .
COPY --from=frontend-dist /dist /build/internal/server/static/dist

ENV GO111MODULE=on \
    CGO_ENABLED=0 \
    GOOS=linux

RUN --mount=type=cache,target=/go/pkg/mod \
    --mount=type=cache,target=/root/.cache/go-build \
    GOTOOLCHAIN=auto go build \
    -tags=nomsgpack \
    -ldflags "-s -w -X 'github.com/tinelese/wivre/internal/build.Version=$(cat internal/build/VERSION 2>/dev/null || echo dev)' -X 'github.com/tinelese/wivre/internal/build.BuildTime=$(date -u +%Y-%m-%dT%H:%M:%SZ)'" \
    -o wivre \
    ./cmd/wivre && \
    ./scripts/verify-go-sse-dependency-test.sh && \
    ./scripts/verify-go-sse-dependency.sh ./wivre

FROM alpine

RUN apk add --no-cache ca-certificates tzdata
RUN addgroup -S -g 65532 wivre \
    && adduser -S -D -H -u 65532 -G wivre wivre

WORKDIR /app
COPY --from=backend-builder --chown=wivre:wivre /build/wivre /app/wivre
COPY LICENSE NOTICE MODIFICATIONS.md MODIFICATIONS.tsv BUILDING.md /app/licenses/
COPY frontend/NOTICE frontend/THIRD-PARTY-NOTICES.md /app/licenses/frontend/
COPY llm/LICENSE llm/COPYING /app/licenses/llm/
COPY llm/bedrock/NOTICE /app/licenses/llm/bedrock/NOTICE

# Keep root as the image default for backward compatibility with SQLite data
# directories created by older images. Deployments that have prepared writable
# volumes can still opt in to the unprivileged 65532:65532 user.

EXPOSE 8090
ENTRYPOINT ["/app/wivre"]
