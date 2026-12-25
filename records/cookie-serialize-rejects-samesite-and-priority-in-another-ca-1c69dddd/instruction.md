# cookie.serialize() rejects sameSite and priority in another case

`sameSite: 'Lax'` or `priority: 'High'` throws an invalid option error, because the value is compared with lowercase names as it is.

The repo is in `/app`. This check fails when run from `/app`:

```sh
npx vitest run src/serialize.spec.ts
```

It ends with:

```text
RUN  v2.1.2 /app

 ❯ src/serialize.spec.ts  (38 tests | 2 failed) 11ms
   × cookie.serialize(name, value, options) > with "priority" option > should set priority case insensitive
     → option priority is invalid: High
   × cookie.serialize(name, value, options) > with "sameSite" option > should set sameSite case insensitive
     → option sameSite is invalid: Lax

⎯⎯⎯⎯⎯⎯⎯ Failed Tests 2 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  src/serialize.spec.ts > cookie.serialize(name, value, options) > with "priority" option > should set priority case insensitive
TypeError: option priority is invalid: High
 ❯ Module.serialize src/index.ts:322:15
    320|         break;
    321|       default:
    322|         throw new TypeError(`option priority is invalid: ${options.pri…
       |               ^
    323|     }
    324|   }
 ❯ src/serialize.spec.ts:288:21

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[1/2]⎯

 FAIL  src/serialize.spec.ts > cookie.serialize(name, value, options) > with "sameSite" option > should set sameSite case insensitive
TypeError: option sameSite is invalid: Lax
 ❯ Module.serialize src/index.ts:339:15
    337|         break;
    338|       default:
    339|         throw new TypeError(`option sameSite is invalid: ${options.sam…
       |               ^
    340|     }
    341|   }
 ❯ src/serialize.spec.ts:333:21

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[2/2]⎯

 Test Files  1 failed (1)
      Tests  2 failed | 36 passed (38)
```

Change the code so the check passes. Do not remove, skip or weaken any test. The check runs with no network.
