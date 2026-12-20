// Wiring: holds the state, saves it on this phone, renders, and handles every tap.
import { normState, normEx, num, fmt, today, uid, finish, summary, tally, clock, setCount, addSet, removeSet, borrowHistory, machineOf, syncAction, oldBackups } from "./model.js";
import { parseImport, mergePlan, mergeHistory, keepHistory, historyText, replacePlan, planText, sessionForm, sessionFrom, replaceSession } from "./io.js";
import { appHTML, layerHTML } from "./views.js";
import { FIREBASE, signIn, signOut, watchUser, accountId, pullRemote, pushRemote, saveBackup, listBackups, readBackup, deleteBackup } from "./cloud.js";

const KEY = "workout-log"; // data lives in this phone's localStorage; when signed in, a copy is kept in the account
const SYNC = "workout-log-sync"; // { uid, at: last change here, seen: account copy's time when they last matched }
/** @type {(id: string) => any} */ // any: form fields are read as .value/.checked without a cast at every use
const $ = (id) => document.getElementById(id);
const app = $("app"), layer = $("layer"), toastEl = $("toast");

let state = load();
let meta = {};
try { meta = JSON.parse(localStorage.getItem(SYNC) || "{}") || {}; } catch {}
let syncing = false, syncTimer;
let dirty = false, saveErr = false, saveTimer, toastTimer, sheetWasOpen = false;
const ui = { pick: null, sheet: null, confirm: null, cloud: !!FIREBASE, user: null, backups: null, rest: null }; // pick: {ex, set}; rest: {until, total, over?}; sheet: {type, id?, isNew?, draft?}; user: signed-in email; backups: dated copy ids | "loading"

const cur = () => state.workouts.find((w) => w.id === state.active) ?? null;
const findEx = (id) => cur()?.exercises.find((e) => e.id === id) ?? null;
const val = (id) => $(id)?.value ?? "";

/* ---------- storage ---------- */
function load() {
  let s = null;
  try { s = JSON.parse(localStorage.getItem(KEY) || "null"); } catch {}
  return normState(s);
}
function flush() {
  if (!dirty) return;
  try { localStorage.setItem(KEY, JSON.stringify(state)); saveErr = false; } catch { saveErr = true; }
  dirty = false;
  const el = $("status");
  if (el) el.textContent = statusText();
}
function saveMeta() { try { localStorage.setItem(SYNC, JSON.stringify(meta)); } catch {} }
function touch() {
  dirty = true; clearTimeout(saveTimer); saveTimer = setTimeout(flush, 500);
  meta.at = Date.now(); saveMeta();
  clearTimeout(syncTimer); syncTimer = setTimeout(sync, 3000); // a burst of taps goes up as one save
}

/** Bring this phone and the account's copy in line. Quiet when signed out or offline; retried on the next change or launch. */
async function sync() {
  const id = accountId();
  if (!id || syncing) return;
  syncing = true;
  try {
    flush();
    const remote = await pullRemote();
    let act = syncAction({ remote: remote?.at ?? null, at: meta.at || 0, seen: meta.seen || 0, sameAccount: meta.uid === id,
      localEmpty: !state.workouts.length && !state.sessions.length });
    if (act === "ask") act = confirm("Your account already has workouts saved.\n\nOK: use the account's copy on this phone.\nCancel: keep this phone's data and save it to the account.") ? "pull" : "push";
    if (act === "pull") {
      state = normState(JSON.parse(remote.data));
      localStorage.setItem(KEY, JSON.stringify(state));
      meta = { ...meta, uid: id, at: remote.at, seen: remote.at };
      ui.pick = null;
      render();
    } else if (act === "push") {
      const at = meta.at || Date.now(), data = JSON.stringify(state);
      await pushRemote(data, at);
      meta = { ...meta, uid: id, at, seen: at };
      saveMeta(); // the main copy is saved even if the dated copy below fails
      await saveBackup(today(), data, at); // today's dated copy, replaced by each save today
      if (meta.pruned !== today()) { for (const old of oldBackups(await listBackups())) await deleteBackup(old); meta.pruned = today(); }
    } else meta.uid = id;
    saveMeta();
  } catch (err) {
    if (!/fetch|network|load failed/i.test(String(err))) toast("Couldn’t save to your account: " + err.message);
  } finally {
    syncing = false;
    const el = $("status");
    if (el) el.textContent = statusText();
  }
}
function changed() { touch(); render(); }
const statusText = () => saveErr ? "This phone can’t store changes right now."
  : !ui.user ? "Saved on this phone only"
  : meta.uid === accountId() && (meta.seen || 0) >= (meta.at || 0) ? "Saved on this phone and your account"
  : "Saved on this phone; account copy updates when online";
