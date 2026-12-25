FROM python:3.12-slim-bookworm
RUN apt-get update && apt-get install -y --no-install-recommends git ca-certificates build-essential && rm -rf /var/lib/apt/lists/*
COPY --from=ghcr.io/astral-sh/uv:0.9.7 /uv /usr/local/bin/uv
ENV CI=1 VIRTUAL_ENV=/app/.venv PATH=/app/.venv/bin:$PATH
WORKDIR /app
RUN git init -q . && git remote add origin 'https://github.com/python-attrs/cattrs' && git fetch -q --depth 1 origin 8a23a3163061936caafbe9c8f564b5a49b664a71 && git checkout -q FETCH_HEAD
COPY . /opt/cairn/
RUN if [ -s /opt/cairn/before.patch ]; then git apply --binary --whitespace=nowarn /opt/cairn/before.patch; fi
RUN uv sync --frozen --no-default-groups --all-extras --group test
