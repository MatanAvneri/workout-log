// Data model and progression rules. Pure: no DOM, no storage. Checked by logic.test.ts.

// The data, as saved on the phone and in the account.
/** One exercise in one session: weight, reps per set, and per set its own weight (drop sets), machine and notes. */
export interface Result { d: string; w: string; r: number[]; ws?: (string | null)[]; m?: string; notes?: (string | null)[] }
export type Tag = "" | "warmup" | "optional";
export interface Exercise {
  id: string; name: string; tag: Tag; weight: string; step: number;
  sets: number; min: number; max: number; machines: string[]; rest: number;
  today: (number | null)[]; todayWs: (string | null)[]; todayNotes: (string | null)[];
  todayW: string | null; todayN: number | null; todayM: string | null;
  last: Result | null; log: Result[]; temp: boolean; skip: boolean;
}
/** started = when the first set of today was logged (ms) */
export interface Workout { id: string; name: string; exercises: Exercise[]; started?: number | null }
export interface SessionItem { n: string; w: string; r: number[]; ws?: (string | null)[]; m?: string; notes?: (string | null)[] }
/** min = minutes from the first set to Finish */
export interface Session { d: string; name: string; items: SessionItem[]; min?: number }
export interface State { v: 1; active: string | null; workouts: Workout[]; sessions: Session[] }
/** Set lists that carry their own weights: a Result, a SessionItem, or today's sets. */
type SetList = { w: string; r: number[]; ws?: (string | null)[] };

export const uid = () => Math.random().toString(36).slice(2, 9);
const clamp = (n: number, a: number, b: number) => Math.min(b, Math.max(a, n));
const str = (x: unknown): string | null => (x == null || x === "" ? null : String(x));
/** Per-set weights are stored only when at least one set differs from the exercise weight. */
const withWs = (ws: unknown): { ws?: (string | null)[] } => (Array.isArray(ws) && ws.some((x) => str(x) != null) ? { ws: ws.map(str) } : {});
/** A one-line text field: tabs and line breaks would break the copied history. */
const line1 = (x: unknown) => String(x ?? "").replace(/\s+/g, " ").trim();
/** Machine and per-set notes of a saved set list, only when present. */
export const extras = (x: { m?: unknown; notes?: unknown } | null | undefined): { m?: string; notes?: (string | null)[] } => {
  const notes = Array.isArray(x?.notes) ? x.notes.map((n) => line1(n) || null) : [];
  return { ...(line1(x?.m) ? { m: line1(x?.m) } : {}), ...(notes.some(Boolean) ? { notes } : {}) };
};
/** ["", "felt easy"] -> "2: felt easy", the Note column of copied history. */
export const notesText = (notes: (string | null)[] | undefined) => (notes || []).map((n, i) => (n ? i + 1 + ": " + n : "")).filter(Boolean).join(" | ");
/** Machine for today: the one picked, else the one used last time if it is still on the list. "" = none picked. */
export function machineOf(e: Exercise): string | null {
  if (e.todayM != null) return e.todayM || null;
  const m = e.last?.m;
  return m && e.machines.includes(m) ? m : null;
}
/** "a, b" or ["a", "b"] -> unique, trimmed names. */
const listOf = (x: unknown) => [...new Set((Array.isArray(x) ? x : String(x ?? "").split(",")).map(line1).filter(Boolean))].slice(0, 8);

// "12, 10 @40, 8 @30": reps, with the weight of any set done at a different weight.
export const repsText = (r: number[], ws?: (string | null)[]) => r.map((x, i) => (ws?.[i] ? `${x} @${ws[i]}` : x)).join(", ");
/** For display: every set with its weight, since the weight can change between sessions. */
export const setsText = (r: number[], ws: (string | null)[] | undefined, w: string) => r.map((x, i) => (ws?.[i] || w ? `${x} @${ws?.[i] || w}` : x)).join(", ");
/** The sets logged so far today, with any per-set weights lined up to them. */
function logged(e: Exercise) {
  const r: number[] = [], ws: (string | null)[] = [], notes: (string | null)[] = [];
  e.today.forEach((x, i) => { if (x != null) { r.push(x); ws.push(e.todayWs[i] ?? null); notes.push(e.todayNotes[i] ?? null); } });
  return { r, ws, notes };
}

