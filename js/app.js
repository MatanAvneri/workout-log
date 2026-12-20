// Wiring: draws the screen and turns every tap into a change to the state. Saving is in sync.ts, the rest timer in timer.ts.
import { normState, normEx, num, fmt, today, finish, summary, tally, setCount, addSet, removeSet, machineOf, pad, logRep, saveExercise } from "./model";
import { parseImport, runImport, historyText, planText, sessionForm, sessionFrom, replaceSession } from "./io";
import { Workout, Layer } from "./views";
import { h, render as draw } from "../vendor/preact.mjs";
import { FIREBASE, signIn, signOut, watchUser, saveBackup, listBackups, readBackup } from "./cloud";
import { state, setState, onSync, flush, touch, sync, statusText } from "./sync";
import { rest, onRest, startRest, addRest, stopRest, keepAwake } from "./timer";

/** @type {(id: string) => any} */ // any: form fields are read as .value/.checked without a cast at every use
const byId = (id) => document.getElementById(id);
const app = byId("app"), layer = byId("layer"), toastElement = byId("toast");
let toastTimer;
// pick: { exercise: id, set: index }; sheet: { type, id?, isNew?, draft? }; user: signed-in email; backups: dated copy ids | "loading"
const ui = { pick: null, sheet: null, confirm: null, cloud: !!FIREBASE, user: null, backups: null };

const openWorkout = () => state.workouts.find((workout) => workout.id === state.active) ?? null;
const findExercise = (id) => openWorkout()?.exercises.find((exercise) => exercise.id === id) ?? null;
const valueOf = (id) => byId(id)?.value ?? "";
function changed() { touch(); render(); }

onSync((pulled) => { if (pulled) { ui.pick = null; render(); } else drawApp(); }, toast); // drawApp: the status line
onRest((ended) => (ended ? render() : drawLayer()));
document.addEventListener("visibilitychange", () => { // don't lose the last tap when the app is closed; check the account on return
  if (document.hidden) { flush(); sync(); } else { sync(); render(); } // render: catch up the rest timer and keep the screen on again
});

/* ---------- rendering ---------- */
/** The workout screen, and the dock and sheet above it. Preact updates only what changed, so fields keep focus. */
const drawApp = () => draw(h(Workout, { state, workout: openWorkout(), ui, status: statusText(!!ui.user) }), app);
const drawLayer = () => draw(h(Layer, { state, workout: openWorkout(), ui, rest }), layer);
function render() {
  const workout = openWorkout(), root = document.documentElement;
  // Hold the page at its old height while it is rebuilt. When the page gets shorter (the pad closes,
  // another workout is opened) while scrolled near its end, iOS can leave the fixed dock and its
  // Finish bar stuck mid-screen, so scroll back into range first and only then let it shrink.
  document.body.style.minHeight = root.scrollHeight + "px";
  drawApp();
  drawLayer();
  document.body.classList.toggle("locked", !!ui.sheet);
  const repPad = !ui.sheet && layer.querySelector(".pad");
  document.body.classList.toggle("picking", !!repPad);
  if (repPad) { // keep the picked set and its note field in view above the pad
    const picked = app.querySelector(".note-in") || app.querySelector(".set.on");
    const hiddenBy = picked ? picked.getBoundingClientRect().bottom + 12 - repPad.closest(".dock").getBoundingClientRect().top : 0; // the dock: pad plus rest timer
    if (hiddenBy > 0) scrollBy(0, hiddenBy); // instant: a smooth scroll is cut short by the next tap's render
  }
  const furthest = Math.max(0, app.getBoundingClientRect().bottom + scrollY - root.clientHeight); // furthest scroll once shrunk
  if (scrollY > furthest) scrollTo(0, furthest);
  document.body.style.minHeight = "";
  keepAwake(tally(workout).done > 0 || !!rest);
}

function toast(text) {
  toastElement.textContent = text;
  toastElement.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (toastElement.hidden = true), 2200);
}
/** Copy to the clipboard; the fallback runs where the browser won't allow it. */
function copy(text, done, fallback = () => toast("Copying isn’t allowed here. Use Save backup file under Manage.")) {
  if (navigator.clipboard?.writeText) navigator.clipboard.writeText(text).then(() => toast(done), fallback);
  else fallback();
}

