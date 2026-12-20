// Every screen, as pure functions of (state, ui). Clicks are wired by data-a in app.js.
// Preact components written with htm: HTML-like templates, escaped for us, no build step.
import { h } from "../vendor/preact.mjs";
import htm from "../vendor/htm.mjs";
import {
  num,
  fmt,
  range,
  hint,
  setsText,
  setCount,
  machineOf,
  lastTime,
  topWeight,
  tally,
  clock,
  duration,
} from "./model";
import { tableText } from "./io";
const html = htm.bind(h);
const notesLine = (notes) =>
  (notes || [])
    .map((note, index) => (note ? "Set " + (index + 1) + ": " + note : ""))
    .filter(Boolean)
    .join(" · ");

/** The page: header, workout tabs and one card per exercise. */
export function Workout({ state, workout, ui, status }) {
  return html`
    <header class="hdr">
      <div class="title"><h1>${workout ? workout.name : "Workouts"}</h1><p class="status">${status}</p></div>
      <button class="chip" data-a="history">History</button>
      <button class="chip" data-a="manage">Manage</button>
    </header>
    ${
      state.workouts.length > 0 &&
      html`<nav class="days glass">
      ${state.workouts.map((tab, index) => html`<button key=${tab.id} class="day" data-a="day" data-id=${tab.id} aria-pressed=${tab.id === state.active}><span class="n">${index + 1}</span>${tab.name}</button>`)}
    </nav>`
    }
    ${
      workout
        ? [
            ...workout.exercises.map(
              (exercise) =>
                html`<${ExerciseCard} key=${exercise.id} exercise=${exercise} pick=${ui.pick} />`,
            ),
            html`<button key="add" class="add" data-a="addex">Add an exercise</button>`,
          ]
        : html`<div class="card empty-state"><h2>No workouts yet</h2>
          <p>Paste your table from Notes, or import a backup file, and it becomes a workout you can log against.</p>
          <button class="primary" data-a="manage">Import a workout</button></div>`
    }`;
}

function ExerciseCard({ exercise, pick }) {
  const id = exercise.id,
    weight = num(exercise.weight),
    picking = pick?.exercise === exercise.id,
    picked = picking ? pick.set : -1;
  if (exercise.skip)
    return html`<section class="card ex skipped"><div class="head">
      <p class="name"><b>${exercise.name}</b><span>Skipped today</span></p>
      <button class="link" data-a="unskip" data-id=${id}>Undo</button></div></section>`;
  const count = setCount(exercise),
    previous = lastTime(exercise),
    machine = machineOf(exercise),
    advice = hint(exercise);
  const lastNote = picking && exercise.last?.notes?.[picked];
  const sets = [];
  for (let setIndex = 0; setIndex < count; setIndex++) {
    const reps = exercise.today[setIndex];
    const tone =
      reps == null
        ? "empty"
        : reps >= exercise.max
          ? "top"
          : reps < exercise.min && !exercise.todayWs[setIndex]
            ? "low"
            : "";
    sets.push(html`<button class=${["set", tone, picked === setIndex ? "on" : ""].join(" ")} data-a="set" data-id=${id} data-set=${setIndex}
      aria-label=${"Set " + (setIndex + 1) + (reps == null ? ", not logged" : ", " + reps + " reps")}>
      <small>Set ${setIndex + 1}${exercise.todayWs[setIndex] ? " · " + exercise.todayWs[setIndex] : ""}${exercise.todayNotes[setIndex] ? " ✎" : ""}</small><span class="num">${reps ?? previous?.r[setIndex] ?? "–"}</span></button>`);
  }

  return html`<section class="card ex">
    <div class="head">
      <button class="name" data-a="edit" data-id=${id}><b>
        ${exercise.temp && html`<span class="tag">Today only</span>`}${exercise.tag && html`<span class="tag">${exercise.tag === "warmup" ? "Warm-up" : "Optional"}</span>`}${exercise.name}
      </b><span>${count} × ${range(exercise)}</span></button>
      ${
        weight != null
          ? html`<div class="wt">
            <button class="step" data-a="dec" data-id=${id} aria-label="Less weight">−</button>
            <input class="val num" type="number" inputmode="decimal" step="any" min="0" data-weight-of=${id} value=${fmt(weight)} aria-label="Weight" />
            <button class="step" data-a="inc" data-id=${id} aria-label="More weight">+</button>
          </div>`
          : html`<div class="wt txt"><button class="val" data-a="edit" data-id=${id}>${exercise.weight || "Set weight"}</button></div>`
      }
    </div>
    ${
      exercise.machines.length > 0 &&
      html`<div class="machines">
      ${exercise.machines.map((name) => html`<button key=${name} class="mach" data-a="machine" data-id=${id} data-machine=${name} aria-pressed=${name === machine}>${name}</button>`)}</div>`
    }
    <div class="sets">${sets}${count < 10 && html`<button class="set more" data-a="addset" data-id=${id} aria-label="Add a set for today">+</button>`}</div>
    ${
      picking &&
      html`
      <label class="setw">Different weight for set ${picked + 1}
        <input type=${weight != null ? "number" : "text"} inputmode="decimal" step="any" min="0" data-set-weight-of=${id} data-set=${picked}
          value=${exercise.todayWs[picked] ?? ""} placeholder=${exercise.todayWs[picked - 1] ?? exercise.weight} /></label>
      ${count > 1 && html`<button class="link drop" data-a="delset" data-id=${id}>Remove set ${picked + 1} for today</button>`}
      <input class="note-in" type="text" data-note=${id} data-set=${picked} value=${exercise.todayNotes[picked] ?? ""}
        placeholder=${lastNote ? "Last time: " + lastNote : "Note for set " + (picked + 1)} aria-label=${"Note for set " + (picked + 1)} />`
    }
    ${advice && html`<div class=${"hint " + advice.tone}><p>${advice.text}</p>${advice.to && html`<button data-a="apply" data-id=${id} data-weight=${advice.to}>Set ${advice.to}</button>`}</div>`}
  </section>`;
}

