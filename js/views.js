// Every screen, as pure functions of (state, ui). Clicks are wired by data-a in app.js.
// Preact components written with htm: HTML-like templates, escaped for us, no build step.
import { h } from "../vendor/preact.mjs";
import htm from "../vendor/htm.mjs";
import { num, fmt, range, hint, setsText, setCount, machineOf, lastTime, topWeight, tally, clock, duration } from "./model.js";
import { tableText } from "./io.js";
const html = htm.bind(h);
const notesLine = (notes) => (notes || []).map((n, i) => (n ? "Set " + (i + 1) + ": " + n : "")).filter(Boolean).join(" · ");

/** The page: header, workout tabs and one card per exercise. */
export function Workout({ state, w, ui, status }) {
  return html`
    <header class="hdr">
      <div class="title"><h1>${w ? w.name : "Workouts"}</h1><p class="status">${status}</p></div>
      <button class="chip" data-a="history">History</button>
      <button class="chip" data-a="manage">Manage</button>
    </header>
    ${state.workouts.length > 0 && html`<nav class="days glass">
      ${state.workouts.map((x, i) => html`<button key=${x.id} class="day" data-a="day" data-id=${x.id} aria-pressed=${x.id === state.active}><span class="n">${i + 1}</span>${x.name}</button>`)}
    </nav>`}
    ${w
      ? [...w.exercises.map((e) => html`<${ExerciseCard} key=${e.id} e=${e} pick=${ui.pick} />`), html`<button key="add" class="add" data-a="addex">Add an exercise</button>`]
      : html`<div class="card empty-state"><h2>No workouts yet</h2>
          <p>Paste your table from Notes, or import a backup file, and it becomes a workout you can log against.</p>
          <button class="primary" data-a="manage">Import a workout</button></div>`}`;
}

function ExerciseCard({ e, pick }) {
  const id = e.id, n = num(e.weight), picking = pick?.ex === e.id, at = picking ? pick.set : -1;
  if (e.skip) return html`<section class="card ex skipped"><div class="head">
      <p class="name"><b>${e.name}</b><span>Skipped today</span></p>
      <button class="link" data-a="unskip" data-id=${id}>Undo</button></div></section>`;
  const count = setCount(e), prev = lastTime(e), m = machineOf(e), t = hint(e), lastNote = picking && e.last?.notes?.[at];
  const sets = [];
  for (let i = 0; i < count; i++) {
    const r = e.today[i];
    const cls = ["set", r == null ? "empty" : r >= e.max ? "top" : r < e.min && !e.todayWs[i] ? "low" : "", at === i ? "on" : ""].join(" ");
    sets.push(html`<button class=${cls} data-a="set" data-id=${id} data-i=${i} aria-label=${"Set " + (i + 1) + (r == null ? ", not logged" : ", " + r + " reps")}>
      <small>Set ${i + 1}${e.todayWs[i] ? " · " + e.todayWs[i] : ""}${e.todayNotes[i] ? " ✎" : ""}</small><span class="num">${r ?? prev?.r[i] ?? "–"}</span></button>`);
  }

  return html`<section class="card ex">
    <div class="head">
      <button class="name" data-a="edit" data-id=${id}><b>
        ${e.temp && html`<span class="tag">Today only</span>`}${e.tag && html`<span class="tag">${e.tag === "warmup" ? "Warm-up" : "Optional"}</span>`}${e.name}
      </b><span>${count} × ${range(e)}</span></button>
      ${n != null
        ? html`<div class="wt">
            <button class="step" data-a="dec" data-id=${id} aria-label="Less weight">−</button>
            <input class="val num" type="number" inputmode="decimal" step="any" min="0" data-w=${id} value=${fmt(n)} aria-label="Weight" />
            <button class="step" data-a="inc" data-id=${id} aria-label="More weight">+</button>
          </div>`
        : html`<div class="wt txt"><button class="val" data-a="edit" data-id=${id}>${e.weight || "Set weight"}</button></div>`}
    </div>
    ${e.machines.length > 0 && html`<div class="machines">
      ${e.machines.map((x) => html`<button key=${x} class="mach" data-a="machine" data-id=${id} data-m=${x} aria-pressed=${x === m}>${x}</button>`)}</div>`}
    <div class="sets">${sets}${count < 10 && html`<button class="set more" data-a="addset" data-id=${id} aria-label="Add a set for today">+</button>`}</div>
    ${picking && html`
      <label class="setw">Different weight for set ${at + 1}
        <input type=${n != null ? "number" : "text"} inputmode="decimal" step="any" min="0" data-sw=${id} data-i=${at}
          value=${e.todayWs[at] ?? ""} placeholder=${e.todayWs[at - 1] ?? e.weight} /></label>
      ${count > 1 && html`<button class="link drop" data-a="delset" data-id=${id}>Remove set ${at + 1} for today</button>`}
      <input class="note-in" type="text" data-note=${id} data-i=${at} value=${e.todayNotes[at] ?? ""}
        placeholder=${lastNote ? "Last time: " + lastNote : "Note for set " + (at + 1)} aria-label=${"Note for set " + (at + 1)} />`}
    ${t && html`<div class=${"hint " + t.tone}><p>${t.text}</p>${t.to && html`<button data-a="apply" data-id=${id} data-w=${t.to}>Set ${t.to}</button>`}</div>`}
  </section>`;
}