document.addEventListener("visibilitychange", () => { // don't lose the last tap when the app is closed; check the account on return
  if (document.hidden) { flush(); sync(); } else { sync(); render(); } // render: catch up the rest timer and keep the screen on again
});

/* ---------- rendering ---------- */
function render() {
  const w = cur(), root = document.documentElement;
  // Hold the page at its old height while it is rebuilt. When the page gets shorter (the pad closes,
  // another workout is opened) while scrolled near its end, iOS can leave the fixed dock and its
  // Finish bar stuck mid-screen, so scroll back into range first and only then let it shrink.
  document.body.style.minHeight = root.scrollHeight + "px";
  const daysX = app.querySelector(".days")?.scrollLeft ?? 0;
  app.innerHTML = appHTML(state, w, ui, statusText());
  const days = app.querySelector(".days");
  if (days) days.scrollLeft = daysX;
  layer.innerHTML = layerHTML(state, w, ui, !!ui.sheet && !sheetWasOpen);
  sheetWasOpen = !!ui.sheet;
  document.body.classList.toggle("locked", sheetWasOpen);
  const pad = !ui.sheet && layer.querySelector(".pad");
  document.body.classList.toggle("picking", !!pad);
  if (pad) { // keep the picked set and its note field in view above the pad
    const el = app.querySelector(".note-in") || app.querySelector(".set.on");
    const below = el ? el.getBoundingClientRect().bottom + 12 - pad.closest(".dock").getBoundingClientRect().top : 0; // the dock: pad plus rest timer
    if (below > 0) scrollBy(0, below); // instant: a smooth scroll is cut short by the next tap's render
  }
  const end = Math.max(0, app.getBoundingClientRect().bottom + scrollY - root.clientHeight); // furthest scroll once shrunk
  if (scrollY > end) scrollTo(0, end);
  document.body.style.minHeight = "";
  keepAwake(tally(w).done > 0 || !!ui.rest);
}

/* ---------- keep the screen on during a session ---------- */
let lock = null; // the WakeLockSentinel, or "asking" while the request is out
function keepAwake(on) {
  if (on && !lock && !document.hidden && navigator.wakeLock) {
    lock = "asking";
    navigator.wakeLock.request("screen")
      .then((l) => { lock = l; l.addEventListener("release", () => { if (lock === l) lock = null; }); }) // the phone drops it when the app is hidden
      .catch(() => (lock = null));
  } else if (!on && lock && lock !== "asking") { lock.release().catch(() => {}); lock = null; }
}

/* ---------- rest timer ---------- */
// ponytail: runs only while the app is open (the screen is kept on for it); a web app can't ring on a locked phone.
let restTick, audio;
function startRest(secs) {
  if (!secs) return;
  try { audio ??= new AudioContext(); audio.resume(); } catch {} // created on this tap, so iOS lets the end beep play
  ui.rest = { until: Date.now() + secs * 1000, total: secs };
  clearInterval(restTick);
  restTick = setInterval(tickRest, 250);
}
function tickRest() {
  const r = ui.rest, el = $("rest");
  if (!r || r.over) { clearInterval(restTick); return; }
  const left = Math.ceil((r.until - Date.now()) / 1000);
  if (left <= 0) {
    r.over = true;
    beep();
    render();
    setTimeout(() => { if (ui.rest === r) { ui.rest = null; render(); } }, 10000);
    return;
  }
  if (!el) return;
  el.querySelector(".t b").textContent = clock(left);
  el.style.setProperty("--p", ((100 * left) / r.total).toFixed(1) + "%");
}
function beep() {
  navigator.vibrate?.(400); // Android; iPhones don't vibrate from the web
  if (!audio) return;
  const t = audio.currentTime;
  for (const k of [0, 0.3, 0.6]) {
    const o = audio.createOscillator(), g = audio.createGain();
    o.frequency.value = 880;
    g.gain.setValueAtTime(0.3, t + k);
    g.gain.exponentialRampToValueAtTime(0.001, t + k + 0.2);
    o.connect(g).connect(audio.destination);
    o.start(t + k);
    o.stop(t + k + 0.22);
  }
}
function toast(text) {
  toastEl.textContent = text;
  toastEl.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (toastEl.hidden = true), 2200);
}
function copy(text, done, fallback) {
  if (navigator.clipboard?.writeText) navigator.clipboard.writeText(text).then(() => toast(done), fallback);
  else fallback();
}