/**
 * Everything that floats above the list: the dock (rest timer, rep pad or Finish bar) and the open sheet.
 * Sheet fields are uncontrolled (defaultValue): a redraw, like the rest timer's, never overwrites typing.
 * Each sheet is keyed by what it shows, so opening another one starts from fresh fields.
 */
export function Layer({ state, workout, ui, rest }) {
  const sheet = ui.sheet;
  if (!sheet) {
    const { done, total } = tally(workout),
      picked = ui.pick && workout?.exercises.find((exercise) => exercise.id === ui.pick.exercise);
    if (!rest && !picked && !done) return null;
    return html`<div class="dock" key="dock">
      ${rest && html`<${Rest} timer=${rest} />`}
      ${
        picked
          ? html`<${Pad} exercise=${picked} setIndex=${ui.pick.set} />`
          : done > 0 &&
            html`<div class="bar glass"><button class="primary" data-a="finish">Finish workout · ${done} of ${total} sets</button></div>`
      }
    </div>`;
  }
  const type = sheet.type;
  const body =
    type === "history"
      ? History({ state })
      : type === "sess"
        ? EditSession({ ui })
        : type === "edit"
          ? EditExercise({ workout, ui })
          : type === "done"
            ? Done({ summary: sheet.summary })
            : Manage({ workout, ui });
  return (
    body &&
    html`<div class="veil fresh" key="veil" data-a="veil">
    <div class="sheet glass" key=${type + ":" + (sheet.id ?? sheet.session ?? "")} role="dialog" aria-modal="true">${body}</div></div>`
  );
}

/** The rep pad: 1-40 within thumb reach, the target range tinted and last time's reps ringed. */
function Pad({ exercise, setIndex }) {
  const now = exercise.today[setIndex],
    last = lastTime(exercise)?.r[setIndex],
    keys = [];
  for (let reps = 1; reps <= 40; reps++)
    keys.push(html`<button class=${"num" + (reps >= exercise.min && reps <= exercise.max ? " goal" : "") + (reps === last ? " last" : "") + (reps === now ? " cur" : "")}
      data-a="rep" data-reps=${reps} aria-label=${reps === last ? reps + ", last time" : undefined}>${reps}</button>`);
  return html`<div class="pad glass" role="group" aria-label=${"Reps for set " + (setIndex + 1)}>
    <p class="pad-h"><span><b>${exercise.name}</b> · Set ${setIndex + 1}${last != null ? " · last time " + last : ""}</span>
      ${now != null && html`<button class="link" data-a="rep" data-reps="">Clear</button>`}<button class="link" data-a="unpick">Done</button></p>
    <div class="keys">${keys}</div></div>`;
}

