# Workout log

A personal workout tracker that runs as a home-screen web app on iPhone. Pick a training day, log reps per set, and it says whether to raise, hold or drop the weight based on each exercise's target rep range.

No server, no account, no build step. All data stays in the phone's local storage; this repo holds only the empty app.

<p>
  <img src="screenshots/log.png" width="250" alt="Logging reps for a set, with the target range highlighted">
  <img src="screenshots/history.png" width="250" alt="History of finished sessions">
  <img src="screenshots/manage.png" width="250" alt="Manage sheet with export and import">
</p>

The screenshots use the made-up example plan below.

## Install on iPhone

1. Open the GitHub Pages address of this repo in Safari.
2. Share → Add to Home Screen, then open it from the new icon.
3. Manage → Import: paste a table or choose a backup file.

Safari and the home-screen app keep separate storage, so import inside the home-screen app.

## Backup

Data lives only on the phone. Manage → Save backup file writes a JSON file with every workout and its history; importing that file with "Replace this workout" restores everything.

## Editing history

History → Edit next to a session opens it as a form: date, workout name, and per exercise its name, weight, reps (`12, 10, 6 @40`, where `@40` is a set at its own weight), machine and notes (`2: felt easy | 3: grip`). Remove drops one exercise from the session; Delete session removes it all. Saving also updates each exercise's "Last time".

## All workouts at once

- **Copy all workouts** (Manage) copies every workout as one plan with `DAY 1 — Name` headings, ready to edit in Notes.
- **Replace all workouts** (Manage → Import) swaps every workout for the pasted plan (a backup file or one table also work). History stays: past sessions are untouched, and an exercise keeps its past results when one with the same name existed, preferably in the workout of the same name. It asks for a second tap first.

## Import formats

- **One table**, one exercise per line, tab-separated: `Name<TAB>Weight<TAB>3 × 10-12`. Prefix a name with `[WARM-UP]` or `[OPTIONAL]` to tag it. An optional fourth column lists machines, comma-separated: `Row<TAB>40<TAB>3 × 8-12<TAB>Cable, Seated row`.
- **A whole plan** with `DAY 1 — NAME` style headings: one workout per day. A day whose name already exists is updated and keeps its history.
- **A JSON backup** saved by the app.
- **Copied history**, the tab-separated text from History → Copy all history, or Copy next to one session. Machine and notes (`2: text | 3: text`) are the last two columns; older copies without them still import. Its sessions are added; ones already present are skipped.

### Example

Paste this into Manage → Import and tap "Add as new workout" to get three workouts. Columns are separated by a tab; two or more spaces or a `|` also work. Row and Squat show the optional machines column (separate it with a tab or `|`).

```
DAY 1 — PUSH
[WARM-UP] Band Pull-Apart	light	2 × 15
Bench Press	50	3 × 8-10
Overhead Press	30	3 × 8-12
Push-up	bodyweight	3 × 10-15

DAY 2 — PULL
Row	40	3 × 8-12	Cable, Seated row
Lat Pulldown	45	3 × 10-12
[OPTIONAL] Curl	10	2 × 12-15

DAY 3 — LEGS
Squat	60	3 × 6-8	Rack, Smith
Leg Curl	25	3 × 10-12
Calf Raise	40	3 × 12-15
```

## Progression rule

Shown under each exercise once every set is logged, or from the last session. Warm-ups are skipped.

- every set at or above the top of the range: go up by the exercise's step
- every set below the bottom: drop by the step
- some sets below the bottom: hold until every set reaches it
- otherwise: hold, and show how many reps remain to top out every set

The + after the sets adds a set for today, and Remove set under the rep picker drops one; the plan keeps its set count. A set can be given its own weight under the rep picker (a drop set). The sets after it start from that weight. It is saved with the session and left out of the rule above.

Drop sets can also be part of the plan: Edit exercise → **Weight per set**, like `50, 50, 40`. Each set starts at its weight, and the field is left empty when every set uses the exercise's weight.

Under the rep picker, **Next time** takes a change for that set next session: `+2.5`, `-5`, or a weight like `55`. The set gets a ↗ and the field shows the weight it works out to. Finish workout puts it into the plan's weight for that set and lists it under "Next time" in the summary. When every set ends up at the same weight, that becomes the exercise's weight.

## During a workout