/* ---------- actions: one case per data-a value ---------- */
function act(a, d) {
  const w = cur(), s = ui.sheet;
  let e = d.id ? findEx(d.id) : null;
  if (!["delex", "delw", "imprep", "impall", "delsess", "restore"].includes(a)) ui.confirm = null;

  switch (a) {
    case "day": scrollTo(0, 0); state.active = d.id; ui.pick = null; changed(); break; // to the top first, so the page never shrinks under the scroll
    case "manage": ui.sheet = { type: "manage" }; render(); break;
    case "history": ui.sheet = { type: "history" }; render(); break;
    case "close": ui.sheet = null; render(); break;
    case "edit": if (e) { ui.sheet = { type: "edit", id: e.id }; render(); } break;
    case "addex": {
      const draft = normEx({ sets: 3, min: 10, max: 12 });
      draft.name = "";
      ui.sheet = { type: "edit", isNew: true, draft };
      render();
      break;
    }

    case "inc": case "dec": {
      const n = e && num(e.weight);
      if (n != null) { e.weight = fmt(Math.max(0, n + (a === "inc" ? e.step : -e.step))); changed(); }
      break;
    }
    case "apply": if (e) { e.weight = d.w; changed(); } break;

    case "set": {
      if (!e) break;
      const i = +d.i, same = ui.pick?.ex === e.id && ui.pick.set === i;
      ui.pick = same ? null : { ex: e.id, set: i };
      render();
      break;
    }
    case "rep": {
      e = ui.pick && findEx(ui.pick.ex);
      if (!e) break;
      const i = ui.pick.set, n = setCount(e);
      while (e.today.length < n) e.today.push(null);
      while (e.todayWs.length < n) e.todayWs.push(null);
      // first log of a set with no weight of its own: it carries on from the set before (drop sets)
      if (d.n !== "" && e.today[i] == null && e.todayWs[i] == null && i > 0) e.todayWs[i] = e.todayWs[i - 1];
      if (d.n !== "" && e.today[i] == null) startRest(e.rest); // a new set logged, not a correction
      e.today[i] = d.n === "" ? null : +d.n;
      if (d.n === "") { e.todayWs[i] = null; e.todayNotes[i] = null; } // Clear also drops that set's own weight and note
      if (e.today.every((x) => x == null)) { e.today = []; e.todayWs = []; e.todayNotes = []; e.todayW = null; }
      else if (e.todayW == null) e.todayW = e.weight;
      if (w) w.started = tally(w).done ? w.started || Date.now() : null; // the clock starts at the first set
      // move on to the next empty set, wrapping round
      let next = -1;
      if (d.n !== "") for (let k = 1; k <= n && next < 0; k++) if (e.today[(i + k) % n] == null) next = (i + k) % n;
      ui.pick = next >= 0 ? { ex: e.id, set: next } : null;
      changed();
      break;
    }
    case "addset":
      if (!e) break;
      addSet(e);
      ui.pick = { ex: e.id, set: setCount(e) - 1 }; // open the new set's rep picker
      changed();
      break;
    case "delset":
      if (!e || ui.pick?.ex !== e.id) break;
      removeSet(e, ui.pick.set);
      if (w && !tally(w).done) w.started = null;
      ui.pick = null;
      changed();
      break;
    case "finish": {
      if (!w) break;
      const sum = summary(w);
      finish(state, w);
      ui.pick = null; ui.rest = null;
      ui.sheet = { type: "done", sum };
      changed();
      break;
    }
    case "unpick": ui.pick = null; render(); break;
    case "restadd": if (ui.rest && !ui.rest.over) { ui.rest.until += +d.s * 1000; ui.rest.total = Math.max(ui.rest.total + +d.s, 1); tickRest(); } break;
    case "restskip": ui.rest = null; render(); break;

    case "saveex": {
      const t = s && w && (s.isNew ? s.draft : findEx(s.id));
      if (!t) break;
      const f = normEx({
        ...t, name: val("f-name").trim() || "Exercise", tag: val("f-tag"), weight: val("f-weight").trim(),
        step: val("f-step"), rest: val("f-rest"), sets: val("f-sets"), min: val("f-min"), max: val("f-max"), machines: val("f-machines"),
      });
      if (s.isNew) { f.temp = s.swap || !!$("f-temp")?.checked; if (f.temp) borrowHistory(state, f); }
      f.todayN = null; // a new plan count replaces today's
      f.today = f.today.slice(0, f.sets);
      f.todayWs = f.todayWs.slice(0, f.sets);
      const was = s.swap && findEx(s.swap);
      if (was) { was.skip = true; w.exercises.splice(w.exercises.indexOf(was) + 1, 0, f); } // the swap sits where the original was
      else if (s.isNew) w.exercises.push(f); else w.exercises[w.exercises.indexOf(t)] = f;
      ui.sheet = null;
      changed();
      break;
    }
    case "swap": {
      e = s && findEx(s.id);
      if (!e) break;
      const draft = normEx({ sets: e.sets, min: e.min, max: e.max, step: e.step });
      draft.name = "";
      ui.sheet = { type: "edit", isNew: true, draft, swap: e.id };
      render();
      break;
    }
    case "skip":
      e = s && findEx(s.id);
      if (e) { e.skip = true; ui.sheet = null; if (ui.pick?.ex === e.id) ui.pick = null; changed(); } // its logged sets are kept for Undo
      break;
    case "machine": if (e) { e.todayM = machineOf(e) === d.m ? "" : d.m; changed(); } break; // tap the picked one again for none
    case "unskip": if (e) { e.skip = false; changed(); } break;
    case "up": case "down": {
      e = s && findEx(s.id);
      if (!e) break;
      const i = w.exercises.indexOf(e), to = i + (a === "up" ? -1 : 1);
      if (to >= 0 && to < w.exercises.length) { w.exercises.splice(i, 1); w.exercises.splice(to, 0, e); changed(); }
      break;
    }
    case "delex":
      if (ui.confirm !== "delex") { ui.confirm = "delex"; render(); break; }
      ui.confirm = null;
      e = s && findEx(s.id);
      if (e) { w.exercises.splice(w.exercises.indexOf(e), 1); ui.sheet = null; changed(); }
      break;
    case "delw":
      if (ui.confirm !== "delw") { ui.confirm = "delw"; render(); break; }
      ui.confirm = null;
      if (w) { state.workouts.splice(state.workouts.indexOf(w), 1); state.active = state.workouts[0]?.id ?? null; ui.sheet = null; changed(); }
      break;

    case "copyhist":
      copy(historyText(state), "History copied", () => toast("Copying isn’t allowed here. Use Save backup file under Manage."));
      break;
    case "editsess": {
      const x = state.sessions[+d.i];
      if (x) { ui.sheet = { type: "sess", i: +d.i, draft: sessionForm(x) }; render(); }
      break;
    }
    case "delitem": if (s?.draft) { s.draft.items.splice(+d.k, 1); render(); } break;
    case "savesess": {
      if (!s?.draft) break;
      const next = sessionFrom(s.draft);
      if (next.error) { toast(next.error); break; }
      replaceSession(state, s.i, next);
      ui.sheet = { type: "history" };
      changed();
      toast("Session saved");
      break;
    }
    case "delsess":
      if (!s?.draft) break;
      if (ui.confirm !== "delsess") { ui.confirm = "delsess"; render(); break; }
      ui.confirm = null;
      replaceSession(state, s.i, null);
      ui.sheet = { type: "history" };
      changed();
      toast("Session deleted");
      break;
    case "copysess": {
      const x = state.sessions[+d.i];
      if (x) copy(historyText(state, [x]), "Session copied", () => toast("Copying isn’t allowed here. Use Save backup file under Manage."));
      break;
    }
    case "copy":
      copy(val("exp"), "Table copied", () => { $("exp")?.select(); toast("Select the text and copy it"); });
      break;
    case "file": {
      const name = "workouts-backup-" + today() + ".json";
      const f = new File([JSON.stringify(state, null, 1)], name, { type: "application/json" });
      if (navigator.canShare?.({ files: [f] })) { navigator.share({ files: [f] }).catch(() => {}); break; } // iOS: share sheet -> Save to Files
      const link = document.createElement("a");
      link.href = URL.createObjectURL(f);
      link.download = name;
      link.click();
      break;
    }

    case "update": // throw away the cached app files and reload; the data in localStorage is not touched
      (async () => {
        flush();
        try { await fetch("index.html?fresh=" + Date.now(), { cache: "no-store" }); } // would the reload work?
        catch { toast("You’re offline. Try again with a connection."); return; }
        try {
          for (const k of await caches.keys()) await caches.delete(k);
          await (await navigator.serviceWorker?.getRegistration())?.update();
        } catch {}
        location.reload();
      })();
      break;

    case "signin":
      signIn().then((u) => toast("Signed in as " + (u.email || "your Google account")))
        .catch((err) => toast("Sign-in didn’t finish: " + (err.code || err.message))); // the code helps tell an iPhone pop-up problem apart
      break;
    case "backups":
      ui.backups = "loading"; render();
      listBackups().then((ids) => { ui.backups = ids; render(); })
        .catch((err) => { ui.backups = null; render(); toast("Couldn’t load the copies: " + err.message); });
      break;
    case "restore": {
      if (ui.confirm !== "restore:" + d.id) { ui.confirm = "restore:" + d.id; render(); break; }
      ui.confirm = null;
      const now = new Date(), stamp = today() + "-before-restore-" + String(now.getHours()).padStart(2, "0") + String(now.getMinutes()).padStart(2, "0");
      flush();
      saveBackup(stamp, JSON.stringify(state), Date.now()) // keep what is being replaced, so a restore can be undone too
        .then(() => readBackup(d.id))
        .then((data) => {
          if (!data) throw new Error("that copy is empty");
          state = normState(JSON.parse(data));
          ui.sheet = null; ui.pick = null; ui.backups = null;
          changed(); // saved here and, a few seconds later, to the account
          toast("Restored the copy from " + d.id);
        })
        .catch((err) => toast("Restore didn’t finish: " + err.message));
      break;
    }
    case "signout": signOut().then(() => toast("Signed out")).catch(() => {}); break;
    case "copyall":
      copy(planText(state), "All workouts copied", () => toast("Copying isn’t allowed here. Use Save backup file."));
      break;
    case "impall": {
      const raw = val("imp"), imp = parseImport(raw);
      const plan = imp?.plan || (imp?.exercises && [{ name: "Workout 1", exercises: imp.exercises }])
        || imp?.backup?.workouts.map((x) => ({ name: x.name, exercises: x.exercises }));
      if (!plan) { toast(imp?.history ? "That’s history. Use Add as new workout to add it." : "Nothing to import. Paste your plan with its DAY headings."); break; }
      if (ui.confirm !== "impall") { ui.confirm = "impall"; render(); $("imp").value = raw; break; }
      ui.confirm = null;
      replacePlan(state, plan);
      ui.sheet = null;
      ui.pick = null;
      changed();
      toast("Replaced with " + plan.length + " workout" + (plan.length === 1 ? "" : "s") + "; history kept");
      break;
    }
    case "impnew": case "imprep": {
      const raw = val("imp"), imp = parseImport(raw);
      if (!imp) { toast("Nothing to import. Paste a table with one exercise per line."); break; }
      if (a === "imprep" && !imp.plan && !imp.history && ui.confirm !== "imprep") { ui.confirm = "imprep"; render(); $("imp").value = raw; break; }
      ui.confirm = null;
      let done = "Imported";
      if (imp.history) {
        const n = mergeHistory(state, imp.history);
        done = n ? "Imported " + n + " session" + (n === 1 ? "" : "s") : "Those sessions are already here";
      } else if (imp.plan) mergePlan(state, imp.plan);
      else if (imp.backup) {
        if (a === "imprep") state = imp.backup;
        else for (const x of imp.backup.workouts) { x.id = uid(); state.workouts.push(x); state.active = x.id; }
      } else if (a === "impnew") {
        const nw = { id: uid(), name: "Workout " + (state.workouts.length + 1), exercises: imp.exercises };
        state.workouts.push(nw);
        state.active = nw.id;
      } else if (w) {
        keepHistory(imp.exercises, w.exercises);
        w.exercises = imp.exercises;
      }
      ui.sheet = null;
      ui.pick = null;
      changed();
      toast(done);
      break;
    }
  }
}

