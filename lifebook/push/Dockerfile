FROM node:22-alpine
WORKDIR /app
RUN npm install --no-audit --no-fund web-push@3.6.7
COPY worker.mjs .
CMD ["node", "worker.mjs"]
