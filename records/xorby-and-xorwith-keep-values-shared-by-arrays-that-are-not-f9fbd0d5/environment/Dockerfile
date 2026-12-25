FROM node:24-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends git ca-certificates build-essential && rm -rf /var/lib/apt/lists/*
RUN corepack enable || npm install -g corepack && corepack enable
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0 CI=1
WORKDIR /app
RUN git init -q . && git remote add origin 'https://github.com/toss/es-toolkit' && git fetch -q --depth 1 origin 8858353fefff7a8c39c63dfc0887827d168b2f7d && git checkout -q FETCH_HEAD
COPY . /opt/cairn/
RUN if [ -s /opt/cairn/before.patch ]; then git apply --binary --whitespace=nowarn /opt/cairn/before.patch; fi
RUN YARN_NODE_LINKER=node-modules YARN_ENABLE_SCRIPTS=0 yarn install --immutable
