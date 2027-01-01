FROM --platform=$BUILDPLATFORM node:26-alpine AS frontend-builder

WORKDIR /build
RUN npm install --global --ignore-scripts --no-audit --no-fund pnpm@12.31.0
ENV HUSKY=0
COPY frontend/package.json frontend/pnpm-lock.yaml frontend/pnpm-workspace.yaml ./
RUN --mount=type=cache,target=/root/.local/share/pnpm/store \
    pnpm install --frozen-lockfile

COPY ./frontend .
COPY scripts/pack-frontend.mjs ./scripts/pack-frontend.mjs
RUN pnpm build && node scripts/pack-frontend.mjs /build/dist /build/embedded-dist

FROM --platform=$BUILDPLATFORM golang:1.27.5-alpine3.24 AS backend-builder

WORKDIR /build

RUN apk add --no-cache git ca-certificates tzdata

COPY go.mod go.sum ./
COPY llm/go.mod llm/go.sum llm/
RUN --mount=type=cache,target=/go/pkg/mod \
    --mount=type=cache,target=/root/.cache/go-build \
    GOTOOLCHAIN=auto go mod download

COPY . .
COPY --from=frontend-builder /build/embedded-dist /build/internal/server/static/dist

ARG TARGETARCH
ARG REVISION=local
ARG BUILD_TIME

ENV GO111MODULE=on \
    CGO_ENABLED=0 \
    GOOS=linux

RUN --mount=type=cache,target=/go/pkg/mod \
    --mount=type=cache,target=/root/.cache/go-build \
    GOTOOLCHAIN=auto GOARCH="$TARGETARCH" go build -mod=readonly -trimpath \
    -tags=nomsgpack \
    -ldflags "-s -w -X 'github.com/tinelese/wivre/internal/build.Commit=$REVISION' -X 'github.com/tinelese/wivre/internal/build.BuildTime=${BUILD_TIME:-$(date -u +%Y-%m-%dT%H:%M:%SZ)}'" \
    -o wivre \
    ./cmd/wivre && \
    ./scripts/verify-go-sse-dependency-test.sh && \
    ./scripts/verify-go-sse-dependency.sh ./wivre

FROM alpine:3.24
ARG REVISION=local
ARG VERSION=local
ARG BUILD_TIME
LABEL org.opencontainers.image.title="Wivre" \
      org.opencontainers.image.description="AI gateway with an embedded web console and command-line client" \
      org.opencontainers.image.source="https://github.com/tinelese/wivre" \
      org.opencontainers.image.documentation="https://github.com/tinelese/wivre/blob/main/docs/en/deploy.md" \
      org.opencontainers.image.revision="$REVISION" \
      org.opencontainers.image.version="$VERSION" \
      org.opencontainers.image.created="$BUILD_TIME"

RUN apk add --no-cache ca-certificates tzdata \
    && addgroup -S -g 65532 wivre \
    && adduser -S -D -H -u 65532 -G wivre -h /data wivre \
    && mkdir -p /data /etc/wivre \
    && chown 65532:65532 /data && chmod 700 /data
COPY --from=backend-builder --chmod=0555 /build/wivre /app/wivre
COPY LICENSE NOTICE /app/licenses/
COPY docs/legal/MODIFICATIONS.md docs/legal/MODIFICATIONS.tsv /app/licenses/docs/legal/
COPY docs/development/BUILDING.md /app/licenses/docs/development/
COPY frontend/NOTICE frontend/THIRD-PARTY-NOTICES.md /app/licenses/frontend/
COPY llm/LICENSE llm/COPYING /app/licenses/llm/
COPY llm/bedrock/NOTICE /app/licenses/llm/bedrock/NOTICE

ENV HOME=/data PATH=/app:$PATH
WORKDIR /data
USER 65532:65532
EXPOSE 8090
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
    CMD unset WIVRE_URL && exec /app/wivre status --timeout 3s --json >/dev/null
ENTRYPOINT ["/app/wivre"]
