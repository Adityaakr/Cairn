# The Allow header on a 405 lists methods in a different order each run

The route keeps its methods in a set and joins them as they come. The order depends on the hash seed, so the same app can answer with a different `Allow` header. It should be sorted.

The repo is in `/app`. This check fails when run from `/app`:

```sh
python -m pytest tests/test_routing.py
```

It ends with:

```text
============================= test session starts ==============================
platform darwin -- Python 3.12.15, pytest-9.1.1, pluggy-1.6.0
codspeed: 5.0.3 (disabled, mode: walltime, callgraph: not supported, timer_resolution: 41.7ns)
rootdir: /app
configfile: pyproject.toml
plugins: codspeed-5.0.3, anyio-4.15.1
collected 105 items

tests/test_routing.py .......................................F.......... [ 47%]
.............................F.........................                  [100%]

=================================== FAILURES ===================================
________________ test_route_405_allow_header_is_sorted[asyncio] ________________

test_client_factory = functools.partial(<class 'starlette.testclient.TestClient'>, backend='asyncio', backend_options={})

    def test_route_405_allow_header_is_sorted(test_client_factory: TestClientFactory) -> None:
        app = Starlette(routes=[Route("/", homepage, methods=["POST", "GET", "DELETE"])])
        client = test_client_factory(app)
        response = client.put("/")
        assert response.status_code == 405
>       assert response.headers["allow"] == "DELETE, GET, HEAD, POST"
E       AssertionError: assert 'GET, HEAD, DELETE, POST' == 'DELETE, GET, HEAD, POST'
E
E         - DELETE, GET, HEAD, POST
E         + GET, HEAD, DELETE, POST

tests/test_routing.py:1274: AssertionError
_________________ test_route_405_allow_header_is_sorted[trio] __________________

test_client_factory = functools.partial(<class 'starlette.testclient.TestClient'>, backend='trio', backend_options={})

    def test_route_405_allow_header_is_sorted(test_client_factory: TestClientFactory) -> None:
        app = Starlette(routes=[Route("/", homepage, methods=["POST", "GET", "DELETE"])])
        client = test_client_factory(app)
        response = client.put("/")
        assert response.status_code == 405
>       assert response.headers["allow"] == "DELETE, GET, HEAD, POST"
E       AssertionError: assert 'GET, HEAD, DELETE, POST' == 'DELETE, GET, HEAD, POST'
E
E         - DELETE, GET, HEAD, POST
E         + GET, HEAD, DELETE, POST

tests/test_routing.py:1274: AssertionError
======================== 2 failed, 103 passed in 2.37s =========================
```

Change the code so the check passes. Do not remove, skip or weaken any test. The check runs with no network.
