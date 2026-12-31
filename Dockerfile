FROM node:22-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends python3 python3-venv ffmpeg && rm -rf /var/lib/apt/lists/* \
 && python3 -m venv /opt/voice && /opt/voice/bin/pip install --no-cache-dir wyoming-faster-whisper wyoming-piper aioesphomeapi==46.37.0 'yt-dlp[default]'
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY src ./src
RUN mkdir /data && chown node:node /data
# Claude Code is not in the image: with INSTALL_CLAUDE=true it is installed into /data, where its login also stays.
ENV PATH=/opt/voice/bin:$PATH:/data/claude/node_modules/.bin DATA_DIR=/data EMBEDDED_VOICE=true TZ=Europe/Madrid CLAUDE_CONFIG_DIR=/data/claude-home/.claude
USER node
VOLUME /data
EXPOSE 8787
CMD ["node", "src/server.js"]
