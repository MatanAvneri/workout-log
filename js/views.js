// Every screen, as pure functions of (state, ui). Clicks are wired by data-a in app.js.
// The workout screen is Preact components (htm: HTML-like templates, escaped for us, no build step);
// the floating layer below is still HTML strings.
import { h } from "../vendor/preact.mjs";
import htm from "../vendor/htm.mjs";
import { num, fmt, range, hint, setsText, setCount, machineOf, lastTime, topWeight, tally, clock, duration } from "./model.js";
import { tableText } from "./io.js";
const html = htm.bind(h);
const notesLine = (notes) => (notes || []).map((n, i) => (n ? "Set " + (i + 1) + ": " + n : "")).filter(Boolean).join(" · ");

const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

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

/** Everything that floats above the list: the Finish bar and the open sheet. `fresh` animates the sheet in. */
export function layerHTML(state, w, ui, fresh) {
  let h = "";
  if (!ui.sheet) {
    const { done, total } = tally(w), pad = ui.pick && padHTML(w, ui.pick);
    const dock = (ui.rest ? restHTML(ui.rest) : "") + (pad || (done ? `<div class="bar glass"><button class="primary" data-a="finish">Finish workout · ${done} of ${total} sets</button></div>` : ""));
    if (dock) h += `<div class="dock">${dock}</div>`;
  }
  if (ui.sheet) {
    const t = ui.sheet.type;
    const body = t === "history" ? historyHTML(state) : t === "sess" ? sessHTML(ui) : t === "edit" ? editHTML(w, ui) : t === "done" ? doneHTML(ui.sheet.sum) : manageHTML(w, ui);
    if (body) h += `<div class="veil${fresh ? " fresh" : ""}" data-a="veil"><div class="sheet glass" role="dialog" aria-modal="true">${body}</div></div>`;
  }
  return h;
}

/** The rep pad: 1-40 within thumb reach, the target range tinted and last time's reps ringed. */
function padHTML(w, pick) {
  const e = w?.exercises.find((x) => x.id === pick.ex);
  if (!e) return "";
  const i = pick.set, now = e.today[i], last = lastTime(e)?.r[i];
  let keys = "";
  for (let k = 1; k <= 40; k++)
    keys += `<button class="num${k >= e.min && k <= e.max ? " goal" : ""}${k === last ? " last" : ""}${k === now ? " cur" : ""}" data-a="rep" data-n="${k}"${k === last ? ' aria-label="' + k + ', last time"' : ""}>${k}</button>`;
  return `<div class="pad glass" role="group" aria-label="Reps for set ${i + 1}">
    <p class="pad-h"><span><b>${esc(e.name)}</b> · Set ${i + 1}${last != null ? " · last time " + last : ""}</span>
      ${now != null ? `<button class="link" data-a="rep" data-n="">Clear</button>` : ""}<button class="link" data-a="unpick">Done</button></p>
    <div class="keys">${keys}</div></div>`;
}

/** Rest countdown; app.js updates its text and bar every quarter second. */
function restHTML(r) {
  if (r.over) return `<div class="rest over glass" id="rest" role="status"><span class="t">Rest over</span><button data-a="restskip">OK</button></div>`;
  const left = Math.max(0, Math.ceil((r.until - Date.now()) / 1000));
  return `<div class="rest glass" id="rest" role="timer" style="--p:${(100 * left / r.total).toFixed(1)}%">
    <span class="t">Rest <b class="num">${clock(left)}</b></span>
    <button data-a="restadd" data-s="-15" aria-label="15 seconds less">−15</button>
    <button data-a="restadd" data-s="30" aria-label="30 seconds more">+30</button>
    <button data-a="restskip">Skip</button></div>`;
}

