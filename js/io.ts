// Import and export as text. Pure: no DOM, no storage. Checked by logic.test.ts.
import { normEx, normState, uid, repsText, extras, notesText } from "./model";
import type { State, Workout, Exercise, Session, SessionItem } from "./model";

/** A workout as read from a plan: its name and exercises. */
export type PlanDay = { name: string; exercises: Exercise[] };
/** What the Import box holds. */
export type Import = { backup: State } | { history: Session[] } | { plan: PlanDay[] } | { exercises: Exercise[] };
/** The Edit session sheet: one session as plain strings; k remembers which saved item a row came from. */
export type SessionForm = { d: string; name: string; items: { k: number; n: string; w: string; reps: string; m: string; notes: string }[] };
type EditedSession = { d: string; name: string; items: (SessionItem & { k: number })[] };

const newestFirst = (a: { d: string }, b: { d: string }) => (a.d < b.d ? 1 : a.d > b.d ? -1 : 0);

// "12, 10, 6 @40" -> { r: [12, 10, 6], ws: [null, null, "40"] }; r is empty if nothing reads as reps.
export function parseReps(text: unknown) {
  const r: number[] = [], ws: (string | null)[] = [];
  for (const part of String(text || "").split(",")) {
    const m = part.trim().match(/^(\d+)(?:\s*@\s*(.+))?$/); // "6 @40" = 6 reps at its own weight
    if (m) { r.push(+m[1]); ws.push(m[2]?.trim() || null); }
  }
  return { r, ws };
}
/** "2: felt easy | 3: grip" -> a note per set, for n sets. */
export function parseNotes(text: unknown, n: number) {
  const notes: (string | null)[] = Array(n).fill(null);
  for (const part of String(text || "").split("|")) { const k = part.trim().match(/^(\d+):\s*(.+)$/); if (k && +k[1] >= 1 && +k[1] <= n) notes[+k[1] - 1] = k[2]; }
  return notes;
}

/** One exercise per line: `Name<TAB>Weight<TAB>3 × 10-12<TAB>Machine, Machine`, optional [WARM-UP] / [OPTIONAL] prefix and machines column. */
export function parseTable(text: unknown) {
  const out: Exercise[] = [];
  for (let line of String(text || "").split(/\r?\n/)) {
    line = line.replace(/[‘’'`]{3}/g, "").trim();
    if (!line || /^exercise\b/i.test(line)) continue;
    let machines = "";
    const cols = line.split(/\t+|\s*\|\s*/), reps = /\d+\s*[×xX*]\s*\d+/;
    if (cols.length >= 4 && reps.test(cols.at(-2) ?? "") && !reps.test(cols.at(-1) ?? "")) { machines = cols.pop() ?? ""; line = cols.join("\t"); } // a column after the reps lists machines
    const m = line.match(/(\d+)\s*[×xX*]\s*(\d+)(?:\s*[-–—]\s*(\d+))?(?:\s*(?:per|each)\s+\w+)?\s*$/);
    let sets = 3, min = 8, max = 12, rest = line;
    if (m) { sets = +m[1]; min = +m[2]; max = m[3] ? +m[3] : +m[2]; rest = line.slice(0, m.index).trim(); }
    const parts = rest.split(/\t+|\s{2,}|\s*\|\s*/).map((s) => s.trim()).filter(Boolean);
    let name = parts[0] || "", weight = parts.slice(1).join(" ");
    if (parts.length < 2) {
      const w = rest.match(/^(.*?[A-Za-z)\]])\s+(\d.*|light|bodyweight|bw)$/i);
      if (w) { name = w[1]; weight = w[2]; } else if (!m) continue;
    }
    let tag = "";
    const t = name.match(/^\[([^\]]+)\]\s*/);
    if (t) { tag = /warm/i.test(t[1]) ? "warmup" : /opt/i.test(t[1]) ? "optional" : ""; name = name.slice(t[0].length); }
    if (name) out.push(normEx({ name, tag, weight, sets, min, max, machines }));
  }
  return out;
}

