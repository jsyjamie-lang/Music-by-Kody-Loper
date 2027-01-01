FROM node:24-bookworm-slim

WORKDIR /app

COPY package.json package-lock.json ./

RUN npm ci --include=dev --allow-remote=all --ignore-scripts

COPY . .

RUN npm run build && npm run lint

ENV NODE_ENV=production
ENV PORT=8080
ENV FIREBASE_PROJECT_ID=musicbykodyloper-519404
ENV FIRESTORE_DATABASE_ID="(default)"

RUN chown -R node:node /app

USER node

EXPOSE 8080

CMD ["node", "--import=tsx", "server.ts"]