/** Sets in today's session: the plan's count unless sets were added or removed today. */
export const setCount = (e: Exercise) => e.todayN ?? e.sets;

/** "50" or "50 kg" -> 50. Anything else ("light", "20 / 40") -> null, and is treated as text. */
export function num(w: unknown): number | null {
  const m = String(w ?? "").trim().match(/^(\d+(?:\.\d+)?)\s*(?:kg)?$/i);
  return m ? parseFloat(m[1]) : null;
}
export const fmt = (n: number) => String(Math.round(n * 100) / 100);
export const range = (e: Exercise) => (e.min === e.max ? String(e.min) : e.min + "–" + e.max);
export function today() {
  const d = new Date(), p = (n: number) => ("0" + n).slice(-2);
  return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate());
}

/**
 * Validate and repair one exercise. Every load and import path goes through this.
 */
export function normEx(e: any = {}): Exercise {
  let min = clamp(parseInt(e.min, 10) || 8, 1, 100);
  let max = clamp(parseInt(e.max, 10) || min, 1, 100);
  if (max < min) [min, max] = [max, min];
  const last = e.last && Array.isArray(e.last.r) && e.last.r.length
    ? { d: String(e.last.d || ""), w: String(e.last.w ?? ""), r: (e.last.r as unknown[]).map(Number), ...withWs(e.last.ws), ...extras(e.last) }
    : null;
  return {
    id: e.id || uid(),
    name: String(e.name || "Exercise"),
    tag: e.tag === "warmup" || e.tag === "optional" ? e.tag : "",
    weight: String(e.weight ?? ""),
    step: Number(e.step) > 0 ? Number(e.step) : 1,
    sets: clamp(parseInt(e.sets, 10) || 3, 1, 10),
    min, max,
    today: Array.isArray(e.today) ? e.today.map((x: unknown) => (x == null ? null : Number(x))) : [],
    todayWs: Array.isArray(e.todayWs) ? Array.from(e.todayWs as unknown[], str) : [], // weight per set when it differs (drop sets); null = the exercise weight
    todayW: e.todayW == null ? null : String(e.todayW),
    todayN: e.todayN == null ? null : clamp(parseInt(e.todayN, 10) || 1, 1, 10), // set count for this session only
    last,
    log: Array.isArray(e.log) ? e.log.slice(0, 20) : [],
    machines: listOf(e.machines), // optional machine choices, picked per session
    rest: e.rest == null || e.rest === "" ? 90 : clamp(parseInt(e.rest, 10) || 0, 0, 600), // seconds between sets; 0 = no timer
    todayM: e.todayM == null ? null : line1(e.todayM),
    todayNotes: Array.isArray(e.todayNotes) ? Array.from(e.todayNotes as unknown[], (n) => (n == null ? null : String(n))) : [], // note per set
    temp: !!e.temp, // added for today only: dropped when the workout is finished
    skip: !!e.skip, // skipped today: back in the workout once it is finished
  };
}

