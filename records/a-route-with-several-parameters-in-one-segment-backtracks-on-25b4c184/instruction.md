# A route with several parameters in one segment backtracks on long input

`compile_path` gives each parameter in a path segment the same open-ended regex. With a route like `/date/{year}-{month}-{day}/`, a long run of dashes makes the regex backtrack, and a path that should be a 404 can match.

The repo is in `/app`. This check fails when run from `/app`:

```sh
python -m pytest tests/test_routing.py
```

It ends with:

```text
assert client.get("/date/2024-Q1-05-06").json() == {"year": "2024-Q1", "month": "05", "day": "06"}
        assert client.get("/date/-2024-05-06").json() == {"year": "-2024", "month": "05", "day": "06"}
>       assert client.get("/date/" + "-" * 1000 + "/").status_code == 404
E       AssertionError: assert 200 == 404
E        +  where 200 = <Response [200 OK]>.status_code
E        +    where <Response [200 OK]> = get((('/date/' + ('-' * 1000)) + '/'))
E        +      where get = <starlette.testclient.TestClient object at 0x10b242b40>.get

tests/test_routing.py:263: AssertionError
_______________ test_route_multiple_parameters_in_segment[trio] ________________

test_client_factory = functools.partial(<class 'starlette.testclient.TestClient'>, backend='trio', backend_options={})

    def test_route_multiple_parameters_in_segment(test_client_factory: TestClientFactory) -> None:
        def echo_params(request: Request) -> JSONResponse:
            return JSONResponse(request.path_params)

        app = Starlette(
            routes=[
                Route("/date/{year}-{month}-{day}", endpoint=echo_params),
                Route("/files/{page}.{lang}.html", endpoint=echo_params),
                Route("/dots/{name}.{ext}", endpoint=echo_params),
                Route("/posts/{slug}-{id:int}", endpoint=echo_params),
                Route("/mixed/{a}-{id:int}-{b}", endpoint=echo_params),
                Route("/tree/{prefix:path}/{name}", endpoint=echo_params),
                Route("/tree-dash/{prefix:path}-{name}", endpoint=echo_params),
                Route("/repos/{repo:path}/blob/{file:path}", endpoint=echo_params),
                Route("/paths/{a:path}/{b:path}/{c:path}/end", endpoint=echo_params),
                Route("/joined/{a:path}{b:path}", endpoint=echo_params),
                Route("/adj/{a}{b}{c}{d}/end", endpoint=echo_params),
                Host("{sub}.{dom}.example.org", app=Router(routes=[Route("/host", endpoint=echo_params)])),
            ]
        )
        client = test_client_factory(app)

        assert client.get("/date/2024-Q1-05-06").json() == {"year": "2024-Q1", "month": "05", "day": "06"}
        assert client.get("/date/-2024-05-06").json() == {"year": "-2024", "month": "05", "day": "06"}
>       assert client.get("/date/" + "-" * 1000 + "/").status_code == 404
E       AssertionError: assert 200 == 404
E        +  where 200 = <Response [200 OK]>.status_code
E        +    where <Response [200 OK]> = get((('/date/' + ('-' * 1000)) + '/'))
E        +      where get = <starlette.testclient.TestClient object at 0x10b26d7f0>.get

tests/test_routing.py:263: AssertionError
======================== 2 failed, 107 passed in 1.98s =========================
```

Change the code so the check passes. Do not remove, skip or weaken any test. The check runs with no network.