/* ---------- actions: one case per data-a value; data holds the button's other data-* values ---------- */
function act(action, data) {
  const workout = openWorkout(), sheet = ui.sheet, armed = ui.confirm;
  let exercise = data.id ? findExercise(data.id) : null;
  ui.confirm = null; // any other tap disarms a "Tap again"
  /** For a button that says "Tap again to …": true on its second tap in a row; the first tap only arms it. */
  const sure = (key) => { if (armed === key) return true; ui.confirm = key; render(); return false; };

  switch (action) {
    case "day": scrollTo(0, 0); state.active = data.id; ui.pick = null; changed(); break; // to the top first, so the page never shrinks under the scroll
    case "manage": ui.sheet = { type: "manage" }; render(); break;
    case "history": ui.sheet = { type: "history" }; render(); break;
    case "close": ui.sheet = null; render(); break;
    case "edit": if (exercise) { ui.sheet = { type: "edit", id: exercise.id }; render(); } break;
    case "addex": {
      const draft = normEx({ sets: 3, min: 10, max: 12 });
      draft.name = "";
      ui.sheet = { type: "edit", isNew: true, draft };
      render();
      break;
    }

    case "inc": case "dec": {
      const weight = exercise && num(exercise.weight);
      if (weight != null) { exercise.weight = fmt(Math.max(0, weight + (action === "inc" ? exercise.step : -exercise.step))); changed(); }
      break;
    }
    case "apply": if (exercise) { exercise.weight = data.weight; changed(); } break;

    case "set": {
      if (!exercise) break;
      const setIndex = +data.set, same = ui.pick?.exercise === exercise.id && ui.pick.set === setIndex;
      ui.pick = same ? null : { exercise: exercise.id, set: setIndex };
      render();
      break;
    }
    case "rep": {
      exercise = ui.pick && findExercise(ui.pick.exercise);
      if (!exercise || !workout) break;
      const { fresh, next } = logRep(workout, exercise, ui.pick.set, data.reps === "" ? null : +data.reps);
      if (fresh) startRest(exercise.rest);
      ui.pick = next >= 0 ? { exercise: exercise.id, set: next } : null;
      changed();
      break;
    }
    case "addset":
      if (!exercise) break;
      addSet(exercise);
      ui.pick = { exercise: exercise.id, set: setCount(exercise) - 1 }; // open the new set's rep picker
      changed();
      break;
    case "delset":
      if (!exercise || ui.pick?.exercise !== exercise.id) break;
      removeSet(exercise, ui.pick.set);
      if (workout && !tally(workout).done) workout.started = null;
      ui.pick = null;
      changed();
      break;
    case "finish": {
      if (!workout) break;
      const finished = summary(workout);
      finish(state, workout);
      ui.pick = null; stopRest();
      ui.sheet = { type: "done", summary: finished };
      changed();
      break;
    }
    case "unpick": ui.pick = null; render(); break;
    case "restadd": addRest(+data.seconds); break;
    case "restskip": stopRest(); render(); break;

    case "saveex": {
      const original = sheet && workout && (sheet.isNew ? sheet.draft : findExercise(sheet.id));
      if (!original) break;
      const fields = Object.fromEntries([...layer.querySelectorAll(".sheet [name]")]
        .map((field) => [field.name, field.type === "checkbox" ? field.checked : field.value]));
      saveExercise(state, workout, original, fields, sheet);
      ui.sheet = null;
      changed();
      break;
    }
    case "swap": {
      exercise = sheet && findExercise(sheet.id);
      if (!exercise) break;
      const draft = normEx({ sets: exercise.sets, min: exercise.min, max: exercise.max, step: exercise.step });
      draft.name = "";
      ui.sheet = { type: "edit", isNew: true, draft, swap: exercise.id };
      render();
      break;
    }
    case "skip":
      exercise = sheet && findExercise(sheet.id);
      if (exercise) { // its logged sets are kept for Undo
        exercise.skip = true;
        ui.sheet = null;
        if (ui.pick?.exercise === exercise.id) ui.pick = null;
        changed();
      }
      break;
    case "machine": if (exercise) { exercise.todayM = machineOf(exercise) === data.machine ? "" : data.machine; changed(); } break; // tap the picked one again for none
    case "unskip": if (exercise) { exercise.skip = false; changed(); } break;
    case "up": case "down": {
      exercise = sheet && findExercise(sheet.id);
      if (!exercise) break;
      const from = workout.exercises.indexOf(exercise), to = from + (action === "up" ? -1 : 1);
      if (to >= 0 && to < workout.exercises.length) { workout.exercises.splice(from, 1); workout.exercises.splice(to, 0, exercise); changed(); }
      break;
    }
    case "delex":
      if (!sure("delex")) break;
      exercise = sheet && findExercise(sheet.id);
      if (exercise) { workout.exercises.splice(workout.exercises.indexOf(exercise), 1); ui.sheet = null; changed(); }
      break;
    case "delw":
      if (!sure("delw")) break;
      if (workout) {
        state.workouts.splice(state.workouts.indexOf(workout), 1);
        state.active = state.workouts[0]?.id ?? null;
        ui.sheet = null;
        changed();
      }
      break;

    case "copyhist":
      copy(historyText(state), "History copied");
      break;
    case "editsess": {
      const session = state.sessions[+data.session];
      if (session) { ui.sheet = { type: "sess", session: +data.session, draft: sessionForm(session) }; render(); }
      break;
    }
    case "delitem": if (sheet?.draft) { sheet.draft.items.splice(+data.row, 1); render(); } break;
    case "savesess": {
      if (!sheet?.draft) break;
      const next = sessionFrom(sheet.draft);
      if ("error" in next) { toast(next.error); break; }
      replaceSession(state, sheet.session, next);
      ui.sheet = { type: "history" };
      changed();
      toast("Session saved");
      break;
    }
    case "delsess":
      if (!sheet?.draft) break;
      if (!sure("delsess")) break;
      replaceSession(state, sheet.session, null);
      ui.sheet = { type: "history" };
      changed();
      toast("Session deleted");
      break;
    case "copysess": {
      const session = state.sessions[+data.session];
      if (session) copy(historyText(state, [session]), "Session copied");
      break;
    }
    case "copy":
      copy(valueOf("exp"), "Table copied", () => { byId("exp")?.select(); toast("Select the text and copy it"); });
      break;
    case "file": {
      const name = "workouts-backup-" + today() + ".json";
      const file = new File([JSON.stringify(state, null, 1)], name, { type: "application/json" });
      if (navigator.canShare?.({ files: [file] })) { navigator.share({ files: [file] }).catch(() => {}); break; } // iOS: share sheet -> Save to Files
      const link = document.createElement("a");
      link.href = URL.createObjectURL(file);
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
          for (const cache of await caches.keys()) await caches.delete(cache);
          await (await navigator.serviceWorker?.getRegistration())?.update();
        } catch {}
        location.reload();
      })();
      break;

    case "signin":
      signIn().then((user) => toast("Signed in as " + (user.email || "your Google account")))
        .catch((err) => toast("Sign-in didn’t finish: " + (err.code || err.message))); // the code helps tell an iPhone pop-up problem apart
      break;
    case "backups":
      ui.backups = "loading"; render();
      listBackups().then((ids) => { ui.backups = ids; render(); })
        .catch((err) => { ui.backups = null; render(); toast("Couldn’t load the copies: " + err.message); });
      break;
    case "restore": {
      if (!sure("restore:" + data.id)) break;
      const now = new Date(), stamp = today() + "-before-restore-" + String(now.getHours()).padStart(2, "0") + String(now.getMinutes()).padStart(2, "0");
      flush();
      saveBackup(stamp, JSON.stringify(state), Date.now()) // keep what is being replaced, so a restore can be undone too
        .then(() => readBackup(data.id))
        .then((saved) => {
          if (!saved) throw new Error("that copy is empty");
          setState(normState(JSON.parse(saved)));
          ui.sheet = null; ui.pick = null; ui.backups = null;
          changed(); // saved here and, a few seconds later, to the account
          toast("Restored the copy from " + data.id);
        })
        .catch((err) => toast("Restore didn’t finish: " + err.message));
      break;
    }
    case "signout": signOut().then(() => toast("Signed out")).catch(() => {}); break;
    case "copyall":
      copy(planText(state), "All workouts copied");
      break;
    case "impnew": case "imprep": case "impall": {
      const imported = parseImport(valueOf("imp")), mode = action === "impnew" ? "new" : action === "imprep" ? "this" : "all";
      const replaces = mode === "all" ? !!imported && !("history" in imported)
        : mode === "this" && !!imported && !("plan" in imported) && !("history" in imported);
      if (replaces && !sure(action)) break; // ask once before replacing workouts
      const result = runImport(state, workout, imported, mode);
      if ("error" in result) { toast(result.error); break; }
      if (result.state) setState(result.state);
      ui.sheet = null;
      ui.pick = null;
      changed();
      toast(result.text);
      break;
    }
  }
}