document.addEventListener("click", (/** @type {any} */ ev) => {
  const el = ev.target.closest("[data-a]");
  if (!el) return;
  if (el.dataset.a === "veil") { if (ev.target === el) { ui.sheet = null; ui.confirm = null; render(); } return; }
  act(el.dataset.a, el.dataset);
});
document.addEventListener("input", (/** @type {any} */ ev) => { // notes save while typing, so leaving the app mid-word keeps them
  const t = ev.target, f = ui.sheet?.draft;
  if (t.dataset.sf && f) { // session edit sheet: kept in the draft so removing a row doesn't lose typing
    if (t.dataset.k == null) f[t.dataset.sf] = t.value; else f.items[+t.dataset.k][t.dataset.sf] = t.value;
    return;
  }
  const e = t.dataset.note != null && findEx(t.dataset.note);
  if (!e) return;
  while (e.todayNotes.length <= +t.dataset.i) e.todayNotes.push(null);
  e.todayNotes[+t.dataset.i] = t.value.trim() || null;
  touch();
});
document.addEventListener("change", (/** @type {any} */ ev) => {
  const t = ev.target;
  if (t.dataset.w != null) { // weight typed straight into an exercise card
    const e = findEx(t.dataset.w), v = parseFloat(t.value);
    if (e && v >= 0) { e.weight = fmt(v); touch(); }
    // Re-render (resets a bad value, refreshes the hint) only after the tap that ended editing has landed:
    // rendering right now would replace the button under the finger and swallow that tap.
    setTimeout(() => { if (document.activeElement?.tagName !== "INPUT") render(); }, 300);
  }
  if (t.dataset.sw != null) { // a different weight for one set (drop set), typed under the rep picker
    const e = findEx(t.dataset.sw), i = +t.dataset.i, v = t.value.trim();
    if (e) {
      while (e.todayWs.length < setCount(e)) e.todayWs.push(null);
      e.todayWs[i] = v === "" || v === e.weight ? null : num(v) != null ? fmt(num(v)) : v;
      touch();
    }
    setTimeout(() => { if (document.activeElement?.tagName !== "INPUT") render(); }, 300); // same reason as above
  }
  if (t.id === "f-wname") { const w = cur(); if (w) { w.name = t.value.trim() || "Workout"; touch(); } }
  if (t.id === "f-file" && t.files?.[0]) t.files[0].text().then((text) => { const el = $("imp"); if (el) el.value = text; });
});

