# Notes for Claude

- PR titles are semantic: `type: what changes`, in lower case after the colon, e.g. `fix: keep the Finish bar at the bottom`. Types: feat, fix, refactor, perf, docs, test, chore, ci, style, build, revert; an optional scope goes in brackets, `fix(sync): …`. The squash-merge commit takes the PR title, and CI checks it.
- Dependencies are installed exact (`npm i -E`) and at their latest version.
- GitHub Actions are pinned to their latest exact release tag; Node comes from `.nvmrc`.
- Names are readable words, never single letters (`exercise`, not `e`; `workout`, not `w`). The exception is the saved data's short field names (`d`, `w`, `r`, `ws`, `m`, `n`): they are the stored format, so existing data and backups still load.
- Code is formatted with oxfmt and linted with oxlint: run `npm run format` before committing; `npm run check` (and CI) fails on lint warnings or unformatted files.
- React components live in `js/components/`, one component per file, named after it (`ExerciseCard.tsx` holds `ExerciseCard`).
