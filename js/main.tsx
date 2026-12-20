// Entry point: draws the app with React, and the page-level behavior around it (scrolling, screen awake, sign-in).
import { createRoot } from "react-dom/client";
import { store, actions, showStatus, shouldStayAwake } from "./state";
import { App } from "./components/App";
import { flush, sync } from "./sync";
import { keepAwake } from "./timer";
import { watchUser } from "./cloud";

// Hold the page at its old height while it is redrawn. When the page gets shorter (the pad closes,
// another workout is opened) while scrolled near its end, iOS can leave the fixed dock and its
// Finish bar stuck mid-screen, so scroll back into range first and only then let it shrink.
// React redraws before the next frame, so the frame callback below sees the new page.
let settling = 0;
store.subscribe((now, before) => {
  if (
    now.data === before.data &&
    now.ui.pick === before.ui.pick &&
    now.ui.sheet === before.ui.sheet
  )
    return; // timer ticks, toasts: nothing moves
  document.body.style.minHeight = document.documentElement.scrollHeight + "px";
  cancelAnimationFrame(settling);
  settling = requestAnimationFrame(settleScroll);
});
function settleScroll() {
  const app = document.getElementById("app")!,
    repPad = !store.getState().ui.sheet && document.querySelector(".pad");
  if (repPad) {
    // keep the picked set and its note field in view above the pad
    const picked = app.querySelector(".note-in") || app.querySelector(".set.on");
    const dockTop = repPad.closest(".dock")!.getBoundingClientRect().top; // the dock: pad plus rest timer
    const hiddenBy = picked ? picked.getBoundingClientRect().bottom + 12 - dockTop : 0;
    if (hiddenBy > 0) scrollBy(0, hiddenBy); // instant: a smooth scroll is cut short by the next tap
  }
  const furthest = Math.max(
    0,
    app.getBoundingClientRect().bottom + scrollY - document.documentElement.clientHeight,
  ); // furthest scroll once shrunk
  if (scrollY > furthest) scrollTo(0, furthest);
  document.body.style.minHeight = "";
}

// A first tap on "Tap again to …" arms that button; a tap on any other button disarms it.
let armedBefore: string | null = null;
document.addEventListener("click", () => (armedBefore = store.getState().ui.confirm), true); // before the button's own handler
document.addEventListener("click", (event) => {
  const stillArmed = armedBefore && store.getState().ui.confirm === armedBefore;
  if (stillArmed && (event.target as Element).closest("button")) actions.setUi({ confirm: null });
});

document.addEventListener("visibilitychange", () => {
  // don't lose the last tap when the app is closed; check the account on return
  if (document.hidden) {
    flush();
    sync();
  } else {
    sync();
    keepAwake(shouldStayAwake()); // the phone drops the screen lock while the app is hidden
  }
});

createRoot(document.getElementById("root")!).render(<App />);
watchUser((user) => {
  actions.setUi({ user: user ? user.email || "your Google account" : null });
  showStatus();
  if (user) sync();
});
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {}); // the app still works without offline support