function doneHTML(sum) {
  let h = sheetTitle("Workout saved") + `<p class="note">${sum.exercises} exercise${sum.exercises === 1 ? "" : "s"}, ${sum.sets} set${sum.sets === 1 ? "" : "s"}${sum.min ? ", " + duration(sum.min) : ""}.</p>`;
  if (sum.items.length) h += `<h3>Better than last time</h3>` + sum.items.map((x) => sessRow(x.n, x.text, "")).join("");
  else h += `<p class="note">Same as last time across the board. Steady counts too.</p>`;
  return h;
}

/** Top weight per session, oldest to newest. The History list below it is the table view. */
function chartHTML(log) {
  const pts = log.map((l) => ({ d: l.d, v: topWeight(l) })).filter((p) => p.v > -Infinity).reverse();
  if (pts.length < 2) return "";
  const vs = pts.map((p) => p.v), lo = Math.min(...vs), hi = Math.max(...vs);
  const W = 320, H = 96, x = (i) => 12 + (i * (W - 24)) / (pts.length - 1);
  const y = (v) => (hi === lo ? H / 2 : H - 14 - ((v - lo) / (hi - lo)) * (H - 28));
  const xy = pts.map((p, i) => x(i).toFixed(1) + "," + y(p.v).toFixed(1));
  const dots = pts.map((p, i) => `<circle cx="${x(i).toFixed(1)}" cy="${y(p.v).toFixed(1)}" r="4"><title>${esc(niceDate(p.d))}: ${fmt(p.v)}</title></circle>`).join("");
  const a = pts[0], b = pts[pts.length - 1];
  return `<h3>Top weight</h3><div class="chart">
    <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Top weight over the last ${pts.length} sessions, from ${fmt(a.v)} to ${fmt(b.v)}">
      <polyline points="${xy.join(" ")}"/>${dots}</svg>
    <p class="axis"><span>${esc(shortDate(a.d))} · <b>${fmt(a.v)}</b></span><span>${esc(shortDate(b.d))} · <b>${fmt(b.v)}</b></span></p></div>`;
}
const shortDate = (d) => { const t = new Date(d + "T12:00:00"); return isNaN(t.getTime()) ? d : t.toLocaleDateString(undefined, { day: "numeric", month: "short" }); };

const sheetTitle = (t) => `<h2>${t}<button class="link" data-a="close">Done</button></h2>`;

function editHTML(w, ui) {
  const s = ui.sheet, e = s.isNew ? s.draft : w?.exercises.find((x) => x.id === s.id);
  if (!e) return "";
  const title = s.swap ? "Swap for today" : s.isNew ? "Add an exercise" : "Edit exercise";
  let h = sheetTitle(title) + `
    <label>Name<input type="text" id="f-name" value="${esc(e.name)}"></label>
    <div class="grid2">
      <label>Weight<input type="text" id="f-weight" value="${esc(e.weight)}" placeholder="50, or “light”"></label>
      <label>Step for − and +<input type="number" id="f-step" inputmode="decimal" step="any" value="${e.step}"></label>
    </div>
    <div class="grid3">
      <label>Sets<input type="number" id="f-sets" inputmode="numeric" value="${e.sets}"></label>
      <label>Reps from<input type="number" id="f-min" inputmode="numeric" value="${e.min}"></label>
      <label>Reps to<input type="number" id="f-max" inputmode="numeric" value="${e.max}"></label>
    </div>
    <label>Rest between sets, in seconds (0 for no timer)<input type="number" id="f-rest" inputmode="numeric" value="${e.rest}"></label>
    <label>Kind<select id="f-tag">
      <option value="">Main lift</option>
      <option value="warmup"${e.tag === "warmup" ? " selected" : ""}>Warm-up</option>
      <option value="optional"${e.tag === "optional" ? " selected" : ""}>Optional</option>
    </select></label>
    <label>Machines (optional)<input type="text" id="f-machines" value="${esc(e.machines.join(", "))}" placeholder="Cable, Smith machine"></label>
    ${s.isNew ? `<label class="check"><input type="checkbox" id="f-temp"${s.swap ? " checked disabled" : ""}> Only for today’s session</label>` : ""}
    <div class="row"><button class="btn solid" data-a="saveex">Save exercise</button></div>`;
  if (!s.isNew) {
    h += `<div class="row">
      <button class="btn" data-a="up">Move up</button>
      <button class="btn" data-a="down">Move down</button>
      <button class="btn danger" data-a="delex">${ui.confirm === "delex" ? "Tap again to delete" : "Delete"}</button>
    </div>`;
    if (!e.temp) h += `<div class="row">
      <button class="btn" data-a="swap">Swap for today</button>
      <button class="btn" data-a="skip">Skip today</button>
    </div><p class="note">Both last for this session only; finishing the workout brings the exercise back.</p>`;
    h += chartHTML(e.log);
    if (e.log.length) h += `<h3>History</h3>` + e.log.slice(0, 8).map((l) => sessRow(l.d + (l.m ? " · " + l.m : ""), setsText(l.r || [], l.ws, l.w), notesLine(l.notes))).join("");
  }
  return h;
}

