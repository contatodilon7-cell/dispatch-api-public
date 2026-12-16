FROM node:22-bookworm-slim

WORKDIR /app

# deps nativas que o Baileys/sharp/voz precisa (ffmpeg + yt-dlp para Voice Spy e humanizador WhatsApp PTT)
RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates \
    curl \
    ffmpeg \
    python3 \
    make \
    g++ \
  && curl -fsSL https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp -o /usr/local/bin/yt-dlp \
  && chmod a+rx /usr/local/bin/yt-dlp \
  && rm -rf /var/lib/apt/lists/*

COPY package.json ./
RUN npm install --omit=dev --fetch-retries=5 --fetch-retry-mintimeout=2000 --fetch-retry-maxtimeout=15000 || (sleep 3 && npm install --omit=dev --fetch-retries=5)

COPY server.js whatsapp.js wa-manager.js personalizer.js db.js webhooks.js security.js totp.js split-engine.js voice-engine.js cloud-backup.js ops-billing.js backup-vault.js chatbot-engine.js ./
COPY public ./public
COPY config.docker.json ./config.json

RUN mkdir -p /app/data/wa-auth /app/data/wa-channels /app/data/logs /app/data/media /app/data/voices /app/data/voice-cache /app/data/whisper-cache /app/data/backups /app/data/chat-media /app/data/wa-avatars \
  && chown -R node:node /app

USER node
ENV NODE_ENV=production
ENV PORT=8080
EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=5s --start-period=40s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||8080)+'/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "server.js"]
