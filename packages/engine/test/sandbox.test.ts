import { mkdtempSync, realpathSync, rmSync } from "node:fs";
import { createServer } from "node:net";
import { homedir, tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterAll, describe, it } from "vitest";
import { runSandboxed } from "../src/sandbox.js";

const work = realpathSync(mkdtempSync(join(tmpdir(), "cairn-sandbox-")));
const node = realpathSync(process.execPath);
const run = (command: string, extra = {}) =>
  runSandboxed(command, { cwd: work, writable: [work], readable: [dirname(dirname(node))], network: false, env: { PATH: `${dirname(node)}:/usr/bin:/bin`, HOME: work, TMPDIR: work }, timeoutMs: 20_000, ...extra });
const js = (code: string, extra = {}) => run(`node -e '${code}'`, extra);

describe.concurrent("the sandbox", () => {
  afterAll(() => rmSync(work, { recursive: true, force: true }));

  it("blocks names, addresses and UDP", async ({ expect }) => {
    const [name, address, udp] = await Promise.all([
      js(`require("dns").lookup("example.com", (e) => console.log(e ? "blocked" : "LEAK"))`),
      js(`require("net").connect(443, "1.1.1.1").on("connect", () => { console.log("LEAK"); process.exit() }).on("error", () => console.log("blocked"))`),
      js(`const s = require("dgram").createSocket("udp4"); s.send("x", 53, "1.1.1.1", (e) => { console.log(e ? "blocked" : "LEAK"); s.close() })`),
    ]);
    expect([name.output, address.output, udp.output]).toEqual(["blocked\n", "blocked\n", "blocked\n"]);
  });

  it("lets a test talk to its own server", async ({ expect }) => {
    const { output } = await js(`const s = require("http").createServer((q, r) => r.end("ok")).listen(0, () => fetch("http://localhost:" + s.address().port).then((r) => r.text()).then((t) => { console.log(t); s.close() }))`);
    expect(output).toBe("ok\n");
  });

  it("hides the home folder and blocks writes outside", async ({ expect }) => {
    const home = await run(`ls "${homedir()}"`);
    expect(home.code).not.toBe(0);
    const outside = join(dirname(work), "cairn-should-not-exist");
    expect((await run(`echo x > "${outside}"`)).code).not.toBe(0);
    expect((await run(`echo x > "${work}/inside"`)).code).toBe(0);
  });

  it.runIf(process.platform === "darwin")("cannot open apps, reach the keychain or run AppleScript", async ({ expect }) => {
    const results = await Promise.all([run("open -g https://example.com"), run("security find-generic-password -s cairn-none"), run(`osascript -e 'tell application "Finder" to count windows'`), run("launchctl submit -l cairn.probe -- /usr/bin/true")]);
    expect(results.every((result) => result.code !== 0)).toBe(true);
  });

  it.runIf(process.platform === "darwin")("opens a lock folder for files only, and only when asked", async ({ expect }) => {
    // Short, since a socket path has a limit of about 100 characters.
    const locks = realpathSync(mkdtempSync("/tmp/cairn-locks-"));
    const server = createServer((socket) => socket.end("LEAK"));
    await new Promise<void>((done) => server.listen(join(locks, "s"), done));
    try {
      const connect = `require("net").connect("${locks}/s").on("data", (d) => console.log(String(d))).on("error", () => console.log("blocked"))`;
      expect((await run(`echo x > "${locks}/lock"`)).code).not.toBe(0);
      expect((await run(`echo x > "${locks}/lock" && cat "${locks}/lock"`, { locks: [locks] })).output).toBe("x\n");
      expect((await js(connect, { locks: [locks] })).output).toBe("blocked\n");
      const out = await js(`require("net").connect(443, "1.1.1.1").on("connect", () => { console.log("LEAK"); process.exit() }).on("error", () => console.log("blocked"))`, { locks: [locks] });
      expect(out.output).toBe("blocked\n");
    } finally {
      server.close();
      rmSync(locks, { recursive: true, force: true });
    }
  });

  it("passes on the exit code and stops at the time limit", async ({ expect }) => {
    expect((await run("exit 7")).code).toBe(7);
    expect(await run("sleep 20 & sleep 20", { timeoutMs: 500 })).toMatchObject({ timedOut: true });
  });
});