document.addEventListener("click", (/** @type {any} */ event) => {
  const button = event.target.closest("[data-a]");
  if (!button) return;
  if (button.dataset.a === "veil") { if (event.target === button) { ui.sheet = null; ui.confirm = null; render(); } return; }
  act(button.dataset.a, button.dataset);
});
document.addEventListener("input", (/** @type {any} */ event) => { // notes save while typing, so leaving the app mid-word keeps them
  const field = event.target, draft = ui.sheet?.draft;
  if (field.dataset.field && draft) { // session edit sheet: kept in the draft so removing a row doesn't lose typing
    if (field.dataset.row == null) draft[field.dataset.field] = field.value;
    else draft.items[+field.dataset.row][field.dataset.field] = field.value;
    return;
  }
  const exercise = field.dataset.note != null && findExercise(field.dataset.note);
  if (!exercise) return;
  pad(exercise.todayNotes, +field.dataset.set + 1);
  exercise.todayNotes[+field.dataset.set] = field.value.trim() ? field.value : null; // as typed: a redraw mid-word must not eat the space; trimmed when saved
  touch();
});
document.addEventListener("change", (/** @type {any} */ event) => {
  const field = event.target;
  if (field.dataset.weightOf != null) { // weight typed straight into an exercise card
    const exercise = findExercise(field.dataset.weightOf), weight = parseFloat(field.value);
    if (exercise && weight >= 0) { exercise.weight = fmt(weight); touch(); }
    drawApp(); // resets a bad value and refreshes the hint; Preact patches in place, so the next tap still lands
  }
  if (field.dataset.setWeightOf != null) { // a different weight for one set (drop set), typed under the rep picker
    const exercise = findExercise(field.dataset.setWeightOf), setIndex = +field.dataset.set, typed = field.value.trim();
    if (exercise) {
      pad(exercise.todayWs, setCount(exercise));
      exercise.todayWs[setIndex] = typed === "" || typed === exercise.weight ? null : num(typed) != null ? fmt(num(typed)) : typed;
      touch();
    }
    drawApp();
  }
  if (field.id === "f-wname") { const workout = openWorkout(); if (workout) { workout.name = field.value.trim() || "Workout"; touch(); } }
  if (field.id === "f-file" && field.files?.[0]) field.files[0].text().then((text) => { const box = byId("imp"); if (box) box.value = text; });
});

