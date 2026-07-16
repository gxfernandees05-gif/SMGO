# =============================================================================
# SMGO — imagem de produção (Next.js standalone)
# =============================================================================

FROM node:22-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
# `npm ci` reprodutível; scripts de pós-instalação desabilitados por segurança
# (nenhuma dependência de runtime precisa deles).
RUN npm ci --ignore-scripts

FROM node:22-alpine AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    HOSTNAME=0.0.0.0 \
    PORT=3000

# O output standalone traz server.js + o mínimo de node_modules.
COPY --from=build /app/.next/standalone ./
COPY --from=build /app/.next/static ./.next/static
COPY --from=build /app/public ./public

# Volume dos anexos (UPLOADS_DIR=/dados/uploads no compose).
RUN mkdir -p /dados/uploads && chown -R node:node /dados /app
USER node

EXPOSE 3000
CMD ["node", "server.js"]