/** Rest countdown; app.js redraws it every quarter second. */
function Rest({ timer }) {
  if (timer.over)
    return html`<div class="rest over glass" role="status"><span class="t">Rest over</span><button data-a="restskip">OK</button></div>`;
  const left = Math.max(0, Math.ceil((timer.until - Date.now()) / 1000));
  return html`<div class="rest glass" role="timer" style=${"--p:" + ((100 * left) / timer.total).toFixed(1) + "%"}>
    <span class="t">Rest <b class="num">${clock(left)}</b></span>
    <button data-a="restadd" data-seconds="-15" aria-label="15 seconds less">−15</button>
    <button data-a="restadd" data-seconds="30" aria-label="30 seconds more">+30</button>
    <button data-a="restskip">Skip</button></div>`;
}

const Title = ({ text }) => html`<h2>${text}<button class="link" data-a="close">Done</button></h2>`;
const Row = ({ left, right, note }) =>
  html`<p class="sess"><span>${left}</span><span class="r">${right}</span>${note && html`<i>${note}</i>`}</p>`;
const plural = (count, word) => count + " " + word + (count === 1 ? "" : "s");

function Done({ summary }) {
  return html`<${Title} text="Workout saved" />
    <p class="note">${plural(summary.exercises, "exercise")}, ${plural(summary.sets, "set")}${summary.min ? ", " + duration(summary.min) : ""}.</p>
    ${
      summary.items.length
        ? html`<h3>Better than last time</h3>${summary.items.map((item) => html`<${Row} left=${item.n} right=${item.text} />`)}`
        : html`<p class="note">Same as last time across the board. Steady counts too.</p>`
    }`;
}

/** Top weight per session, oldest to newest. The History list below it is the table view. */
function Chart({ log }) {
  const points = log
    .map((result) => ({ date: result.d, weight: topWeight(result) }))
    .filter((point) => point.weight > -Infinity)
    .reverse();
  if (points.length < 2) return null;
  const weights = points.map((point) => point.weight),
    low = Math.min(...weights),
    high = Math.max(...weights);
  const WIDTH = 320,
    HEIGHT = 96,
    xOf = (index) => 12 + (index * (WIDTH - 24)) / (points.length - 1);
  const yOf = (weight) =>
    high === low ? HEIGHT / 2 : HEIGHT - 14 - ((weight - low) / (high - low)) * (HEIGHT - 28);
  const first = points[0],
    last = points[points.length - 1];
  return html`<h3>Top weight</h3><div class="chart">
    <svg viewBox=${"0 0 " + WIDTH + " " + HEIGHT} role="img" aria-label=${`Top weight over the last ${points.length} sessions, from ${fmt(first.weight)} to ${fmt(last.weight)}`}>
      <polyline points=${points.map((point, index) => xOf(index).toFixed(1) + "," + yOf(point.weight).toFixed(1)).join(" ")} />
      ${points.map((point, index) => html`<circle cx=${xOf(index).toFixed(1)} cy=${yOf(point.weight).toFixed(1)} r="4"><title>${niceDate(point.date)}: ${fmt(point.weight)}</title></circle>`)}</svg>
    <p class="axis"><span>${shortDate(first.date)} · <b>${fmt(first.weight)}</b></span><span>${shortDate(last.date)} · <b>${fmt(last.weight)}</b></span></p></div>`;
}
const shortDate = (date) => {
  const parsed = new Date(date + "T12:00:00");
  return isNaN(parsed.getTime())
    ? date
    : parsed.toLocaleDateString(undefined, { day: "numeric", month: "short" });
};