/**
 * Everything that floats above the list: the dock (rest timer, rep pad or Finish bar) and the open sheet.
 * Sheet fields are uncontrolled (defaultValue): a redraw, like the rest timer's, never overwrites typing.
 * Each sheet is keyed by what it shows, so opening another one starts from fresh fields.
 */
export function Layer({ state, w, ui }) {
  const s = ui.sheet;
  if (!s) {
    const { done, total } = tally(w), pad = ui.pick && w?.exercises.find((x) => x.id === ui.pick.ex);
    if (!ui.rest && !pad && !done) return null;
    return html`<div class="dock" key="dock">
      ${ui.rest && html`<${Rest} r=${ui.rest} />`}
      ${pad ? html`<${Pad} e=${pad} i=${ui.pick.set} />`
        : done > 0 && html`<div class="bar glass"><button class="primary" data-a="finish">Finish workout · ${done} of ${total} sets</button></div>`}
    </div>`;
  }
  const t = s.type;
  const body = t === "history" ? History({ state }) : t === "sess" ? EditSession({ ui }) : t === "edit" ? EditExercise({ w, ui })
    : t === "done" ? Done({ sum: s.sum }) : Manage({ w, ui });
  return body && html`<div class="veil fresh" key="veil" data-a="veil">
    <div class="sheet glass" key=${t + ":" + (s.id ?? s.i ?? "")} role="dialog" aria-modal="true">${body}</div></div>`;
}

/** The rep pad: 1-40 within thumb reach, the target range tinted and last time's reps ringed. */
function Pad({ e, i }) {
  const now = e.today[i], last = lastTime(e)?.r[i], keys = [];
  for (let k = 1; k <= 40; k++)
    keys.push(html`<button class=${"num" + (k >= e.min && k <= e.max ? " goal" : "") + (k === last ? " last" : "") + (k === now ? " cur" : "")}
      data-a="rep" data-n=${k} aria-label=${k === last ? k + ", last time" : undefined}>${k}</button>`);
  return html`<div class="pad glass" role="group" aria-label=${"Reps for set " + (i + 1)}>
    <p class="pad-h"><span><b>${e.name}</b> · Set ${i + 1}${last != null ? " · last time " + last : ""}</span>
      ${now != null && html`<button class="link" data-a="rep" data-n="">Clear</button>`}<button class="link" data-a="unpick">Done</button></p>
    <div class="keys">${keys}</div></div>`;
}