/** A whole plan with `DAY 1 — NAME (…)` headings -> [{ name, exercises }], or null if there are none. */
export function parsePlan(text: unknown): PlanDay[] | null {
  const days: { name: string; lines: string[] }[] = [], seen: Record<string, number> = {};
  let curr: { name: string; lines: string[] } | null = null;
  for (const line of String(text || "").split(/\r?\n/)) {
    const m = line.match(/^\s*day\s*\d+\s*[—–:-]+\s*(.+)$/i);
    if (!m) { curr?.lines.push(line); continue; }
    let name = m[1].split("(")[0].trim();
    if (name === name.toUpperCase()) name = name.toLowerCase().replace(/(^|[\s/&-])([a-z])/g, (_, a: string, b: string) => a + b.toUpperCase()); // "PUSH DAY" -> "Push Day"
    name ||= "Day " + (days.length + 1);
    const k = name.toLowerCase();
    seen[k] = (seen[k] || 0) + 1;
    if (seen[k] > 1) name += " " + seen[k];
    days.push((curr = { name, lines: [] }));
  }
  const out = days.map((d) => ({ name: d.name, exercises: parseTable(d.lines.join("\n")) })).filter((d) => d.exercises.length);
  return out.length ? out : null;
}

/** The text from "Copy all history" (Date, Workout, Exercise, Weight, Reps) -> sessions, or null if there are no such rows. */
export function parseHistory(text: unknown): Session[] | null {
  const by = new Map<string, Session>(); // ponytail: two sessions of the same workout on one day merge into one; add a session id column if that matters
  for (const line of String(text || "").split(/\r?\n/)) {
    const [d, name, n, w, reps, m, note] = line.split("\t").map((s) => s.trim());
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d || "") || !n || !reps) continue; // also skips the header row
    const { r, ws } = parseReps(reps);
    if (!r.length) continue;
    const key = d + "\t" + name;
    if (!by.has(key)) by.set(key, { d, name: name || "Workout", items: [] });
    const notes = parseNotes(note, r.length);
    by.get(key)!.items.push({ n, w: w || "", r, ...(ws.some(Boolean) ? { ws } : {}), ...extras({ m, notes }) });
  }
  return by.size ? [...by.values()] : null;
}

/**
 * Add imported sessions. One that is already here (same date and workout) is skipped, so importing
 * your own export twice changes nothing. Matching exercises get the entry in their log, so
 * "Last time" works again. Returns how many sessions were added.
 */
export function mergeHistory(state: State, sessions: Session[]) {
  const have = new Set(state.sessions.map((x) => x.d + "\t" + x.name.toLowerCase()));
  const fresh = sessions.filter((x) => !have.has(x.d + "\t" + x.name.toLowerCase()));
  for (const x of fresh) {
    const w = state.workouts.find((w) => w.name.toLowerCase() === x.name.toLowerCase());
    for (const it of x.items) {
      const e = w?.exercises.find((e) => e.name.toLowerCase() === it.n.toLowerCase());
      if (!e) continue;
      e.log = [...e.log, { d: x.d, w: it.w, r: it.r, ...(it.ws ? { ws: it.ws } : {}), ...extras(it) }].sort(newestFirst).slice(0, 20);
      e.last = e.log[0];
    }
  }
  state.sessions = [...state.sessions, ...fresh].sort(newestFirst).slice(0, 400);
  return fresh.length;
}

/** One session as plain strings for the edit sheet; k remembers which saved item a row came from. */
export function sessionForm(x: Session): SessionForm {
  return { d: x.d, name: x.name, items: x.items.map((it, k) => ({ k, n: it.n, w: it.w, reps: repsText(it.r, it.ws), m: it.m || "", notes: notesText(it.notes) })) };
}