function manageHTML(w, ui) {
  let h = sheetTitle("Workouts and backup");
  if (w) h += `
    <label>Name of this workout<input type="text" id="f-wname" value="${esc(w.name)}"></label>
    <h3>Export</h3>
    <textarea id="exp" readonly>${esc(tableText(w))}</textarea>
    <div class="row"><button class="btn" data-a="copy">Copy table</button><button class="btn" data-a="file">Save backup file</button></div>
    <p class="note">The table pastes straight into Notes. The backup file holds every workout with its history.</p>
    <div class="row"><button class="btn" data-a="copyall">Copy all workouts</button></div>
    <p class="note">Every workout as one plan with DAY headings, for Replace all workouts.</p>`;
  h += `
    <h3>Import</h3>
    <textarea id="imp" placeholder="Paste one table, your whole plan with its DAY 1, DAY 2 headings, or copied history"></textarea>
    <input type="file" id="f-file" accept=".json,.txt,.csv,.tsv,text/plain,application/json">
    <div class="row">
      <button class="btn solid" data-a="impnew">Add as new workout</button>
      ${w ? `<button class="btn" data-a="imprep">${ui.confirm === "imprep" ? "Tap again to replace" : "Replace this workout"}</button>` : ""}
      ${w ? `<button class="btn" data-a="impall">${ui.confirm === "impall" ? "Tap again to replace all" : "Replace all workouts"}</button>` : ""}
    </div>
    <p class="note">A whole plan with DAY headings becomes one workout per day; a day whose name already exists is updated and keeps its history. A backup file replaces every workout. History copied from the History sheet is added to your sessions with Add or Replace this workout; sessions already here are skipped. Replace all workouts swaps every workout for the pasted plan and keeps your history: exercises with the same name keep their past sessions.</p>`;
  if (w) h += `<div class="row"><button class="btn danger" data-a="delw">${ui.confirm === "delw" ? `Tap again to delete “${esc(w.name)}”` : "Delete this workout"}</button></div>`;
  if (ui.cloud) h += `
    <h3>Account</h3>
    ${ui.user
      ? `<p class="note">Signed in as ${esc(ui.user)}.</p><div class="row"><button class="btn" data-a="signout">Sign out</button></div>${backupsHTML(ui)}`
      : `<div class="row"><button class="btn" data-a="signin">Sign in with Google</button></div>`}
    <p class="note">Signed in, your workouts and history are also kept in your account and loaded on any phone you sign in on. They stay on this phone too, and the app works offline.</p>`;
  h += `
    <h3>App</h3>
    <div class="row"><button class="btn" data-a="update">Update app</button></div>
    <p class="note">Loads the newest version of the app. Your workouts and history stay on this phone.</p>`;
  return h;
}

