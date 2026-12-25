# Set-Cookie flags with a value, like Secure=true, are not recognised

A boolean attribute such as `Secure`, `HttpOnly` or `Partitioned` still counts when it carries a value. `parseSetCookie` only looks for these names when there is no equals sign, so `Secure=true` is dropped.

The repo is in `/app`. This check fails when run from `/app`:

```sh
npx vitest run src/parse-set-cookie.spec.ts
```

It ends with:

```text
✓ cookie.parseSetCookie > with "max-age" > should ignore invalid max-age 0ms
   ✓ cookie.parseSetCookie > with "max-age" > should ignore max-age with partial digits 0ms
   ✓ cookie.parseSetCookie > with "max-age" > should ignore max-age with decimals 0ms
   ✓ cookie.parseSetCookie > with "max-age" > should parse negative max-age 0ms
   ✓ cookie.parseSetCookie > with "domain" > should set domain when provided 0ms
   ✓ cookie.parseSetCookie > with "path" > should set path when provided 0ms
   ✓ cookie.parseSetCookie > with "httpOnly" > should set httpOnly to true when set 0ms
   ✓ cookie.parseSetCookie > with "secure" > should set secure to true when set 0ms
   ✓ cookie.parseSetCookie > with "partitioned" > should set partitioned to true when set 0ms
   ✓ cookie.parseSetCookie > with "sameSite" > should set sameSite to 'Strict' when option is 'Strict' 0ms
   ✓ cookie.parseSetCookie > with "sameSite" > should set sameSite to 'Lax' when option is 'Lax' 0ms
   ✓ cookie.parseSetCookie > with "sameSite" > should set sameSite to 'None' when option is 'None' 0ms
   ✓ cookie.parseSetCookie > with "sameSite" > should ignore invalid SameSite values 0ms
   ✓ cookie.parseSetCookie > with "priority" > should set priority to 'Low' when option is 'Low' 0ms
   ✓ cookie.parseSetCookie > with "priority" > should set priority to 'Medium' when option is 'Medium' 0ms
   ✓ cookie.parseSetCookie > with "priority" > should set priority to 'High' when option is 'High' 0ms
   ✓ cookie.parseSetCookie > with "priority" > should ignore invalid Priority values 0ms

⎯⎯⎯⎯⎯⎯⎯ Failed Tests 1 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  src/parse-set-cookie.spec.ts > cookie.parseSetCookie > should ignore value of boolean attributes
AssertionError: expected { name: 'key', value: 'value' } to deeply equal { name: 'key', value: 'value', …(2) }

- Expected
+ Received

  {
-   "httpOnly": true,
    "name": "key",
-   "secure": true,
    "value": "value",
  }

 ❯ src/parse-set-cookie.spec.ts:69:70
     67|
     68|   it("should ignore value of boolean attributes", () => {
     69|     expect(parseSetCookie("key=value; HttpOnly=true; Secure=false")).t…
       |                                                                      ^
     70|       name: "key",
     71|       value: "value",

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[1/1]⎯

 Test Files  1 failed (1)
      Tests  1 failed | 33 passed (34)
```

Change the code so the check passes. Do not remove, skip or weaken any test. The check runs with no network.