/** The edit sheet back to a session, or { error } naming the first row whose reps don't read. */
export function sessionFrom(f: SessionForm): EditedSession | { error: string } {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(f.d)) return { error: "Pick a date for this session." };
  const items: EditedSession["items"] = [];
  for (const it of f.items) {
    const { r, ws } = parseReps(it.reps);
    if (!r.length) return { error: "Write the reps for " + (it.n || "each exercise") + " like 12, 10, 8." };
    items.push({ k: it.k, n: it.n.trim() || "Exercise", w: it.w.trim(), r, ...(ws.some(Boolean) ? { ws } : {}), ...extras({ m: it.m, notes: parseNotes(it.notes, r.length) }) });
  }
  if (!items.length) return { error: "A session needs at least one exercise. Delete the session instead." };
  return { d: f.d, name: f.name.trim() || "Workout", items };
}

/**
 * Save an edited session at index i, or delete it when next is null. Exercise logs that came from
 * this session (same date, exercise name and reps) follow the edit, so "Last time" stays right.
 */
export function replaceSession(state: State, i: number, next: EditedSession | null) {
  const old = state.sessions[i];
  if (!old) return;
  const byK = new Map((next?.items || []).map((it) => [it.k, it]));
  for (const e of state.workouts.flatMap((w) => w.exercises)) {
    let hit = false;
    e.log = e.log.flatMap((l) => {
      const k = l.d === old.d ? old.items.findIndex((it) => it.n.toLowerCase() === e.name.toLowerCase() && String(it.r) === String(l.r)) : -1;
      if (k < 0) return [l];
      hit = true;
      const it = byK.get(k);
      return it && next ? [{ d: next.d, w: it.w, r: it.r, ...(it.ws ? { ws: it.ws } : {}), ...extras(it) }] : [];
    });
    if (hit) { e.log.sort(newestFirst); e.last = e.log[0] ?? null; }
  }
  if (next) state.sessions[i] = { ...next, ...(old.min ? { min: old.min } : {}), items: next.items.map(({ k, ...it }) => it) };
  else state.sessions.splice(i, 1);
  state.sessions.sort(newestFirst);
}

/** What the Import box holds: { backup } | { history } | { plan } | { exercises } | null. */
export function parseImport(text: unknown): Import | null {
  const t = String(text || "").trim();
  if (t[0] === "{") {
    try { const o = JSON.parse(t); if (Array.isArray(o?.workouts)) return { backup: normState(o) }; } catch {}
  }
  const history = parseHistory(t);
  if (history) return { history };
  const plan = parsePlan(t);
  if (plan) return { plan };
  const exercises = parseTable(t);
  return exercises.length ? { exercises } : null;
}

/** Carry last/log/step over to re-imported exercises that match by name. */
export function keepHistory(fresh: Exercise[], old: Exercise[]) {
  for (const x of fresh) {
    const o = old.find((o) => o.name.toLowerCase() === x.name.toLowerCase());
    if (o) { x.last = o.last; x.log = o.log; x.step = o.step; x.rest = o.rest; if (!x.machines.length) x.machines = o.machines; }
  }
}

/** Merge a parsed plan: a day whose name already exists is updated and keeps its history. */
export function mergePlan(state: State, plan: PlanDay[]) {
  plan.forEach((p, i) => {
    let hit = state.workouts.find((w) => w.name.toLowerCase() === p.name.toLowerCase());
    if (hit) { keepHistory(p.exercises, hit.exercises); hit.exercises = p.exercises; }
    else state.workouts.push((hit = { id: uid(), name: p.name, exercises: p.exercises }));
    if (i === 0) state.active = hit.id;
  });
}

/**
 * Replace every workout with a plan, keeping history: sessions are untouched and each exercise
 * gets its last/log from one of the same name, preferring the workout of the same name.
 */
