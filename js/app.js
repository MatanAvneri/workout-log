// Wiring: draws the screen from the store and turns every tap into a store action (store.ts).
// Saving is in sync.ts, the rest timer in timer.ts.
import { normState, fmt, today, tally } from "./model";
import { historyText, planText } from "./io";
import { createAppStore } from "./store";
import { Workout, Layer } from "./views";
import { h, render as draw } from "../vendor/preact.mjs";
import { FIREBASE, signIn, signOut, watchUser, saveBackup, listBackups, readBackup } from "./cloud";
import { load, connect, flush, sync, statusText } from "./sync";
import { rest, onRest, startRest, addRest, stopRest, keepAwake } from "./timer";

/** @type {(id: string) => any} */ // any: form fields are read as .value/.checked without a cast at every use
const byId = (id) => document.getElementById(id);
const app = byId("app"),
  layer = byId("layer"),
  toastElement = byId("toast");
let toastTimer;

const { store, actions } = createAppStore(load(), !!FIREBASE);
const current = () => store.getState();
const openWorkout = () => {
  const { data } = current();
  return data.workouts.find((workout) => workout.id === data.active) ?? null;
};
const valueOf = (id) => byId(id)?.value ?? "";

store.subscribe(() => render());
connect(store, () => drawApp(), toast); // drawApp: the status line
onRest((ended) => (ended ? render() : drawLayer()));
document.addEventListener("visibilitychange", () => {
  // don't lose the last tap when the app is closed; check the account on return
  if (document.hidden) {
    flush();
    sync();
  } else {
    sync();
    render();
  } // render: catch up the rest timer and keep the screen on again
});

/* ---------- rendering ---------- */
/** The workout screen, and the dock and sheet above it. Preact updates only what changed, so fields keep focus. */
const drawApp = () =>
  draw(
    h(Workout, {
      state: current().data,
      workout: openWorkout(),
      ui: current().ui,
      status: statusText(!!current().ui.user),
    }),
    app,
  );
const drawLayer = () =>
  draw(h(Layer, { state: current().data, workout: openWorkout(), ui: current().ui, rest }), layer);
function render() {
  const { ui } = current(),
    root = document.documentElement;
  // Hold the page at its old height while it is rebuilt. When the page gets shorter (the pad closes,
  // another workout is opened) while scrolled near its end, iOS can leave the fixed dock and its
  // Finish bar stuck mid-screen, so scroll back into range first and only then let it shrink.
  document.body.style.minHeight = root.scrollHeight + "px";
  drawApp();
  drawLayer();
  document.body.classList.toggle("locked", !!ui.sheet);
  const repPad = !ui.sheet && layer.querySelector(".pad");
  document.body.classList.toggle("picking", !!repPad);
  if (repPad) {
    // keep the picked set and its note field in view above the pad
    const picked = app.querySelector(".note-in") || app.querySelector(".set.on");
    const hiddenBy = picked
      ? picked.getBoundingClientRect().bottom +
        12 -
        repPad.closest(".dock").getBoundingClientRect().top
      : 0; // the dock: pad plus rest timer
    if (hiddenBy > 0) scrollBy(0, hiddenBy); // instant: a smooth scroll is cut short by the next tap's render
  }
  const furthest = Math.max(0, app.getBoundingClientRect().bottom + scrollY - root.clientHeight); // furthest scroll once shrunk
  if (scrollY > furthest) scrollTo(0, furthest);
  document.body.style.minHeight = "";
  keepAwake(tally(openWorkout()).done > 0 || !!rest);
}

function toast(text) {
  if (!text) return;
  toastElement.textContent = text;
  toastElement.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (toastElement.hidden = true), 2200);
}
/** Copy to the clipboard; the fallback runs where the browser won't allow it. */
function copy(
  text,
  done,
  fallback = () => toast("Copying isn’t allowed here. Use Save backup file under Manage."),
) {
  if (navigator.clipboard?.writeText)
    navigator.clipboard.writeText(text).then(() => toast(done), fallback);
  else fallback();
}

