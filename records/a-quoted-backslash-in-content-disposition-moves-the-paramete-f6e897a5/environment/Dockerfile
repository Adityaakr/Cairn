FROM python:3.12-slim-bookworm
RUN apt-get update && apt-get install -y --no-install-recommends git ca-certificates build-essential && rm -rf /var/lib/apt/lists/*
COPY --from=ghcr.io/astral-sh/uv:0.9.7 /uv /usr/local/bin/uv
ENV CI=1 VIRTUAL_ENV=/app/.venv PATH=/app/.venv/bin:$PATH
WORKDIR /app
RUN git init -q . && git remote add origin 'https://github.com/Kludex/python-multipart' && git fetch -q --depth 1 origin 3adaf2fdfc740130f1f478418f5749f59c2cd9fe && git checkout -q FETCH_HEAD
COPY . /opt/cairn/
RUN if [ -s /opt/cairn/before.patch ]; then git apply --binary --whitespace=nowarn /opt/cairn/before.patch; fi
RUN UV_DYNAMIC_VERSIONING_BYPASS=0.0.0 uv sync --frozen --no-default-groups --all-extras --group dev