/** Rest countdown; app.js redraws it every quarter second. */
function Rest({ r }) {
  if (r.over) return html`<div class="rest over glass" role="status"><span class="t">Rest over</span><button data-a="restskip">OK</button></div>`;
  const left = Math.max(0, Math.ceil((r.until - Date.now()) / 1000));
  return html`<div class="rest glass" role="timer" style=${"--p:" + (100 * left / r.total).toFixed(1) + "%"}>
    <span class="t">Rest <b class="num">${clock(left)}</b></span>
    <button data-a="restadd" data-s="-15" aria-label="15 seconds less">−15</button>
    <button data-a="restadd" data-s="30" aria-label="30 seconds more">+30</button>
    <button data-a="restskip">Skip</button></div>`;
}

const Title = ({ t }) => html`<h2>${t}<button class="link" data-a="close">Done</button></h2>`;
const Row = ({ left, right, note }) => html`<p class="sess"><span>${left}</span><span class="r">${right}</span>${note && html`<i>${note}</i>`}</p>`;
const plural = (n, w) => n + " " + w + (n === 1 ? "" : "s");

function Done({ sum }) {
  return html`<${Title} t="Workout saved" />
    <p class="note">${plural(sum.exercises, "exercise")}, ${plural(sum.sets, "set")}${sum.min ? ", " + duration(sum.min) : ""}.</p>
    ${sum.items.length
      ? html`<h3>Better than last time</h3>${sum.items.map((x) => html`<${Row} left=${x.n} right=${x.text} />`)}`
      : html`<p class="note">Same as last time across the board. Steady counts too.</p>`}`;
}

/** Top weight per session, oldest to newest. The History list below it is the table view. */
function Chart({ log }) {
  const pts = log.map((l) => ({ d: l.d, v: topWeight(l) })).filter((p) => p.v > -Infinity).reverse();
  if (pts.length < 2) return null;
  const vs = pts.map((p) => p.v), lo = Math.min(...vs), hi = Math.max(...vs);
  const W = 320, H = 96, x = (i) => 12 + (i * (W - 24)) / (pts.length - 1);
  const y = (v) => (hi === lo ? H / 2 : H - 14 - ((v - lo) / (hi - lo)) * (H - 28));
  const a = pts[0], b = pts[pts.length - 1];
  return html`<h3>Top weight</h3><div class="chart">
    <svg viewBox=${"0 0 " + W + " " + H} role="img" aria-label=${`Top weight over the last ${pts.length} sessions, from ${fmt(a.v)} to ${fmt(b.v)}`}>
      <polyline points=${pts.map((p, i) => x(i).toFixed(1) + "," + y(p.v).toFixed(1)).join(" ")} />
      ${pts.map((p, i) => html`<circle cx=${x(i).toFixed(1)} cy=${y(p.v).toFixed(1)} r="4"><title>${niceDate(p.d)}: ${fmt(p.v)}</title></circle>`)}</svg>
    <p class="axis"><span>${shortDate(a.d)} · <b>${fmt(a.v)}</b></span><span>${shortDate(b.d)} · <b>${fmt(b.v)}</b></span></p></div>`;
}
const shortDate = (d) => { const t = new Date(d + "T12:00:00"); return isNaN(t.getTime()) ? d : t.toLocaleDateString(undefined, { day: "numeric", month: "short" }); };