/* ---------- taps: one entry per data-a value; data holds the button's other data-* values ---------- */
const taps = {
  day: (data) => {
    scrollTo(0, 0);
    actions.openWorkout(data.id);
  }, // to the top first, so the page never shrinks under the scroll
  manage: () => actions.openSheet({ type: "manage" }),
  history: () => actions.openSheet({ type: "history" }),
  close: () => actions.closeSheet(),
  edit: (data) => actions.openSheet({ type: "edit", id: data.id }),
  addex: () => actions.newExercise(),

  inc: (data) => actions.stepWeight(data.id, 1),
  dec: (data) => actions.stepWeight(data.id, -1),
  apply: (data) => actions.setWeight(data.id, data.weight),
  set: (data) => actions.pickSet(data.id, +data.set),
  rep: (data) => {
    const seconds = actions.logReps(data.reps === "" ? null : +data.reps);
    if (seconds) {
      startRest(seconds);
      drawLayer();
    }
  },
  addset: (data) => actions.addSetToday(data.id),
  delset: () => actions.removePickedSet(),
  finish: () => {
    stopRest();
    actions.finishWorkout();
  },
  unpick: () => actions.unpick(),
  restadd: (data) => addRest(+data.seconds),
  restskip: () => {
    stopRest();
    render();
  },
  machine: (data) => actions.pickMachine(data.id, data.machine),
  unskip: (data) => actions.unskip(data.id),

  saveex: () =>
    actions.saveEditedExercise(
      Object.fromEntries(
        [...layer.querySelectorAll(".sheet [name]")].map((field) => [
          field.name,
          field.type === "checkbox" ? field.checked : field.value,
        ]),
      ),
    ),
  swap: () => actions.swapExercise(),
  skip: () => actions.skipExercise(),
  up: () => actions.moveExercise(-1),
  down: () => actions.moveExercise(1),
  delex: () => actions.deleteExercise(),
  delw: () => actions.deleteWorkout(),

  copyhist: () => copy(historyText(current().data), "History copied"),
  editsess: (data) => actions.editSession(+data.session),
  delitem: (data) => actions.removeSessionRow(+data.row),
  savesess: () => toast(actions.saveSession()),
  delsess: () => toast(actions.deleteSession()),
  copysess: (data) => {
    const session = current().data.sessions[+data.session];
    if (session) copy(historyText(current().data, [session]), "Session copied");
  },

  copy: () =>
    copy(valueOf("exp"), "Table copied", () => {
      byId("exp")?.select();
      toast("Select the text and copy it");
    }),
  copyall: () => copy(planText(current().data), "All workouts copied"),
  file: () => {
    const name = "workouts-backup-" + today() + ".json";
    const file = new File([JSON.stringify(current().data, null, 1)], name, {
      type: "application/json",
    });
    if (navigator.canShare?.({ files: [file] })) {
      navigator.share({ files: [file] }).catch(() => {});
      return;
    } // iOS: share sheet -> Save to Files
    const link = document.createElement("a");
    link.href = URL.createObjectURL(file);
    link.download = name;
    link.click();
  },
  impnew: () => toast(actions.importText(valueOf("imp"), "new")),
  imprep: () => toast(actions.importText(valueOf("imp"), "this")),
  impall: () => toast(actions.importText(valueOf("imp"), "all")),

  update: async () => {
    // throw away the cached app files and reload; the data in localStorage is not touched
    flush();
    try {
      await fetch("index.html?fresh=" + Date.now(), { cache: "no-store" });
    } // would the reload work?
    catch {
      toast("You’re offline. Try again with a connection.");
      return;
    }
    try {
      for (const cache of await caches.keys()) await caches.delete(cache);
      await (await navigator.serviceWorker?.getRegistration())?.update();
    } catch {}
    location.reload();
  },
  signin: () =>
    signIn()
      .then((user) => toast("Signed in as " + (user.email || "your Google account")))
      .catch((err) => toast("Sign-in didn’t finish: " + (err.code || err.message))), // the code helps tell an iPhone pop-up problem apart
  signout: () =>
    signOut()
      .then(() => toast("Signed out"))
      .catch(() => {}),
  backups: () => {
    actions.setUi({ backups: "loading" });
    listBackups()
      .then((ids) => actions.setUi({ backups: ids }))
      .catch((err) => {
        actions.setUi({ backups: null });
        toast("Couldn’t load the copies: " + err.message);
      });
  },
  restore: (data) => {
    if (!actions.sure("restore:" + data.id)) return;
    const now = new Date(),
      stamp =
        today() +
        "-before-restore-" +
        String(now.getHours()).padStart(2, "0") +
        String(now.getMinutes()).padStart(2, "0");
    flush();
    saveBackup(stamp, JSON.stringify(current().data), Date.now()) // keep what is being replaced, so a restore can be undone too
      .then(() => readBackup(data.id))
      .then((saved) => {
        if (!saved) throw new Error("that copy is empty");
        actions.replaceData(normState(JSON.parse(saved))); // saved here and, a few seconds later, to the account
        toast("Restored the copy from " + data.id);
      })
      .catch((err) => toast("Restore didn’t finish: " + err.message));
  },
};