- **Rep pad.** Tap a set and a pad of 1–40 opens at the bottom of the screen, within thumb reach. The target range is tinted, and last time's reps for that set are ringed. Logging a set moves on to the next empty one. Empty sets show last time's reps faintly.
- **Rest timer.** Logging a new set starts a countdown above the pad (90 seconds unless the exercise's edit sheet says otherwise; 0 turns it off), with −15, +30 and Skip. It beeps when it ends.
- **Screen stays on** while a session has sets logged, so the timer stays visible without unlocking the phone. A web app can't ring on a locked phone.
- **Finish workout** shows how many sets are done, and finishing shows what went up since last time: more weight, more reps, or a best weight yet. It also shows how long the workout took, from the first set logged to Finish, and History lists that time on each session.
- **Top weight chart.** An exercise's edit sheet shows its top weight per session above its History.

## Changing a session

Tap an exercise's name to edit it. For today only you can:

- **Skip today**: the exercise folds away, with Undo.
- **Swap for today**: skip it and put another exercise in its place. If an exercise with that name exists in any workout, its last result and weight carry over.
- **Add an exercise** with "Only for today's session" ticked.

Tapping a set also shows a **note** field for that set (a ✎ marks sets with a note). Notes are saved with the session, and next time the same set's note shows as a hint.

An exercise can list **machines**: in its edit sheet (Machines, comma-separated) or as the fourth column of an imported table. Copy table writes them back in that column. They show as chips on the card: pick one per session, and the last one used is picked by default. "Last time" then follows the session on that machine.

Finishing the workout saves what was logged, drops the today-only exercises and brings the skipped ones back. They never reach the copied table.

## Account (optional)

Manage → Account → Sign in with Google signs in through Firebase. Signed in, the whole data is also kept as one document in the account (`users/{uid}` in Firestore) and loaded on any phone that signs in. It is saved a few seconds after a change and checked when the app opens or comes back to the front. When both sides changed, the newer one wins; on a phone's first sync, if both this phone and the account have data, the app asks which to keep. The Firebase config in `js/cloud.ts` is public by design. Access is limited by this Firestore rule, so each account reads and writes only its own data:

```
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /users/{uid}/{rest=**} {
      allow read, write: if request.auth != null && request.auth.uid == uid;
    }
  }
}
```

`{rest=**}` covers the account's main copy and the dated copies under it.

**Earlier copies:** each day the app saves to the account, it also keeps that day's copy in `users/{uid}/backups/{date}`; the last 30 are kept. Manage → Account → Earlier copies lists them, and Restore (two taps) puts one back. What it replaces is saved first as a copy named "before a restore", so a restore can be undone too.

## Code

| File                           | What it holds                                                                                                 |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------- |
| `index.html`                   | Page shell                                                                                                    |
| `styles.css`                   | All styling; colours are variables at the top, `.glass` is the floating material                              |
| `js/model.ts`                  | Data types (`State`, `Workout`, `Exercise`, `Session`), repair on load, progression rule, finishing a workout |
| `js/io.ts`                     | Import and export                                                                                             |
| `js/main.tsx`                  | Starts the app: draws it with React, keeps the Finish bar in place as the page shrinks, saves on leaving      |
| `js/components/`               | The screens, one React component per file; `App.tsx` puts them together                                       |
| `js/state.ts`                  | The app's one store, and the toast and status line; components read it with `useApp`                          |
| `js/ui.ts`                     | Small helpers shared by the sheets: copying, and wording for dates and notes                                  |
| `js/store.ts`                  | The app's state (data and what the screen shows) in a Zustand store, with every change as an action           |
| `js/sync.ts`                   | Saving on this phone and to the signed-in account, whenever the store's data changes                          |
| `js/timer.ts`                  | Rest timer, its beep, keeping the screen on                                                                   |
| `js/cloud.ts`                  | Firebase config, Google sign-in, the account's copy and its dated copies                                      |
| `public/`                      | Copied into the site as is: the web app manifest and icon                                                     |
| `vite.config.js`               | The build, and the offline cache (a service worker that caches every built file)                              |
| `js/logic.test.ts`             | Logic tests (Vitest)                                                                                          |
| `js/store.test.ts`             | Store action tests (Vitest)                                                                                   |
| `js/app.test.tsx`              | Component tests: the app drawn in jsdom and used by tapping and typing (Testing Library)                      |
| `tsconfig.json`                | Type check settings: strict, for every file                                                                   |
| `.github/workflows/check.yml`  | Tests, type check and build on every pull request, plus a semantic PR title                                   |
| `.github/workflows/deploy.yml` | Builds and publishes the site to GitHub Pages on every push to main                                           |

Set up once, then run locally (with the Node version in `.nvmrc`):

```bash
npm install
```

```bash
npm run dev
```

Test, type check and build (all three also run on every pull request):

```bash
npm test
```

```bash
npm run check
```

`npm run check` also runs oxlint and checks the formatting with oxfmt. To format everything:

```bash
npm run format
```

```bash
npm run build
```

The logic is TypeScript in strict mode, typed by `State`, `Workout`, `Exercise` and `Session` in `js/model.ts`, so a misspelled field or an unchecked empty value fails the check.

Deploy by pushing to `main`. The phone picks up a new version on the second launch after the push, or straight away with Manage → Update app.
