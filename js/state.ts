// The app's one store, loaded from this phone and connected to saving and the rest timer.
// Components read it with useApp(select) and change it with actions.
import { useStore } from "zustand";
import { createAppStore } from "./store";
import type { AppState } from "./store";
import { load, connect, statusText } from "./sync";
import { FIREBASE } from "./cloud";
import { rest, onRest } from "./timer";
import { tally } from "./model";

export const { store, actions } = createAppStore(load(), !!FIREBASE);
/** Read part of the store; the component re-renders when that part changes. Select stored objects, not new ones. */
export const useApp = <T>(select: (state: AppState) => T) => useStore(store, select);

let toastTimer: ReturnType<typeof setTimeout> | undefined;
/** Show a short message at the bottom for two seconds; nothing for null. */
export function toast(text: string | null | undefined) {
  if (!text) return;
  actions.setUi({ toast: text });
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => actions.setUi({ toast: null }), 2200);
}

/** Refresh the line saying where the data is saved. */
export const showStatus = () => actions.setUi({ status: statusText(!!store.getState().ui.user) });
connect(store, showStatus, toast);
showStatus();
onRest(() => actions.setUi({ rest: rest && { ...rest } }));

/** Keep the screen on while a workout is under way or the rest timer runs. */
export function shouldStayAwake(state = store.getState()) {
  const workout =
    state.data.workouts.find((candidate) => candidate.id === state.data.active) ?? null;
  return tally(workout).done > 0 || !!state.ui.rest;
}
