FROM node:22-alpine
WORKDIR /app
COPY . .
RUN npm ci && npm run build
ENV NODE_ENV=production HOST=0.0.0.0 PORT=8787 PGLITE_DIR=/data/pg COOKIE_SECURE=true
RUN mkdir -p /data/pg && chown -R node:node /app /data
USER node
VOLUME ["/data/pg"]
EXPOSE 8787
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s CMD node -e "fetch('http://127.0.0.1:8787/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["npm", "-w", "@wendao/api", "run", "start"]
