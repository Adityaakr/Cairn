# app.run() crashes when SERVER_NAME is an IPv6 address with a port

The server name is split at the first colon. For `[::1]:8080` that cuts the address apart, and reading the rest as a port raises a `ValueError`.

The repo is in `/app`. This check fails when run from `/app`:

```sh
python -m pytest tests/test_basic.py
```

It ends with:

```text
if not is_running_from_reloader():
                click.secho(
                    " * Ignoring a call to 'app.run()' that would block"
                    " the current 'flask' CLI command.\n"
                    "   Only call 'app.run()' in an 'if __name__ =="
                    ' "__main__"\' guard.',
                    fg="red",
                )

            return

        if get_load_dotenv(load_dotenv):
            cli.load_dotenv()

            # if set, env var overrides existing value
            if "FLASK_DEBUG" in os.environ:
                self.debug = get_debug_flag()

        # debug passed to method overrides all other sources
        if debug is not None:
            self.debug = bool(debug)

        server_name = self.config.get("SERVER_NAME")
        sn_host = sn_port = None

        if server_name:
            sn_host, _, sn_port = server_name.partition(":")

        if not host:
            if sn_host:
                host = sn_host
            else:
                host = "127.0.0.1"

        if port or port == 0:
            port = int(port)
        elif sn_port:
>           port = int(sn_port)
                   ^^^^^^^^^^^^
E           ValueError: invalid literal for int() with base 10: ':1]:8080'

src/flask/app.py:735: ValueError
=========================== short test summary info ============================
FAILED tests/test_basic.py::test_run_from_config[None-None-[::1]:8080-::1-8080] - ValueError: invalid literal for int() with base 10: ':1]:8080'
======================== 1 failed, 132 passed in 0.33s =========================
```

Change the code so the check passes. Do not remove, skip or weaken any test. The check runs with no network.