function EditExercise({ workout, ui }) {
  const sheet = ui.sheet,
    exercise = sheet.isNew
      ? sheet.draft
      : workout?.exercises.find((candidate) => candidate.id === sheet.id);
  if (!exercise) return null;
  return html`<${Title} text=${sheet.swap ? "Swap for today" : sheet.isNew ? "Add an exercise" : "Edit exercise"} />
    <label>Name<input type="text" name="name" defaultValue=${exercise.name} /></label>
    <div class="grid2">
      <label>Weight<input type="text" name="weight" defaultValue=${exercise.weight} placeholder="50, or “light”" /></label>
      <label>Step for − and +<input type="number" name="step" inputmode="decimal" step="any" defaultValue=${exercise.step} /></label>
    </div>
    <div class="grid3">
      <label>Sets<input type="number" name="sets" inputmode="numeric" defaultValue=${exercise.sets} /></label>
      <label>Reps from<input type="number" name="min" inputmode="numeric" defaultValue=${exercise.min} /></label>
      <label>Reps to<input type="number" name="max" inputmode="numeric" defaultValue=${exercise.max} /></label>
    </div>
    <label>Rest between sets, in seconds (0 for no timer)<input type="number" name="rest" inputmode="numeric" defaultValue=${exercise.rest} /></label>
    <label>Kind<select name="tag">
      <option value="">Main lift</option>
      <option value="warmup" selected=${exercise.tag === "warmup"}>Warm-up</option>
      <option value="optional" selected=${exercise.tag === "optional"}>Optional</option>
    </select></label>
    <label>Machines (optional)<input type="text" name="machines" defaultValue=${exercise.machines.join(", ")} placeholder="Cable, Smith machine" /></label>
    ${sheet.isNew && html`<label class="check"><input type="checkbox" name="temp" defaultChecked=${!!sheet.swap} disabled=${!!sheet.swap} /> Only for today’s session</label>`}
    <div class="row"><button class="btn solid" data-a="saveex">Save exercise</button></div>
    ${
      !sheet.isNew &&
      html`
      <div class="row">
        <button class="btn" data-a="up">Move up</button>
        <button class="btn" data-a="down">Move down</button>
        <button class="btn danger" data-a="delex">${ui.confirm === "delex" ? "Tap again to delete" : "Delete"}</button>
      </div>
      ${
        !exercise.temp &&
        html`<div class="row">
        <button class="btn" data-a="swap">Swap for today</button>
        <button class="btn" data-a="skip">Skip today</button>
      </div><p class="note">Both last for this session only; finishing the workout brings the exercise back.</p>`
      }
      <${Chart} log=${exercise.log} />
      ${
        exercise.log.length > 0 &&
        html`<h3>History</h3>${exercise.log
          .slice(0, 8)
          .map(
            (result) =>
              html`<${Row} left=${result.d + (result.m ? " · " + result.m : "")} right=${setsText(result.r || [], result.ws, result.w)} note=${notesLine(result.notes)} />`,
          )}`
      }`
    }`;
}

function Manage({ workout, ui }) {
  const armed = (key, yes, no) => (ui.confirm === key ? yes : no);
  return html`<${Title} text="Workouts and backup" />
    ${
      workout &&
      html`
      <label>Name of this workout<input type="text" id="f-wname" defaultValue=${workout.name} /></label>
      <h3>Export</h3>
      <textarea id="exp" readonly value=${tableText(workout)}></textarea>
      <div class="row"><button class="btn" data-a="copy">Copy table</button><button class="btn" data-a="file">Save backup file</button></div>
      <p class="note">The table pastes straight into Notes. The backup file holds every workout with its history.</p>
      <div class="row"><button class="btn" data-a="copyall">Copy all workouts</button></div>
      <p class="note">Every workout as one plan with DAY headings, for Replace all workouts.</p>`
    }
    <h3>Import</h3>
    <textarea id="imp" placeholder="Paste one table, your whole plan with its DAY 1, DAY 2 headings, or copied history"></textarea>
    <input type="file" id="f-file" accept=".json,.txt,.csv,.tsv,text/plain,application/json" />
    <div class="row">
      <button class="btn solid" data-a="impnew">Add as new workout</button>
      ${workout && html`<button class="btn" data-a="imprep">${armed("imprep", "Tap again to replace", "Replace this workout")}</button>`}
      ${workout && html`<button class="btn" data-a="impall">${armed("impall", "Tap again to replace all", "Replace all workouts")}</button>`}
    </div>
    <p class="note">A whole plan with DAY headings becomes one workout per day; a day whose name already exists is updated and keeps its history. A backup file replaces every workout. History copied from the History sheet is added to your sessions with Add or Replace this workout; sessions already here are skipped. Replace all workouts swaps every workout for the pasted plan and keeps your history: exercises with the same name keep their past sessions.</p>
    ${workout && html`<div class="row"><button class="btn danger" data-a="delw">${armed("delw", `Tap again to delete “${workout.name}”`, "Delete this workout")}</button></div>`}
    ${
      ui.cloud &&
      html`
      <h3>Account</h3>
      ${
        ui.user
          ? html`<p class="note">Signed in as ${ui.user}.</p><div class="row"><button class="btn" data-a="signout">Sign out</button></div><${Backups} ui=${ui} />`
          : html`<div class="row"><button class="btn" data-a="signin">Sign in with Google</button></div>`
      }
      <p class="note">Signed in, your workouts and history are also kept in your account and loaded on any phone you sign in on. They stay on this phone too, and the app works offline.</p>`
    }
    <h3>App</h3>
    <div class="row"><button class="btn" data-a="update">Update app</button></div>
    <p class="note">Loads the newest version of the app. Your workouts and history stay on this phone.</p>`;
}

