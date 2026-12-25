FROM node:22-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends git ca-certificates build-essential && rm -rf /var/lib/apt/lists/*
RUN corepack enable || npm install -g corepack && corepack enable
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0 CI=1
WORKDIR /app
RUN git init -q . && git remote add origin 'https://github.com/jshttp/cookie' && git fetch -q --depth 1 origin bc66a7e66b99ad66de81b730492d0aba49f60eb6 && git checkout -q FETCH_HEAD
COPY . /opt/cairn/
RUN if [ -s /opt/cairn/before.patch ]; then git apply --binary --whitespace=nowarn /opt/cairn/before.patch; fi
RUN npm ci
