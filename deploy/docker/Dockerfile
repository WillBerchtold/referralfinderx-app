# The web app's image for the one-command setup (referralfinderx-server: setup, deploy/compose.yml): the app built
# with the clinic's own settings, served by Caddy, which also gets and renews the HTTPS certificate and passes /api/
# to the API. Both base images are pinned by digest. Build from the repository's root:
#
#   docker build -f deploy/docker/Dockerfile --build-arg VITE_API_URL=https://referrals.example.org/api ... .
#
# Every VITE_ value ends up in the public bundle; none is a secret (docs/hosting.md).

FROM node:22.24-alpine@sha256:83d923b3c7447fd998cbada9d918d67f64efc7375a104f4ce681f0e8cd496400 AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
ARG VITE_API_URL
ARG VITE_AUTH_PROVIDER=oidc
ARG VITE_OIDC_ISSUER
ARG VITE_OIDC_CLIENT_ID
ARG VITE_OIDC_SCOPE
ARG VITE_OIDC_BUTTON_LABEL
ARG VITE_APP_ORIGIN
ARG VITE_APP_NAME
ARG VITE_CONTACT_EMAIL
ARG VITE_MAP_TILES_URL=/map/streets.pmtiles
RUN npm run build \
 && node scripts/headers-to-caddy.mjs dist/_headers > /app/headers.caddy \
 && rm dist/_headers

# The trial (`./setup try`) also carries the invented sample's small map, from sample-map/ (OpenStreetMap data,
# ODbL). The clinic's image does not; its streets are fetched for its own states into its own server.
FROM build AS trial-map
RUN mkdir -p /map && cp sample-map/milwaukee.pmtiles /map/streets.pmtiles

FROM caddy:2.11-alpine@sha256:003a97808e781aa9f7e75cc2f43d34d461099031faf5e20faefb9f61126836f0 AS web
# An ordinary user. Caddy listens on 8080 and 8443 inside; the host's 80 and 443 lead there.
RUN addgroup -S -g 10002 web && adduser -S -D -H -u 10002 -G web web \
 && mkdir -p /data /config /srv/map && chown web:web /data /config
COPY --from=build /app/dist /srv/www
COPY --from=build /app/headers.caddy /etc/caddy/headers.caddy
ENV XDG_DATA_HOME=/data XDG_CONFIG_HOME=/config
USER 10002:10002
EXPOSE 8080 8443

FROM web AS trial
COPY --from=trial-map /map/streets.pmtiles /srv/map/streets.pmtiles

FROM web
