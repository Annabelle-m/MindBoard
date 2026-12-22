# MindBoard: build instructions for reviewers

The add-on is written in TypeScript and bundled with esbuild (open source). Nothing is obfuscated or minified.

- Environment used: macOS, Node 26 and npm 11. Node 22 or later works, including the default reviewer environment.
- All dependencies come from the npm registry, with the versions pinned in `package-lock.json`.

```
npm ci
npm run build
```

The `dist/` folder then holds the exact content of the submitted add-on.

- `quickjs.wasm` and `sqlite.wasm` are copied unchanged from the npm packages `@jitl/quickjs-wasmfile-release-sync` and `sql.js`. They run the exercises' JavaScript and SQL in a local sandbox; no code is downloaded.
- The add-on's own code never assigns `innerHTML`. The linter warnings come from the bundled npm libraries (DOMPurify and Readability).
- The add-on needs an account on its API (`https://mindboard-api.vercel.app`). An account can be created from the add-on.