/** Validate and repair the whole document. */
export function normState(s: any): State {
  const workouts: Workout[] = (Array.isArray(s?.workouts) ? s.workouts : []).map((w: any) => ({
    id: w.id || uid(),
    name: String(w.name || "Workout"),
    exercises: (Array.isArray(w.exercises) ? w.exercises : []).map(normEx),
    started: Number(w.started) > 0 ? Number(w.started) : null,
  }));
  const active = workouts.some((w) => w.id === s?.active) ? s.active : workouts[0]?.id ?? null;
  const sessions = (Array.isArray(s?.sessions) ? s.sessions : [])
    .filter((x: any) => x && Array.isArray(x.items))
    .map((x: any): Session => ({
      d: String(x.d || ""),
      name: String(x.name || "Workout"),
      ...(Number(x.min) > 0 ? { min: Math.round(Number(x.min)) } : {}),
      items: x.items.map((i: any) => ({ n: String(i.n || ""), w: String(i.w ?? ""), r: (Array.isArray(i.r) ? i.r : []).map(Number), ...withWs(i.ws), ...extras(i) })),
    }))
    .slice(0, 400);
  return { v: 1, active, workouts, sessions };
}

/** Close the session in progress: write last/log per exercise and one sessions entry. Returns exercises saved. */
export function finish(state: State, w: Workout) {
  const d = today(), items: SessionItem[] = [], min = minutes(w);
  for (const x of w.exercises) {
    const { r, ws, notes } = logged(x);
    if (r.length && !x.skip) {
      const more = extras({ m: machineOf(x), notes });
      x.last = { d, w: x.todayW ?? x.weight, r, ...withWs(ws), ...more };
      x.log = [x.last, ...x.log].slice(0, 20);
      items.push({ n: x.name, w: x.last.w, r: [...r], ...withWs(ws), ...more });
    }
    x.today = [];
    x.todayWs = [];
    x.todayW = null;
    x.todayN = null;
    x.skip = false;
    x.todayM = null;
    x.todayNotes = [];
  }
  w.exercises = w.exercises.filter((x) => !x.temp);
  w.started = null;
  if (items.length) state.sessions = [{ d, name: w.name, ...(min ? { min } : {}), items }, ...state.sessions].slice(0, 400);
  return items.length;
}

/** A today-only exercise starts from the history of an exercise with the same name in any workout. */
export function borrowHistory(state: State, e: Exercise) {
  const k = e.name.trim().toLowerCase();
  const same = state.workouts.flatMap((w) => w.exercises).find((x) => x !== e && !x.temp && x.name.trim().toLowerCase() === k);
  if (same) { e.last = same.last; e.log = [...same.log]; if (!e.weight) e.weight = same.weight; if (!e.machines.length) e.machines = [...same.machines]; }
}

/** The session to compare with: the last one on today's machine if there is one, else the last one. */
export function lastTime(e: Exercise): Result | null {
  const m = machineOf(e);
  return (m && e.log.find((l) => l.m === m)) || e.last;
}

/** Heaviest numeric weight of a set list, counting per-set weights; -Infinity when none is a number. */
export const topWeight = (x: { w: string; ws?: (string | null)[] }) =>
  Math.max(...[x.w, ...(x.ws || [])].map(num).filter((n) => n != null));
/** Reps of the sets done at the exercise's own weight. */
const mainReps = (x: Omit<SetList, "w">) => x.r.filter((_, i) => !x.ws?.[i]).reduce((a, b) => a + b, 0);

/** What went up today against last time, for the finish summary; null when nothing did. */
export function progress(e: Exercise): string | null {
  const { r, ws } = logged(e), prev = lastTime(e), w = e.todayW ?? e.weight;
  if (!r.length || e.skip) return null;
  if (!prev) return "First time logged";
  const now = topWeight({ w, ws }), best = Math.max(...e.log.map(topWeight));
  if (now > best && best > -Infinity) return "Best weight yet: " + fmt(now);
  if (now > topWeight(prev)) return "Up " + fmt(now - topWeight(prev)) + " since last time";
  const more = String(w) === String(prev.w) ? mainReps({ r, ws }) - mainReps(prev) : 0;
  return more > 0 ? more + " more rep" + (more === 1 ? "" : "s") + " than last time" : null;
}

