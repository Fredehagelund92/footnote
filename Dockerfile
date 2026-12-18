# Footnote in containers (compose.yaml): the `service` image runs the service, and the `web` image
# serves the web app with nginx, forwarding /api/v1 to the service. For local evaluation on one
# computer (docs/try-the-demo.md), not for production use.
#
# The base images are pinned by digest, so a rebuild gets the same bytes. To move to a newer
# release, pull the tag and put its digest here: docker buildx imagetools inspect <image:tag>.

# Every package, for the web build.
FROM node:26-bookworm-slim@sha256:c54438ba7af5c051f986abcbd084d07111a0c442343f3c27941806a4dddcb57c AS deps
WORKDIR /app
COPY package.json package-lock.json .npmrc ./
COPY scripts/check-node-version.mjs scripts/
RUN npm ci

# The web app in http mode: it reads the service through /api/v1 on its own address.
FROM deps AS web-build
COPY . .
RUN VITE_API_MODE=http npx vite build \
    # Each text file also gzipped at the highest level, for nginx's gzip_static.
    && find dist/web -type f -regex '.*\.\(js\|css\|html\|svg\|txt\|json\|ico\)$' -exec gzip -9 -k -n {} + \
    # The security headers, with the hash of the theme script index.html carries inline.
    && node scripts/web-csp.ts dist/web/index.html docker/security-headers.conf security-headers.conf

# Only the packages the service runs with.
FROM node:26-bookworm-slim@sha256:c54438ba7af5c051f986abcbd084d07111a0c442343f3c27941806a4dddcb57c AS service-deps
WORKDIR /app
COPY package.json package-lock.json .npmrc ./
COPY scripts/check-node-version.mjs scripts/
RUN npm ci --omit=dev

FROM node:26-bookworm-slim@sha256:c54438ba7af5c051f986abcbd084d07111a0c442343f3c27941806a4dddcb57c AS service
# pg_dump and pg_restore of PostgreSQL 18, for backups and the restore drill
# (docs/back-up-restore-and-upgrade.md, "Back up"): Debian's own are older than the server. And git, which the
# sources that read a Git repository run (src/server/modules/connectors/git.ts). And PAM from
# bookworm-security, newer than the base image carries, for its high finding (CVE-2025-6020). And libzstd1, for
# its (CVE-2026-124851). And zlib1g, for its high finding (CVE-2026-85091). And libc6 and util-linux's packages,
# for their findings (CVE-2026-53613), and login and passwd (shadow-utils) for theirs (CVE-2026-150246), fixed in
# bookworm-security after the base image was built.
RUN apt-get update \
    && apt-get install -y --no-install-recommends --only-upgrade \
        libc6 libmount1 libsmartcols1 libuuid1 mount util-linux util-linux-extra \
        libpam-modules libpam-modules-bin libpam-runtime libpam0g libzstd1 zlib1g login passwd \
    && apt-get install -y --no-install-recommends ca-certificates postgresql-common \
    && /usr/share/postgresql-common/pgdg/apt.postgresql.org.sh -y \
    && apt-get install -y --no-install-recommends postgresql-client-18 git \
    && apt-get purge -y --auto-remove postgresql-common \
    && rm -rf /var/lib/apt/lists/*
# Without npm: the people's commands run the package.json scripts with node --run
# (docs/back-up-restore-and-upgrade.md), and npm's own bundled packages bring high findings that no
# npm release has fixed yet, such as its tar's (GHSA-25mm-r35j-6hgm).
RUN rm -rf /usr/local/lib/node_modules/npm /usr/local/bin/npm /usr/local/bin/npx
WORKDIR /app
COPY --from=service-deps /app/node_modules node_modules
# What the service runs: its code, the migrations, the seed and the demo model, which the demo
# reads from here (CMD), and the help pages Ask answers questions about Footnote from. Not the
# tests, the rest of the docs or the build scripts.
COPY package.json ./
COPY src src
COPY db db
COPY docs/help docs/help
# The keys the service makes on its first start (MCP, sign-in for agents), kept in a volume so a
# connected agent stays connected when the container is made again.
RUN mkdir -p /var/lib/footnote && chown node:node /var/lib/footnote
USER node
# The official MCP Registry's proof that this image is Footnote's: the name in server.json
# (docs/releasing.md, "The MCP Registry").
LABEL io.modelcontextprotocol.server.name="io.github.Fredehagelund92/footnote"
# Production unless told otherwise: people sign in with the company's OpenID Connect provider
# (docs/run-in-production.md, "Run the image in production mode"), and the image refuses to start until
# that is set up. The demo's people picker needs NODE_ENV=development, which compose.yaml sets.
ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=3000 \
    MCP_DEV_KEY_FILE=/var/lib/footnote/mcp-dev-key.pem \
    FOOTNOTE_OAUTH_SIGNING_KEY_FILE=/var/lib/footnote/oauth-key.pem
EXPOSE 3000
# Ready once the database answers. Every 2 seconds while it starts (the first start loads the
# demo, a minute or two), then every 30.
HEALTHCHECK --start-period=5m --start-interval=2s --interval=30s --timeout=5s --retries=3 \
    CMD ["node", "-e", "fetch('http://127.0.0.1:3000/health/ready').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
# Gets the database ready (db/prepare.ts: migrations, and the demo when SEED_DEMO=on), then serves.
# With the demo on, the image reads its own copy of the demo Cube model (db/seed/cube) unless
# CUBE_MODEL_DIR names another folder or FOOTNOTE_SERVER_FOLDERS names one of the server's own, so
# the demo needs no folder shared from the host and never joins your own definitions. With it off
# and no folder named, it reads none: the install starts empty, and an admin connects a tool.
CMD ["sh", "-c", "[ \"$SEED_DEMO\" != on ] || [ -n \"$FOOTNOTE_SERVER_FOLDERS\" ] || export CUBE_MODEL_DIR=\"${CUBE_MODEL_DIR:-/app/db/seed/cube}\"; node db/prepare.ts && exec node src/server/main.ts"]

FROM nginx:1.31-alpine@sha256:25a0ee122bb000ec1286aa01f6dd34c8e01fb1a2c730e723398c513093cdc2c8 AS web
# nginx as its own user, not root: no `user` line (that needs root), its pid file and the
# config the entrypoint writes from the template in places that user owns. And busybox, newer than
# the base image carries, for its high finding (CVE-2026-140044).
RUN apk upgrade --no-cache libxml2 libcrypto3 libssl3 busybox busybox-binsh ssl_client \
    && sed -i '/^user /d; s,^pid .*,pid /tmp/nginx.pid;,' /etc/nginx/nginx.conf \
    && rm /etc/nginx/conf.d/default.conf \
    && chown -R nginx:nginx /var/cache/nginx /etc/nginx/conf.d
COPY docker/web.conf.template /etc/nginx/templates/default.conf.template
COPY --from=web-build /app/security-headers.conf /etc/nginx/footnote/security-headers.conf
COPY --from=web-build /app/dist/web /usr/share/nginx/html
USER nginx
# Where /api/v1 goes; nginx fills it into the template when it starts.
ENV FOOTNOTE_API_URL=http://footnote:3000
EXPOSE 8080
HEALTHCHECK --start-period=30s --start-interval=1s --interval=30s --timeout=5s --retries=3 \
    CMD ["wget", "-q", "-O", "/dev/null", "http://127.0.0.1:8080/"]
