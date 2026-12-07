FROM node:22-alpine@sha256:4e5e4d771c83a7427bf92fa7706b43a3bb0e0374ff2583319a4af2e46e05e694
WORKDIR /opt/pramanasutra
COPY package.json ./
COPY packages/cli ./packages/cli
COPY policies ./policies
USER node
ENTRYPOINT ["node", "packages/cli/bin/pramanasutra.mjs"]