function EditExercise({ w, ui }) {
  const s = ui.sheet, e = s.isNew ? s.draft : w?.exercises.find((x) => x.id === s.id);
  if (!e) return null;
  return html`<${Title} t=${s.swap ? "Swap for today" : s.isNew ? "Add an exercise" : "Edit exercise"} />
    <label>Name<input type="text" id="f-name" defaultValue=${e.name} /></label>
    <div class="grid2">
      <label>Weight<input type="text" id="f-weight" defaultValue=${e.weight} placeholder="50, or “light”" /></label>
      <label>Step for − and +<input type="number" id="f-step" inputmode="decimal" step="any" defaultValue=${e.step} /></label>
    </div>
    <div class="grid3">
      <label>Sets<input type="number" id="f-sets" inputmode="numeric" defaultValue=${e.sets} /></label>
      <label>Reps from<input type="number" id="f-min" inputmode="numeric" defaultValue=${e.min} /></label>
      <label>Reps to<input type="number" id="f-max" inputmode="numeric" defaultValue=${e.max} /></label>
    </div>
    <label>Rest between sets, in seconds (0 for no timer)<input type="number" id="f-rest" inputmode="numeric" defaultValue=${e.rest} /></label>
    <label>Kind<select id="f-tag">
      <option value="">Main lift</option>
      <option value="warmup" selected=${e.tag === "warmup"}>Warm-up</option>
      <option value="optional" selected=${e.tag === "optional"}>Optional</option>
    </select></label>
    <label>Machines (optional)<input type="text" id="f-machines" defaultValue=${e.machines.join(", ")} placeholder="Cable, Smith machine" /></label>
    ${s.isNew && html`<label class="check"><input type="checkbox" id="f-temp" defaultChecked=${!!s.swap} disabled=${!!s.swap} /> Only for today’s session</label>`}
    <div class="row"><button class="btn solid" data-a="saveex">Save exercise</button></div>
    ${!s.isNew && html`
      <div class="row">
        <button class="btn" data-a="up">Move up</button>
        <button class="btn" data-a="down">Move down</button>
        <button class="btn danger" data-a="delex">${ui.confirm === "delex" ? "Tap again to delete" : "Delete"}</button>
      </div>
      ${!e.temp && html`<div class="row">
        <button class="btn" data-a="swap">Swap for today</button>
        <button class="btn" data-a="skip">Skip today</button>
      </div><p class="note">Both last for this session only; finishing the workout brings the exercise back.</p>`}
      <${Chart} log=${e.log} />
      ${e.log.length > 0 && html`<h3>History</h3>${e.log.slice(0, 8).map((l) =>
        html`<${Row} left=${l.d + (l.m ? " · " + l.m : "")} right=${setsText(l.r || [], l.ws, l.w)} note=${notesLine(l.notes)} />`)}`}`}`;
}

function Manage({ w, ui }) {
  const sure = (k, yes, no) => (ui.confirm === k ? yes : no);
  return html`<${Title} t="Workouts and backup" />
    ${w && html`
      <label>Name of this workout<input type="text" id="f-wname" defaultValue=${w.name} /></label>
      <h3>Export</h3>
      <textarea id="exp" readonly value=${tableText(w)}></textarea>
      <div class="row"><button class="btn" data-a="copy">Copy table</button><button class="btn" data-a="file">Save backup file</button></div>
      <p class="note">The table pastes straight into Notes. The backup file holds every workout with its history.</p>
      <div class="row"><button class="btn" data-a="copyall">Copy all workouts</button></div>
      <p class="note">Every workout as one plan with DAY headings, for Replace all workouts.</p>`}
    <h3>Import</h3>
    <textarea id="imp" placeholder="Paste one table, your whole plan with its DAY 1, DAY 2 headings, or copied history"></textarea>
    <input type="file" id="f-file" accept=".json,.txt,.csv,.tsv,text/plain,application/json" />
    <div class="row">
      <button class="btn solid" data-a="impnew">Add as new workout</button>
      ${w && html`<button class="btn" data-a="imprep">${sure("imprep", "Tap again to replace", "Replace this workout")}</button>`}
      ${w && html`<button class="btn" data-a="impall">${sure("impall", "Tap again to replace all", "Replace all workouts")}</button>`}
    </div>
    <p class="note">A whole plan with DAY headings becomes one workout per day; a day whose name already exists is updated and keeps its history. A backup file replaces every workout. History copied from the History sheet is added to your sessions with Add or Replace this workout; sessions already here are skipped. Replace all workouts swaps every workout for the pasted plan and keeps your history: exercises with the same name keep their past sessions.</p>
    ${w && html`<div class="row"><button class="btn danger" data-a="delw">${sure("delw", `Tap again to delete “${w.name}”`, "Delete this workout")}</button></div>`}
    ${ui.cloud && html`
      <h3>Account</h3>
      ${ui.user
        ? html`<p class="note">Signed in as ${ui.user}.</p><div class="row"><button class="btn" data-a="signout">Sign out</button></div><${Backups} ui=${ui} />`
        : html`<div class="row"><button class="btn" data-a="signin">Sign in with Google</button></div>`}
      <p class="note">Signed in, your workouts and history are also kept in your account and loaded on any phone you sign in on. They stay on this phone too, and the app works offline.</p>`}
    <h3>App</h3>
    <div class="row"><button class="btn" data-a="update">Update app</button></div>
    <p class="note">Loads the newest version of the app. Your workouts and history stay on this phone.</p>`;
}