/** The finish summary, worked out before finish() clears today's sets. */
export function summary(w: Workout) {
  const done = w.exercises.filter((e) => !e.skip && e.today.some((x) => x != null));
  return {
    exercises: done.length,
    min: minutes(w),
    sets: done.reduce((a, e) => a + e.today.filter((x) => x != null).length, 0),
    items: done.map((e) => ({ n: e.name, text: progress(e) })).filter((x): x is { n: string; text: string } => !!x.text),
  };
}

/** Sets logged and sets planned in today's session. */
export function tally(w: Workout | null) {
  const live = w?.exercises.filter((e) => !e.skip) || [];
  return { done: live.reduce((a, e) => a + e.today.filter((x) => x != null).length, 0), total: live.reduce((a, e) => a + setCount(e), 0) };
}

/**
 * Minutes from the first set logged to now; 0 when unknown.
 * ponytail: over 5 hours reads as a workout left open overnight and is dropped, not guessed at.
 */
export function minutes(w: Workout, now = Date.now()) {
  const m = w.started ? Math.max(1, Math.round((now - w.started) / 60000)) : 0;
  return m <= 300 ? m : 0;
}
/** 52 -> "52 min", 75 -> "1 h 15 min" */
export const duration = (m: number) => (m < 60 ? m + " min" : Math.floor(m / 60) + " h" + (m % 60 ? " " + (m % 60) + " min" : ""));

/** 95 -> "1:35" */
export const clock = (s: number) => Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");

/** Fill a per-set list with nulls up to n entries, so set i can be written. */
export const pad = <T>(a: (T | null)[], n: number) => { while (a.length < n) a.push(null); return a; };

/**
 * Record reps for set i of today's session; null clears the set (and its own weight and note).
 * Returns fresh: a set newly logged (start the rest timer), and next: the next empty set, or -1.
 */
export function logRep(w: Workout, e: Exercise, i: number, reps: number | null, now = Date.now()) {
  const n = setCount(e), fresh = reps != null && e.today[i] == null;
  pad(e.today, n); pad(e.todayWs, n);
  if (fresh && i > 0 && e.todayWs[i] == null) e.todayWs[i] = e.todayWs[i - 1]; // drop sets: carry on at the set before's weight
  e.today[i] = reps;
  if (reps == null) { e.todayWs[i] = null; e.todayNotes[i] = null; }
  if (e.today.every((x) => x == null)) { e.today = []; e.todayWs = []; e.todayNotes = []; e.todayW = null; }
  else if (e.todayW == null) e.todayW = e.weight;
  w.started = tally(w).done ? w.started || now : null; // the workout's clock starts at its first set
  let next = -1;
  if (reps != null) for (let k = 1; k <= n && next < 0; k++) if (e.today[(i + k) % n] == null) next = (i + k) % n; // wraps round
  return { fresh, next };
}

/** The Edit exercise sheet's fields, as typed. */
export type ExerciseForm = Record<"name" | "tag" | "weight" | "step" | "rest" | "sets" | "min" | "max" | "machines", string> & { temp?: boolean };

/**
 * Save the Edit exercise sheet. t is the exercise being edited, or a new one's draft; fields are the form's values.
 * A swap replaces the exercise with id swap for today, in its place; a new one can be for today only (temp).
 */
export function saveExercise(state: State, w: Workout, t: Exercise, fields: ExerciseForm, { isNew = false, swap = null }: { isNew?: boolean; swap?: string | null } = {}) {
  const { temp, ...form } = fields; // temp only counts for a new exercise; an edited one stays as it was
  const f = normEx({ ...t, ...form, name: form.name.trim() || "Exercise", weight: form.weight.trim() });
  if (isNew) { f.temp = !!swap || !!temp; if (f.temp) borrowHistory(state, f); }
  f.todayN = null; // a new plan count replaces today's
  f.today = f.today.slice(0, f.sets);
  f.todayWs = f.todayWs.slice(0, f.sets);
  const was = swap && w.exercises.find((x) => x.id === swap);
  if (was) { was.skip = true; w.exercises.splice(w.exercises.indexOf(was) + 1, 0, f); }
  else if (isNew) w.exercises.push(f);
  else w.exercises[w.exercises.indexOf(t)] = f;
  return f;
}

