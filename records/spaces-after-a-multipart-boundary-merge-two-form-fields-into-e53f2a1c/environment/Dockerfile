FROM python:3.12-slim-bookworm
RUN apt-get update && apt-get install -y --no-install-recommends git ca-certificates build-essential && rm -rf /var/lib/apt/lists/*
COPY --from=ghcr.io/astral-sh/uv:0.9.7 /uv /usr/local/bin/uv
ENV CI=1 VIRTUAL_ENV=/app/.venv PATH=/app/.venv/bin:$PATH
WORKDIR /app
RUN git init -q . && git remote add origin 'https://github.com/Kludex/python-multipart' && git fetch -q --depth 1 origin 66e4fa49edd931ad1669674078844b1cbf2c0456 && git checkout -q FETCH_HEAD
COPY . /opt/cairn/
RUN if [ -s /opt/cairn/before.patch ]; then git apply --binary --whitespace=nowarn /opt/cairn/before.patch; fi
RUN uv sync --frozen --no-default-groups --group dev