/** The account's dated copies: one per day, plus one saved just before each restore. */
function backupsHTML(ui) {
  if (ui.backups === "loading") return `<p class="note">Loading earlier copies…</p>`;
  if (!Array.isArray(ui.backups)) return `<div class="row"><button class="btn" data-a="backups">Earlier copies</button></div>`;
  if (!ui.backups.length) return `<p class="note">No earlier copies yet. One is kept for each day the app saves to your account.</p>`;
  return `<p class="note">One copy per day, the last 30. Restoring replaces your workouts and history with that copy; what it replaces is kept as a copy too.</p>`
    + ui.backups.map((id) => {
      const [, d] = id.match(/^(\d{4}-\d{2}-\d{2})/) || [];
      const label = niceDate(d || id) + (id.includes("before-restore") ? " · before a restore at " + id.slice(-4, -2) + ":" + id.slice(-2) : "");
      const sure = ui.confirm === "restore:" + id;
      return `<p class="sess"><span>${esc(label)}</span><button class="link" data-a="restore" data-id="${esc(id)}">${sure ? "Tap again to restore" : "Restore"}</button></p>`;
    }).join("");
}

function niceDate(d) {
  const t = new Date(d + "T12:00:00");
  return isNaN(t.getTime()) ? d : t.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short", year: "numeric" });
}

const sessRow = (left, right, note) =>
  `<p class="sess"><span>${esc(left)}</span><span class="r">${esc(right)}</span>${note ? `<i>${esc(note)}</i>` : ""}</p>`;

function sessHTML(ui) {
  const f = ui.sheet.draft, field = (k, key, label, extra = "") =>
    `<label>${label}<input type="text" data-sf="${key}" data-k="${k}" value="${esc(f.items[k][key])}"${extra}></label>`;
  let h = `<h2>Edit session<button class="link" data-a="history">Cancel</button></h2>
    <div class="grid2">
      <label>Date<input type="date" data-sf="d" value="${esc(f.d)}"></label>
      <label>Workout<input type="text" data-sf="name" value="${esc(f.name)}"></label>
    </div>`;
  f.items.forEach((it, k) => {
    h += `<h3><span>${esc(it.n || "Exercise")}</span><button class="link" data-a="delitem" data-k="${k}">Remove</button></h3>
      ${field(k, "n", "Exercise")}
      <div class="grid2">${field(k, "w", "Weight")}${field(k, "reps", "Reps", ' placeholder="12, 10, 6 @40"')}</div>
      <div class="grid2">${field(k, "m", "Machine")}${field(k, "notes", "Notes", ' placeholder="2: felt easy | 3: grip"')}</div>`;
  });
  h += `<div class="row"><button class="btn solid" data-a="savesess">Save session</button></div>
    <div class="row"><button class="btn danger" data-a="delsess">${ui.confirm === "delsess" ? "Tap again to delete this session" : "Delete session"}</button></div>
    <p class="note">“6 @40” is a set done at its own weight. Changes also update each exercise’s “Last time”.</p>`;
  return h;
}

function historyHTML(state) {
  let h = sheetTitle("History");
  if (!state.sessions.length) return h + `<p class="note">No sessions yet. Log your sets and tap Finish workout, and each session is listed here.</p>`;
  h += `<div class="row"><button class="btn" data-a="copyhist">Copy all history</button></div>`;
  state.sessions.forEach((x, i) => {
    h += `<h3><span>${esc(niceDate(x.d))} · ${esc(x.name)}${x.min ? " · " + duration(x.min) : ""}</span><span><button class="link" data-a="editsess" data-i="${i}">Edit</button> <button class="link" data-a="copysess" data-i="${i}">Copy</button></span></h3>`;
    h += x.items.map((it) => sessRow(it.n + (it.m ? " · " + it.m : ""), setsText(it.r, it.ws, it.w), notesLine(it.notes))).join("");
  });
  return h;
}
