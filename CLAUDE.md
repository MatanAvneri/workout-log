# Notes for Claude

- PR titles are semantic: `type: what changes`, in lower case after the colon, e.g. `fix: keep the Finish bar at the bottom`. Types: feat, fix, refactor, perf, docs, test, chore, ci, style, build, revert; an optional scope goes in brackets, `fix(sync): …`. The squash-merge commit takes the PR title, and CI checks it.
- Dependencies are installed exact (`npm i -E`) and at their latest version.
- GitHub Actions are pinned to their latest exact release tag; Node comes from `.nvmrc`.
