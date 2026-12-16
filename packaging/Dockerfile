# SPDX-License-Identifier: Apache-2.0
# Copyright (c) Vatsal Shah
# Offline image. The build context is the repository root.
# docker build -f packaging/Dockerfile -t pramanasutra:local .
FROM node:24.15.0-bookworm-slim@sha256:4e6b70dd6cbfc88c8157ba19aa3d9f9cce6ba4703576d55459e45efcbc9c5f5d
RUN useradd --create-home --uid 10001 --shell /usr/sbin/nologin pramana
WORKDIR /opt/pramanasutra
COPY package.json package.json
COPY packages packages
USER pramana
ENTRYPOINT ["node", "/opt/pramanasutra/packages/cli/bin/pramanasutra.mjs"]
CMD ["doctor"]
