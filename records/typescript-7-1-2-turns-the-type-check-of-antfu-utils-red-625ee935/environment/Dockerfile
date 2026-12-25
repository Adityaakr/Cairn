FROM node:22-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends git ca-certificates build-essential && rm -rf /var/lib/apt/lists/*
RUN corepack enable || npm install -g corepack && corepack enable
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0 CI=1
WORKDIR /app
RUN git init -q . && git remote add origin 'https://github.com/antfu/utils' && git fetch -q --depth 1 origin 91f8cf73bebddae8f7ebcac82e47c9bcba9805e2 && git checkout -q FETCH_HEAD
COPY . /opt/cairn/
RUN if [ -s /opt/cairn/before.patch ]; then git apply --binary --whitespace=nowarn /opt/cairn/before.patch; fi
RUN pnpm install --frozen-lockfile
