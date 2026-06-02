# Contributing to PRBot

Thanks for helping improve PRBot.

## Local development

```bash
npm install
npm run typecheck
npm run lint
npm test
npm run build
```

The bundled `dist/` directory is kept in version control because GitHub Actions execute JavaScript actions from the checked-in bundle. Action users should not need an install or build step in the runner before `dist/index.js` starts.

## Pull requests

Please include focused tests for behavior changes, keep generated `dist/` output fresh with `npm run build`, and update the README when a user-facing option or command changes.
