FROM node:22-alpine

WORKDIR /app

COPY package.json tsconfig.base.json eslint.config.mjs ./
COPY packages/shared/package.json packages/shared/package.json
COPY apps/backend/package.json apps/backend/package.json
COPY apps/frontend/package.json apps/frontend/package.json

COPY package-lock.json ./
RUN npm ci

COPY packages ./packages
COPY apps/backend ./apps/backend

EXPOSE 3000

CMD ["npm", "run", "dev", "--workspace", "@imperia/backend"]