/** The account's dated copies: one per day, plus one saved just before each restore. */
function Backups({ ui }) {
  if (ui.backups === "loading") return html`<p class="note">Loading earlier copies…</p>`;
  if (!Array.isArray(ui.backups))
    return html`<div class="row"><button class="btn" data-a="backups">Earlier copies</button></div>`;
  if (!ui.backups.length)
    return html`<p class="note">No earlier copies yet. One is kept for each day the app saves to your account.</p>`;
  return html`<p class="note">One copy per day, the last 30. Restoring replaces your workouts and history with that copy; what it replaces is kept as a copy too.</p>
    ${ui.backups.map((id) => {
      const [, date] = id.match(/^(\d{4}-\d{2}-\d{2})/) || [];
      const label =
        niceDate(date || id) +
        (id.includes("before-restore")
          ? " · before a restore at " + id.slice(-4, -2) + ":" + id.slice(-2)
          : "");
      return html`<p class="sess" key=${id}><span>${label}</span>
        <button class="link" data-a="restore" data-id=${id}>${ui.confirm === "restore:" + id ? "Tap again to restore" : "Restore"}</button></p>`;
    })}`;
}

function niceDate(date) {
  const parsed = new Date(date + "T12:00:00");
  return isNaN(parsed.getTime())
    ? date
    : parsed.toLocaleDateString(undefined, {
        weekday: "short",
        day: "numeric",
        month: "short",
        year: "numeric",
      });
}

/** The edit sheet works on a draft (ui.sheet.draft), so removing a row keeps what was typed in the others. */
function EditSession({ ui }) {
  const draft = ui.sheet.draft,
    field = (row, key, label, placeholder) =>
      html`<label>${label}<input type="text" data-field=${key} data-row=${row} value=${draft.items[row][key]} placeholder=${placeholder} /></label>`;
  return html`<h2>Edit session<button class="link" data-a="history">Cancel</button></h2>
    <div class="grid2">
      <label>Date<input type="date" data-field="date" value=${draft.date} /></label>
      <label>Workout<input type="text" data-field="name" value=${draft.name} /></label>
    </div>
    ${draft.items.map(
      (item, row) => html`
      <h3 key=${"h" + item.source}><span>${item.exercise || "Exercise"}</span><button class="link" data-a="delitem" data-row=${row}>Remove</button></h3>
      ${field(row, "exercise", "Exercise")}
      <div class="grid2">${field(row, "weight", "Weight")}${field(row, "reps", "Reps", "12, 10, 6 @40")}</div>
      <div class="grid2">${field(row, "machine", "Machine")}${field(row, "notes", "Notes", "2: felt easy | 3: grip")}</div>`,
    )}
    <div class="row"><button class="btn solid" data-a="savesess">Save session</button></div>
    <div class="row"><button class="btn danger" data-a="delsess">${ui.confirm === "delsess" ? "Tap again to delete this session" : "Delete session"}</button></div>
    <p class="note">“6 @40” is a set done at its own weight. Changes also update each exercise’s “Last time”.</p>`;
}

function History({ state }) {
  return html`<${Title} text="History" />
    ${
      !state.sessions.length
        ? html`<p class="note">No sessions yet. Log your sets and tap Finish workout, and each session is listed here.</p>`
        : html`<div class="row"><button class="btn" data-a="copyhist">Copy all history</button></div>
        ${state.sessions.map(
          (session, index) => html`
          <h3><span>${niceDate(session.d)} · ${session.name}${session.min ? " · " + duration(session.min) : ""}</span>
            <span><button class="link" data-a="editsess" data-session=${index}>Edit</button> <button class="link" data-a="copysess" data-session=${index}>Copy</button></span></h3>
          ${session.items.map((item) => html`<${Row} left=${item.n + (item.m ? " · " + item.m : "")} right=${setsText(item.r, item.ws, item.w)} note=${notesLine(item.notes)} />`)}`,
        )}`
    }`;
}
