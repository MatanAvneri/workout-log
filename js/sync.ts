// Saving: to this phone's localStorage half a second after a change, and to the signed-in account a few seconds later.
import { normState, today, syncAction, oldBackups } from "./model";
import type { State } from "./model";
import { accountId, pullRemote, pushRemote, saveBackup, listBackups, deleteBackup } from "./cloud";

const KEY = "workout-log"; // data lives in this phone's localStorage; when signed in, a copy is kept in the account
const SYNC = "workout-log-sync"; // { uid, at: last change here, seen: account copy's time when they last matched }

export let state: State = load();
/** uid: the account last synced; at: last change here; seen: the account copy's time when they last matched; pruned: the day old copies were last cleared. */
let meta: { uid?: string; at?: number; seen?: number; pruned?: string } = {};
try { meta = JSON.parse(localStorage.getItem(SYNC) || "{}") || {}; } catch {}
let dirty = false, saveErr = false, syncing = false, saveTimer: ReturnType<typeof setTimeout> | undefined, syncTimer: ReturnType<typeof setTimeout> | undefined;
let redraw = (_pulled: boolean) => {}, warn = (_text: string) => {};

/** What to call when saving changes the screen: pulled is true when the account's copy replaced this phone's. */
export function onSync(draw: (pulled: boolean) => void, toast: (text: string) => void) { redraw = draw; warn = toast; }
/** Swap in a whole new state (a restore or a backup file); save it with touch(). */
export function setState(next: State) { state = next; }

function load() {
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(KEY) || "null"); } catch {}
  return normState(saved);
}
function saveMeta() { try { localStorage.setItem(SYNC, JSON.stringify(meta)); } catch {} }

/** Write a pending change to the phone now, e.g. before the app is hidden. */
export function flush() {
  if (!dirty) return;
  try { localStorage.setItem(KEY, JSON.stringify(state)); saveErr = false; } catch { saveErr = true; }
  dirty = false;
  redraw(false); // the status line
}

/** Mark the state changed: saved on the phone shortly, and a burst of taps goes up to the account as one save. */
export function touch() {
  dirty = true; clearTimeout(saveTimer); saveTimer = setTimeout(flush, 500);
  meta.at = Date.now(); saveMeta();
  clearTimeout(syncTimer); syncTimer = setTimeout(sync, 3000);
}

/** Bring this phone and the account's copy in line. Quiet when signed out or offline; retried on the next change or launch. */
export async function sync() {
  const id = accountId();
  if (!id || syncing) return;
  syncing = true;
  try {
    flush();
    const remote = await pullRemote();
    let act = syncAction({ remote: remote?.at ?? null, at: meta.at || 0, seen: meta.seen || 0, sameAccount: meta.uid === id,
      localEmpty: !state.workouts.length && !state.sessions.length });
    if (act === "ask") act = confirm("Your account already has workouts saved.\n\nOK: use the account's copy on this phone.\nCancel: keep this phone's data and save it to the account.") ? "pull" : "push";
    if (act === "pull" && remote) {
      state = normState(JSON.parse(remote.data));
      localStorage.setItem(KEY, JSON.stringify(state));
      meta = { ...meta, uid: id, at: remote.at, seen: remote.at };
      redraw(true);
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
    if (!/fetch|network|load failed/i.test(String(err))) warn("Couldn’t save to your account: " + (err as Error).message);
  } finally {
    syncing = false;
    redraw(false); // the status line
  }
}

/** The line under the workout's name. */
export const statusText = (signedIn: boolean) => saveErr ? "This phone can’t store changes right now."
  : !signedIn ? "Saved on this phone only"
  : meta.uid === accountId() && (meta.seen || 0) >= (meta.at || 0) ? "Saved on this phone and your account"
  : "Saved on this phone; account copy updates when online";