document.addEventListener("focusin", (/** @type {any} */ ev) => { if ((ev.target.dataset?.w ?? ev.target.dataset?.sw) != null) ev.target.select(); }); // typing replaces the old weight

/* ---------- swipe a sheet down to close it ---------- */
// Starts only when the sheet is scrolled to its top, so scrolling the content still works.
let drag = null; // { sheet, y0, dy }
document.addEventListener("touchstart", (/** @type {any} */ ev) => {
  const sheet = ev.target.closest?.(".sheet");
  if (!sheet || sheet.scrollTop > 0 || ev.target.closest("textarea") || ev.touches.length > 1) return;
  drag = { sheet, y0: ev.touches[0].clientY, dy: 0 };
}, { passive: true });
document.addEventListener("touchmove", (/** @type {any} */ ev) => {
  if (!drag) return;
  drag.dy = ev.touches[0].clientY - drag.y0;
  if (drag.dy < 0) { drag.sheet.style.transform = ""; drag = null; return; } // finger went up: that's a scroll
  if (ev.cancelable) ev.preventDefault();
  drag.sheet.style.transition = "none";
  drag.sheet.style.transform = `translateY(${drag.dy}px)`;
}, { passive: false });
function endDrag() {
  if (!drag) return;
  const { sheet, dy } = drag;
  drag = null;
  const close = dy > 90;
  sheet.style.transition = "transform .2s ease-out";
  sheet.style.transform = close ? "translateY(100%)" : "";
  if (close) setTimeout(() => { ui.sheet = null; ui.confirm = null; render(); }, 180);
}
document.addEventListener("touchend", endDrag);
document.addEventListener("touchcancel", endDrag);

render();
watchUser((u) => { ui.user = u ? u.email || "your Google account" : null; render(); if (u) sync(); });
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {}); // the app still works without offline support