/** The account's dated copies: one per day, plus one saved just before each restore. */
function Backups({ ui }) {
  if (ui.backups === "loading") return html`<p class="note">Loading earlier copies…</p>`;
  if (!Array.isArray(ui.backups)) return html`<div class="row"><button class="btn" data-a="backups">Earlier copies</button></div>`;
  if (!ui.backups.length) return html`<p class="note">No earlier copies yet. One is kept for each day the app saves to your account.</p>`;
  return html`<p class="note">One copy per day, the last 30. Restoring replaces your workouts and history with that copy; what it replaces is kept as a copy too.</p>
    ${ui.backups.map((id) => {
      const [, d] = id.match(/^(\d{4}-\d{2}-\d{2})/) || [];
      const label = niceDate(d || id) + (id.includes("before-restore") ? " · before a restore at " + id.slice(-4, -2) + ":" + id.slice(-2) : "");
      return html`<p class="sess" key=${id}><span>${label}</span>
        <button class="link" data-a="restore" data-id=${id}>${ui.confirm === "restore:" + id ? "Tap again to restore" : "Restore"}</button></p>`;
    })}`;
}

function niceDate(d) {
  const t = new Date(d + "T12:00:00");
  return isNaN(t.getTime()) ? d : t.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short", year: "numeric" });
}

/** The edit sheet works on a draft (ui.sheet.draft), so removing a row keeps what was typed in the others. */
function EditSession({ ui }) {
  const f = ui.sheet.draft, field = (k, key, label, ph) =>
    html`<label>${label}<input type="text" data-sf=${key} data-k=${k} value=${f.items[k][key]} placeholder=${ph} /></label>`;
  return html`<h2>Edit session<button class="link" data-a="history">Cancel</button></h2>
    <div class="grid2">
      <label>Date<input type="date" data-sf="d" value=${f.d} /></label>
      <label>Workout<input type="text" data-sf="name" value=${f.name} /></label>
    </div>
    ${f.items.map((it, k) => html`
      <h3 key=${"h" + it.k}><span>${it.n || "Exercise"}</span><button class="link" data-a="delitem" data-k=${k}>Remove</button></h3>
      ${field(k, "n", "Exercise")}
      <div class="grid2">${field(k, "w", "Weight")}${field(k, "reps", "Reps", "12, 10, 6 @40")}</div>
      <div class="grid2">${field(k, "m", "Machine")}${field(k, "notes", "Notes", "2: felt easy | 3: grip")}</div>`)}
    <div class="row"><button class="btn solid" data-a="savesess">Save session</button></div>
    <div class="row"><button class="btn danger" data-a="delsess">${ui.confirm === "delsess" ? "Tap again to delete this session" : "Delete session"}</button></div>
    <p class="note">“6 @40” is a set done at its own weight. Changes also update each exercise’s “Last time”.</p>`;
}

function History({ state }) {
  return html`<${Title} t="History" />
    ${!state.sessions.length
      ? html`<p class="note">No sessions yet. Log your sets and tap Finish workout, and each session is listed here.</p>`
      : html`<div class="row"><button class="btn" data-a="copyhist">Copy all history</button></div>
        ${state.sessions.map((x, i) => html`
          <h3><span>${niceDate(x.d)} · ${x.name}${x.min ? " · " + duration(x.min) : ""}</span>
            <span><button class="link" data-a="editsess" data-i=${i}>Edit</button> <button class="link" data-a="copysess" data-i=${i}>Copy</button></span></h3>
          ${x.items.map((it) => html`<${Row} left=${it.n + (it.m ? " · " + it.m : "")} right=${setsText(it.r, it.ws, it.w)} note=${notesLine(it.notes)} />`)}`)}`}`;
}