export function replacePlan(state: State, plan: PlanDay[]) {
  const old = state.workouts.flatMap((w) => w.exercises.filter((e) => !e.temp));
  state.workouts = plan.map((p) => {
    const same = state.workouts.find((w) => w.name.toLowerCase() === p.name.toLowerCase());
    keepHistory(p.exercises, old);
    if (same) keepHistory(p.exercises, same.exercises);
    return { id: same?.id || uid(), name: p.name, exercises: p.exercises };
  });
  state.active = state.workouts[0]?.id ?? null;
}

/** Every workout as one plan with DAY headings: imports back with Replace all workouts. */
export function planText(state: State) {
  return state.workouts.map((w, i) => "DAY " + (i + 1) + " — " + w.name + "\n" + tableText(w).split("\n").slice(1).join("\n")).join("\n\n");
}

/** One workout as the tab-separated table used in Notes. */
export function tableText(w: Workout) {
  const any = w.exercises.some((e) => !e.temp && e.machines.length);
  const rows = ["Exercise\tWeight\tSets and Reps" + (any ? "\tMachines" : "")];
  for (const e of w.exercises) {
    if (e.temp) continue; // today-only, not part of the plan
    const p = e.tag === "warmup" ? "[WARM-UP] " : e.tag === "optional" ? "[OPTIONAL] " : "";
    rows.push(p + e.name + "\t" + e.weight + "\t" + e.sets + " × " + (e.min === e.max ? e.min : e.min + "-" + e.max) + (e.machines.length ? "\t" + e.machines.join(", ") : ""));
  }
  return rows.join("\n");
}

/** Every finished session as tab-separated text. */
export function historyText(state: State, sessions = state.sessions) {
  const rows = ["Date\tWorkout\tExercise\tWeight\tReps\tMachine\tNote"];
  for (const x of sessions) for (const it of x.items) rows.push([x.d, x.name, it.n, it.w, repsText(it.r, it.ws), it.m || "", notesText(it.notes)].join("\t"));
  return rows.join("\n");
}

/**
 * Run what the Import box holds (from parseImport). mode: "new" adds it, "this" replaces the open workout w,
 * "all" replaces every workout; history is kept in every mode. Returns { error } and changes nothing,
 * or { text } for the toast, plus state when a backup file replaces the whole state.
 */
export function runImport(state: State, w: Workout | null, imp: Import | null, mode: "new" | "this" | "all"): { error: string } | { text: string; state?: State } {
  if (mode === "all") {
    const plan = !imp || "history" in imp ? null
      : "plan" in imp ? imp.plan
      : "exercises" in imp ? [{ name: "Workout 1", exercises: imp.exercises }]
      : imp.backup.workouts.map((x) => ({ name: x.name, exercises: x.exercises }));
    if (!plan) return { error: imp ? "That’s history. Use Add as new workout to add it." : "Nothing to import. Paste your plan with its DAY headings." };
    replacePlan(state, plan);
    return { text: "Replaced with " + plan.length + " workout" + (plan.length === 1 ? "" : "s") + "; history kept" };
  }
  if (!imp) return { error: "Nothing to import. Paste a table with one exercise per line." };
  if ("history" in imp) {
    const n = mergeHistory(state, imp.history);
    return { text: n ? "Imported " + n + " session" + (n === 1 ? "" : "s") : "Those sessions are already here" };
  }
  if ("plan" in imp) mergePlan(state, imp.plan);
  else if ("backup" in imp) {
    if (mode === "this") return { text: "Imported", state: imp.backup };
    for (const x of imp.backup.workouts) { x.id = uid(); state.workouts.push(x); state.active = x.id; }
  } else if (mode === "new") {
    const nw = { id: uid(), name: "Workout " + (state.workouts.length + 1), exercises: imp.exercises };
    state.workouts.push(nw);
    state.active = nw.id;
  } else if (w) { keepHistory(imp.exercises, w.exercises); w.exercises = imp.exercises; }
  return { text: "Imported" };
}