document.addEventListener("focusin", (/** @type {any} */ event) => { // typing replaces the old weight
  if ((event.target.dataset?.weightOf ?? event.target.dataset?.setWeightOf) != null) event.target.select();
});

/* ---------- swipe a sheet down to close it ---------- */
// Starts only when the sheet is scrolled to its top, so scrolling the content still works.
let drag = null; // { sheet, startY, distance }
document.addEventListener("touchstart", (/** @type {any} */ event) => {
  const sheet = event.target.closest?.(".sheet");
  if (!sheet || sheet.scrollTop > 0 || event.target.closest("textarea") || event.touches.length > 1) return;
  drag = { sheet, startY: event.touches[0].clientY, distance: 0 };
}, { passive: true });
document.addEventListener("touchmove", (/** @type {any} */ event) => {
  if (!drag) return;
  drag.distance = event.touches[0].clientY - drag.startY;
  if (drag.distance < 0) { drag.sheet.style.transform = ""; drag = null; return; } // finger went up: that's a scroll
  if (event.cancelable) event.preventDefault();
  drag.sheet.style.transition = "none";
  drag.sheet.style.transform = `translateY(${drag.distance}px)`;
}, { passive: false });
function endDrag() {
  if (!drag) return;
  const { sheet, distance } = drag;
  drag = null;
  const close = distance > 90;
  sheet.style.transition = "transform .2s ease-out";
  sheet.style.transform = close ? "translateY(100%)" : "";
  if (close) setTimeout(() => { ui.sheet = null; ui.confirm = null; render(); }, 180);
}
document.addEventListener("touchend", endDrag);
document.addEventListener("touchcancel", endDrag);

render();
watchUser((user) => { ui.user = user ? user.email || "your Google account" : null; render(); if (user) sync(); });
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {}); // the app still works without offline support
