# Long-running Node server, for hosts that can run a real browser.
#
# Vercel's serverless runtime can't run the listing scrapers — they need
# Chromium and a process that stays alive. This image is the other half of
# that story: deploy it to Render/Railway/Fly and the Zillow/Redfin/Realtor
# providers work alongside everything the serverless build already does.
#
# The base image ships Chromium and its system libraries pre-installed, so
# `playwright` needs no extra download step at build time.
FROM mcr.microsoft.com/playwright:v1.49.1-jammy

WORKDIR /app

# Install with dev deps present so TypeScript can build, then compile.
COPY package.json package-lock.json ./
RUN npm ci

COPY . .
RUN npm run build

ENV NODE_ENV=production
ENV PORT=3000
EXPOSE 3000

CMD ["node", "dist/server.js"]
