FROM node:22.24.0-bookworm-slim
ENV NODE_ENV=production
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY main.mjs net.mjs circuits.mjs match.mjs score.mjs db.mjs book.mjs me.mjs table.mjs sim.mjs load.mjs dbload.mjs ./
RUN mkdir /data && chown node:node /data
USER node
ENV HOST=0.0.0.0 PORT=8790 PROXY=1 DB=/data/riders.db
VOLUME /data
EXPOSE 8790
CMD ["node", "main.mjs"]
