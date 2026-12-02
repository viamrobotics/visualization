# closed-chain-ik core, vendored

- Upstream: https://github.com/gkjohnson/closed-chain-ik-js
- Commit: `3e01f7ba953daea5b0388135d9390504fd4ea0e2`
- Path copied: `src/core/`, the `.js` and `.d.ts` files only, including `utils/`.
- Left out: `src/core/API.md`, `src/three/`, `src/worker/`, and the top-level `src/index.js`.
- License: Apache-2.0, in `LICENSE` beside this file. Each file keeps its upstream notices.

## Runtime dependencies

Declared in the root `package.json` at the ranges upstream declares:
`gl-matrix ^3.3.0`, `linear-solve ^1.2.1`, `svd-js ^1.1.1`.

## Local changes

None. Every vendored file is byte-identical to upstream at the commit above.

Only `src/lib/motion/ik/ikChain.ts` imports from this directory. It restates the ambient
`DOF` and `SOLVE_STATUS` enums as local constants instead of editing the `.d.ts` files here.

## Updating

Copy `src/core/` again at the new commit, re-apply each change listed under Local changes,
and update the commit above.
