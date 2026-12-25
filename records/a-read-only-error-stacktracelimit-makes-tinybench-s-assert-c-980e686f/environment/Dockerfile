FROM node:22-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends git ca-certificates build-essential && rm -rf /var/lib/apt/lists/*
RUN corepack enable || npm install -g corepack && corepack enable
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0 CI=1
WORKDIR /app
RUN git init -q . && git remote add origin 'https://github.com/tinylibs/tinybench' && git fetch -q --depth 1 origin 7666eb56f717e62a21e93678e7c1aa45e4da1255 && git checkout -q FETCH_HEAD
COPY . /opt/cairn/
RUN if [ -s /opt/cairn/before.patch ]; then git apply --binary --whitespace=nowarn /opt/cairn/before.patch; fi
RUN pnpm_config_pm_on_fail=ignore npx -y pnpm@11.26.0 install --frozen-lockfile --ignore-scripts
