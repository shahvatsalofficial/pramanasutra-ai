# SPDX-License-Identifier: Apache-2.0
# Copyright (c) Vatsal Shah
# Offline image. The build context is the repository root.
# docker build -f packaging/Dockerfile -t pramanasutra:local .
FROM node:24.15.0-bookworm-slim
RUN useradd --create-home --uid 10001 --shell /usr/sbin/nologin pramana
WORKDIR /opt/pramanasutra
COPY package.json package.json
COPY packages packages
USER pramana
ENTRYPOINT ["node", "/opt/pramanasutra/packages/cli/bin/pramanasutra.mjs"]
CMD ["doctor"]
