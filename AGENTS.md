# Working in this repository

- TypeScript ESM; relative imports use `.js` extensions.
- Keep `src/configTypes.ts` and `config.schema.json` aligned.
- Build: `npm run build` (includes copying the custom UI).
- Validate: `npm run lint`, `npm test`, `npm run build`.
- Add colocated Vitest tests that exercise production code.
- Preserve BSD-2-Clause licensing and upstream attribution.
- See `CLAUDE.md` and `.github/copilot-instructions.md` for architecture.