/** Add a set to today's session, or remove set i (its reps and weight go with it). */
export function addSet(e: Exercise) { e.todayN = Math.min(10, setCount(e) + 1); }
export function removeSet(e: Exercise, i: number) {
  if (setCount(e) <= 1) return;
  e.today.splice(i, 1);
  e.todayWs.splice(i, 1);
  e.todayNotes.splice(i, 1);
  e.todayN = setCount(e) - 1;
  if (e.today.every((x) => x == null)) { e.today = []; e.todayWs = []; e.todayNotes = []; e.todayW = null; }
}

/**
 * Progression advice for one exercise, or null. Uses today's reps once every set is logged,
 * otherwise the last finished session. Returns { tone: "" | "up" | "low", text, to? } where
 * `to` is the weight a one-tap button should set.
 */
export function hint(e: Exercise): { tone: "" | "up" | "low"; text: string; to?: string } | null {
  if (e.tag === "warmup") return null;
  const done = logged(e);
  let src: (SetList & { m?: string }) | null, lead: string;
  if (done.r.length >= setCount(e)) { src = { ...done, w: e.todayW ?? e.weight }; lead = "Today"; }
  else if ((src = lastTime(e))) lead = "Last time" + (src.m ? " on " + src.m : "");
  else return null;

  const line = lead + ": " + setsText(src.r, src.ws, src.w) + ".";
  if (String(src.w) !== String(e.weight)) return { tone: "", text: line + " Now set to " + e.weight + "." };

  // sets done at a different weight (drop sets) don't count towards progression
  const main = src.r.filter((_, i) => !src.ws?.[i]);
  if (!main.length) return { tone: "", text: line };
  const w = num(src.w);
  if (main.every((r) => r >= e.max)) {
    if (w == null) return { tone: "up", text: line + " Top of the range on every set, so add weight." };
    return { tone: "up", text: line + " Top of the range on every set, so go up to " + fmt(w + e.step) + ".", to: fmt(w + e.step) };
  }
  if (main.every((r) => r < e.min)) {
    if (w == null || w - e.step <= 0) return { tone: "low", text: line + " Under " + e.min + " on every set, so take some weight off." };
    return { tone: "low", text: line + " Under " + e.min + " on every set, so drop to " + fmt(w - e.step) + ".", to: fmt(w - e.step) };
  }
  if (main.some((r) => r < e.min)) return { tone: "low", text: line + " Stay at this weight until every set reaches " + e.min + "." };
  const need = main.reduce((a, r) => a + Math.max(0, e.max - r), 0);
  return { tone: "", text: line + " Stay at this weight; " + need + " more rep" + (need === 1 ? "" : "s") + " tops out every set." };
}

/**
 * What to do when the account's copy is read: "push" this phone's data, "pull" the account's,
 * "ask" which to keep, or "none". at = last change on this phone, seen = the account copy's time
 * when they last matched, remote = that copy's time now (null when the account has none yet).
 * ponytail: whole-document, newest wins when both changed; merge per session if two phones log at once.
 */
export function syncAction({ remote, at, seen, sameAccount, localEmpty }: { remote: number | null; at: number; seen: number; sameAccount: boolean; localEmpty: boolean }): "push" | "pull" | "ask" | "none" {
  if (remote == null) return localEmpty ? "none" : "push";
  if (!sameAccount) return localEmpty ? "pull" : "ask"; // first sync on this phone with this account
  const remoteNew = remote > seen, localNew = at > seen;
  if (remoteNew && localNew) return remote > at ? "pull" : "push";
  return remoteNew ? "pull" : localNew ? "push" : "none";
}

/** Dated copies past the newest `keep` (ids sort by date), to delete. */
export const oldBackups = (ids: string[], keep = 30) => [...ids].sort().reverse().slice(keep);