document.addEventListener("click", (/** @type {any} */ event) => {
  const button = event.target.closest("[data-a]");
  if (!button) return;
  if (button.dataset.a === "veil") {
    if (event.target === button) actions.closeSheet();
    return;
  }
  const armed = current().ui.confirm;
  taps[button.dataset.a]?.(button.dataset);
  if (armed && current().ui.confirm === armed) actions.setUi({ confirm: null }); // any other tap disarms a "Tap again"
});
document.addEventListener("input", (/** @type {any} */ event) => {
  // saved while typing, so leaving the app mid-word keeps it
  const field = event.target;
  if (field.dataset.field)
    actions.setSessionField(
      field.dataset.field,
      field.value,
      field.dataset.row == null ? undefined : +field.dataset.row,
    );
  else if (field.dataset.note != null)
    actions.setNote(field.dataset.note, +field.dataset.set, field.value);
});
document.addEventListener("change", (/** @type {any} */ event) => {
  const field = event.target;
  if (field.dataset.weightOf != null) {
    // weight typed straight into an exercise card
    const weight = parseFloat(field.value);
    if (weight >= 0) actions.setWeight(field.dataset.weightOf, fmt(weight));
    else drawApp(); // puts the old value back
  }
  if (field.dataset.setWeightOf != null)
    actions.setSetWeight(field.dataset.setWeightOf, +field.dataset.set, field.value); // a drop set's weight
  if (field.id === "f-wname") actions.renameWorkout(field.value);
  if (field.id === "f-file" && field.files?.[0])
    field.files[0].text().then((text) => {
      const box = byId("imp");
      if (box) box.value = text;
    });
});

document.addEventListener("focusin", (/** @type {any} */ event) => {
  // typing replaces the old weight
  if ((event.target.dataset?.weightOf ?? event.target.dataset?.setWeightOf) != null)
    event.target.select();
});

/* ---------- swipe a sheet down to close it ---------- */
// Starts only when the sheet is scrolled to its top, so scrolling the content still works.
let drag = null; // { sheet, startY, distance }
document.addEventListener(
  "touchstart",
  (/** @type {any} */ event) => {
    const sheet = event.target.closest?.(".sheet");
    if (
      !sheet ||
      sheet.scrollTop > 0 ||
      event.target.closest("textarea") ||
      event.touches.length > 1
    )
      return;
    drag = { sheet, startY: event.touches[0].clientY, distance: 0 };
  },
  { passive: true },
);
document.addEventListener(
  "touchmove",
  (/** @type {any} */ event) => {
    if (!drag) return;
    drag.distance = event.touches[0].clientY - drag.startY;
    if (drag.distance < 0) {
      drag.sheet.style.transform = "";
      drag = null;
      return;
    } // finger went up: that's a scroll
    if (event.cancelable) event.preventDefault();
    drag.sheet.style.transition = "none";
    drag.sheet.style.transform = `translateY(${drag.distance}px)`;
  },
  { passive: false },
);
function endDrag() {
  if (!drag) return;
  const { sheet, distance } = drag;
  drag = null;
  const close = distance > 90;
  sheet.style.transition = "transform .2s ease-out";
  sheet.style.transform = close ? "translateY(100%)" : "";
  if (close) setTimeout(() => actions.closeSheet(), 180);
}
document.addEventListener("touchend", endDrag);
document.addEventListener("touchcancel", endDrag);

render();
watchUser((user) => {
  actions.setUi({ user: user ? user.email || "your Google account" : null });
  if (user) sync();
});
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {}); // the app still works without offline support
