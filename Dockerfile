FROM node:22-alpine
WORKDIR /opt/pramanasutra
COPY package.json ./
COPY packages/cli ./packages/cli
COPY policies ./policies
USER node
ENTRYPOINT ["node", "packages/cli/bin/pramanasutra.mjs"]
