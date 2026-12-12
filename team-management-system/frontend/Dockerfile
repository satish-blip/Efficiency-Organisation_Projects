FROM node:22-alpine AS deps
WORKDIR /app
COPY package.json ./
RUN npm install --no-audit --no-fund

FROM node:22-alpine AS build
WORKDIR /app
# Rewrites are resolved at build time, so the backend address is a build argument.
ARG BACKEND_URL=http://backend:8000
ENV BACKEND_URL=$BACKEND_URL NEXT_TELEMETRY_DISABLED=1
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build

FROM node:22-alpine AS run
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
RUN addgroup -S tms && adduser -S tms -G tms
COPY --from=build --chown=tms:tms /app/.next/standalone ./
COPY --from=build --chown=tms:tms /app/.next/static ./.next/static
USER tms
EXPOSE 3000
CMD ["node", "server.js"]
