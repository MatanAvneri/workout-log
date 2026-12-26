// Data model and progression rules. Pure: no DOM, no storage. Checked by logic.test.ts.

// The data, as saved on the phone and in the account. The short field names (d, w, r, ws, m, n) are the
// saved format, kept so existing data and backup files still load: d = date, w = weight, r = reps per set,
// ws = per-set weights, m = machine, n = exercise name.
/** One exercise in one session: weight, reps per set, and per set its own weight (drop sets), machine and notes. */
export interface Result {
  d: string;
  w: string;
  r: number[];
  ws?: (string | null)[];
  m?: string;
  notes?: (string | null)[];
}
export type Tag = "" | "warmup" | "optional";
export interface Exercise {
  id: string;
  name: string;
  tag: Tag;
  weight: string;
  setWeights: (string | null)[]; // the plan's weight per set where it differs (drop sets); null = weight
  step: number;
  sets: number;
  min: number;
  max: number;
  machines: string[];
  rest: number;
  today: (number | null)[];
  todayWs: (string | null)[];
  todayNotes: (string | null)[];
  todayNext: (string | null)[]; // per set, the weight change for next time: "+2.5", "-5" or "55"
  todayW: string | null;
  todayN: number | null;
  todayM: string | null;
  last: Result | null;
  log: Result[];
  temp: boolean;
  skip: boolean;
}
/** started = when the first set of today was logged (ms) */
export interface Workout {
  id: string;
  name: string;
  exercises: Exercise[];
  started?: number | null;
}
export interface SessionItem {
  n: string;
  w: string;
  r: number[];
  ws?: (string | null)[];
  m?: string;
  notes?: (string | null)[];
}
/** min = minutes from the first set to Finish */
export interface Session {
  d: string;
  name: string;
  items: SessionItem[];
  min?: number;
}
export interface State {
  v: 1;
  active: string | null;
  workouts: Workout[];
  sessions: Session[];
}
/** Set lists that carry their own weights: a Result, a SessionItem, or today's sets. */
type SetList = { w: string; r: number[]; ws?: (string | null)[] };

export const uid = () => Math.random().toString(36).slice(2, 9);
const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));
const textOrNull = (value: unknown): string | null =>
  value == null || value === "" ? null : String(value);
/** Per-set weights are stored only when at least one set differs from the exercise weight. */
const withWs = (weights: unknown): { ws?: (string | null)[] } =>
  Array.isArray(weights) && weights.some((weight) => textOrNull(weight) != null)
    ? { ws: weights.map(textOrNull) }
    : {};
/** A one-line text field: tabs and line breaks would break the copied history. */
const oneLine = (value: unknown) =>
  String(value ?? "")
    .replace(/\s+/g, " ")
    .trim();
/** Machine and per-set notes of a saved set list, only when present. */
export const extras = (
  setList: { m?: unknown; notes?: unknown } | null | undefined,
): { m?: string; notes?: (string | null)[] } => {
  const notes = Array.isArray(setList?.notes)
    ? setList.notes.map((note) => oneLine(note) || null)
    : [];
  const machine = oneLine(setList?.m);
  return { ...(machine ? { m: machine } : {}), ...(notes.some(Boolean) ? { notes } : {}) };
};
/** ["", "felt easy"] -> "2: felt easy", the Note column of copied history. */
export const notesText = (notes: (string | null)[] | undefined) =>
  (notes || [])
    .map((note, index) => (note ? index + 1 + ": " + note : ""))
    .filter(Boolean)
    .join(" | ");
/** Machine for today: the one picked, else the one used last time if it is still on the list. "" = none picked. */
export function machineOf(exercise: Exercise): string | null {
  if (exercise.todayM != null) return exercise.todayM || null;
  const lastMachine = exercise.last?.m;
  return lastMachine && exercise.machines.includes(lastMachine) ? lastMachine : null;
}
/** "a, b" or ["a", "b"] -> unique, trimmed names. */
const listOf = (value: unknown) =>
  [
    ...new Set(
      (Array.isArray(value) ? value : String(value ?? "").split(",")).map(oneLine).filter(Boolean),
    ),
  ].slice(0, 8);

// "12, 10 @40, 8 @30": reps, with the weight of any set done at a different weight.
export const repsText = (reps: number[], weights?: (string | null)[]) =>
  reps.map((count, index) => (weights?.[index] ? `${count} @${weights[index]}` : count)).join(", ");
/** For display: every set with its weight, since the weight can change between sessions. */
export const setsText = (reps: number[], weights: (string | null)[] | undefined, weight: string) =>
  reps
    .map((count, index) =>
      weights?.[index] || weight ? `${count} @${weights?.[index] || weight}` : count,
    )
    .join(", ");
/** The sets logged so far today, with any per-set weights lined up to them. */
function logged(exercise: Exercise) {
  const reps: number[] = [],
    weights: (string | null)[] = [],
    notes: (string | null)[] = [];
  exercise.today.forEach((count, index) => {
    if (count == null) return;
    reps.push(count);
    weights.push(exercise.todayWs[index] ?? null);
    notes.push(exercise.todayNotes[index] ?? null);
  });
  return { reps, weights, notes };
}

/** Sets in today's session: the plan's count unless sets were added or removed today. */
export const setCount = (exercise: Exercise) => exercise.todayN ?? exercise.sets;

/** "50" or "50 kg" -> 50. Anything else ("light", "20 / 40") -> null, and is treated as text. */
export function num(weight: unknown): number | null {
  const match = String(weight ?? "")
    .trim()
    .match(/^(\d+(?:\.\d+)?)\s*(?:kg)?$/i);
  return match ? parseFloat(match[1]) : null;
}
export const fmt = (value: number) => String(Math.round(value * 100) / 100);
export const range = (exercise: Exercise) =>
  exercise.min === exercise.max ? String(exercise.min) : exercise.min + "–" + exercise.max;
export function today() {
  const now = new Date(),
    twoDigits = (value: number) => ("0" + value).slice(-2);
  return now.getFullYear() + "-" + twoDigits(now.getMonth() + 1) + "-" + twoDigits(now.getDate());
}

/** Validate and repair one exercise. Every load and import path goes through this. */
export function normEx(raw: any = {}): Exercise {
  let min = clamp(parseInt(raw.min, 10) || 8, 1, 100);
  let max = clamp(parseInt(raw.max, 10) || min, 1, 100);
  if (max < min) [min, max] = [max, min];
  const last =
    raw.last && Array.isArray(raw.last.r) && raw.last.r.length
      ? {
          d: String(raw.last.d || ""),
          w: String(raw.last.w ?? ""),
          r: (raw.last.r as unknown[]).map(Number),
          ...withWs(raw.last.ws),
          ...extras(raw.last),
        }
      : null;
  return {
    id: raw.id || uid(),
    name: String(raw.name || "Exercise"),
    tag: raw.tag === "warmup" || raw.tag === "optional" ? raw.tag : "",
    weight: String(raw.weight ?? ""),
    setWeights: Array.isArray(raw.setWeights)
      ? Array.from(raw.setWeights as unknown[], textOrNull).slice(0, 10)
      : [],
    step: Number(raw.step) > 0 ? Number(raw.step) : 1,
    sets: clamp(parseInt(raw.sets, 10) || 3, 1, 10),
    min,
    max,
    today: Array.isArray(raw.today)
      ? raw.today.map((count: unknown) => (count == null ? null : Number(count)))
      : [],
    todayWs: Array.isArray(raw.todayWs) ? Array.from(raw.todayWs as unknown[], textOrNull) : [], // weight per set when it differs (drop sets); null = the exercise weight
    todayW: raw.todayW == null ? null : String(raw.todayW),
    todayN: raw.todayN == null ? null : clamp(parseInt(raw.todayN, 10) || 1, 1, 10), // set count for this session only
    last,
    log: Array.isArray(raw.log) ? raw.log.slice(0, 20) : [],
    machines: listOf(raw.machines), // optional machine choices, picked per session
    rest: raw.rest == null || raw.rest === "" ? 90 : clamp(parseInt(raw.rest, 10) || 0, 0, 600), // seconds between sets; 0 = no timer
    todayM: raw.todayM == null ? null : oneLine(raw.todayM),
    todayNotes: Array.isArray(raw.todayNotes)
      ? Array.from(raw.todayNotes as unknown[], (note) => (note == null ? null : String(note)))
      : [], // note per set
    todayNext: Array.isArray(raw.todayNext)
      ? Array.from(raw.todayNext as unknown[], textOrNull)
      : [],
    temp: !!raw.temp, // added for today only: dropped when the workout is finished
    skip: !!raw.skip, // skipped today: back in the workout once it is finished
  };
}

/** Validate and repair the whole document. */
export function normState(raw: any): State {
  const workouts: Workout[] = (Array.isArray(raw?.workouts) ? raw.workouts : []).map(
    (workout: any) => ({
      id: workout.id || uid(),
      name: String(workout.name || "Workout"),
      exercises: (Array.isArray(workout.exercises) ? workout.exercises : []).map(normEx),
      started: Number(workout.started) > 0 ? Number(workout.started) : null,
    }),
  );
  const active = workouts.some((workout) => workout.id === raw?.active)
    ? raw.active
    : (workouts[0]?.id ?? null);
  const sessions = (Array.isArray(raw?.sessions) ? raw.sessions : [])
    .filter((session: any) => session && Array.isArray(session.items))
    .map((session: any): Session => ({
      d: String(session.d || ""),
      name: String(session.name || "Workout"),
      ...(Number(session.min) > 0 ? { min: Math.round(Number(session.min)) } : {}),
      items: session.items.map((item: any) => ({
        n: String(item.n || ""),
        w: String(item.w ?? ""),
        r: (Array.isArray(item.r) ? item.r : []).map(Number),
        ...withWs(item.ws),
        ...extras(item),
      })),
    }))
    .slice(0, 400);
  return { v: 1, active, workouts, sessions };
}

/** Close the session in progress: write last/log per exercise and one sessions entry. Returns exercises saved. */
export function finish(state: State, workout: Workout) {
  const date = today(),
    items: SessionItem[] = [],
    min = minutes(workout);
  for (const exercise of workout.exercises) {
    const { reps, weights, notes } = logged(exercise);
    if (reps.length && !exercise.skip) {
      const more = extras({ m: machineOf(exercise), notes });
      exercise.last = {
        d: date,
        w: exercise.todayW ?? exercise.weight,
        r: reps,
        ...withWs(weights),
        ...more,
      };
      exercise.log = [exercise.last, ...exercise.log].slice(0, 20);
      items.push({
        n: exercise.name,
        w: exercise.last.w,
        r: [...reps],
        ...withWs(weights),
        ...more,
      });
    }
    if (!exercise.temp) applyNext(exercise);
    exercise.today = [];
    exercise.todayWs = [];
    exercise.todayW = null;
    exercise.todayN = null;
    exercise.skip = false;
    exercise.todayM = null;
    exercise.todayNotes = [];
    exercise.todayNext = [];
  }
  workout.exercises = workout.exercises.filter((exercise) => !exercise.temp);
  workout.started = null;
  if (items.length)
    state.sessions = [
      { d: date, name: workout.name, ...(min ? { min } : {}), items },
      ...state.sessions,
    ].slice(0, 400);
  return items.length;
}

/** A today-only exercise starts from the history of an exercise with the same name in any workout. */
export function borrowHistory(state: State, exercise: Exercise) {
  const name = exercise.name.trim().toLowerCase();
  const same = state.workouts
    .flatMap((workout) => workout.exercises)
    .find((other) => other !== exercise && !other.temp && other.name.trim().toLowerCase() === name);
  if (!same) return;
  exercise.last = same.last;
  exercise.log = [...same.log];
  if (!exercise.weight) exercise.weight = same.weight;
  if (!exercise.machines.length) exercise.machines = [...same.machines];
}

/** The session to compare with: the last one on today's machine if there is one, else the last one. */
export function lastTime(exercise: Exercise): Result | null {
  const machine = machineOf(exercise);
  return (machine && exercise.log.find((result) => result.m === machine)) || exercise.last;
}

/** Heaviest numeric weight of a set list, counting per-set weights; -Infinity when none is a number. */
export const topWeight = (setList: { w: string; ws?: (string | null)[] }) =>
  Math.max(...[setList.w, ...(setList.ws || [])].map(num).filter((weight) => weight != null));
/** Reps of the sets done at the exercise's own weight. */
const mainReps = (setList: Omit<SetList, "w">) =>
  setList.r.filter((_, index) => !setList.ws?.[index]).reduce((sum, count) => sum + count, 0);

/** What went up today against last time, for the finish summary; null when nothing did. */
export function progress(exercise: Exercise): string | null {
  const { reps, weights } = logged(exercise),
    previous = lastTime(exercise),
    weight = exercise.todayW ?? exercise.weight;
  if (!reps.length || exercise.skip) return null;
  if (!previous) return "First time logged";
  const now = topWeight({ w: weight, ws: weights }),
    best = Math.max(...exercise.log.map(topWeight));
  if (now > best && best > -Infinity) return "Best weight yet: " + fmt(now);
  if (now > topWeight(previous)) return "Up " + fmt(now - topWeight(previous)) + " since last time";
  const moreReps =
    String(weight) === String(previous.w)
      ? mainReps({ r: reps, ws: weights }) - mainReps(previous)
      : 0;
  return moreReps > 0
    ? moreReps + " more rep" + (moreReps === 1 ? "" : "s") + " than last time"
    : null;
}

/** The finish summary, worked out before finish() clears today's sets. */
export function summary(workout: Workout) {
  const done = workout.exercises.filter(
    (exercise) => !exercise.skip && exercise.today.some((count) => count != null),
  );
  return {
    exercises: done.length,
    min: minutes(workout),
    sets: done.reduce(
      (sum, exercise) => sum + exercise.today.filter((count) => count != null).length,
      0,
    ),
    items: done
      .map((exercise) => ({ n: exercise.name, text: progress(exercise) }))
      .filter((item): item is { n: string; text: string } => !!item.text),
    next: workout.exercises
      .filter((exercise) => !exercise.temp && nextWeights(exercise).size)
      .map((exercise) => ({
        n: exercise.name,
        text: [...nextWeights(exercise)]
          .map(([setIndex, weight]) => "Set " + (setIndex + 1) + " → " + weight)
          .join(", "),
      })),
  };
}

/** Sets logged and sets planned in today's session. */
export function tally(workout: Workout | null) {
  const live = workout?.exercises.filter((exercise) => !exercise.skip) || [];
  return {
    done: live.reduce(
      (sum, exercise) => sum + exercise.today.filter((count) => count != null).length,
      0,
    ),
    total: live.reduce((sum, exercise) => sum + setCount(exercise), 0),
  };
}

/**
 * Minutes from the first set logged to now; 0 when unknown.
 * ponytail: over 5 hours reads as a workout left open overnight and is dropped, not guessed at.
 */
export function minutes(workout: Workout, now = Date.now()) {
  const elapsed = workout.started ? Math.max(1, Math.round((now - workout.started) / 60000)) : 0;
  return elapsed <= 300 ? elapsed : 0;
}
/** 52 -> "52 min", 75 -> "1 h 15 min" */
export const duration = (minutes: number) =>
  minutes < 60
    ? minutes + " min"
    : Math.floor(minutes / 60) + " h" + (minutes % 60 ? " " + (minutes % 60) + " min" : "");

/** 95 -> "1:35" */
export const clock = (seconds: number) =>
  Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");

/** Fill a per-set list with nulls up to length entries, so a set can be written. */
export const pad = <T>(list: (T | null)[], length: number) => {
  while (list.length < length) list.push(null);
  return list;
};

/**
 * Record reps for set setIndex of today's session; null clears the set (and its own weight and note).
 * Returns fresh: a set newly logged (start the rest timer), and next: the next empty set, or -1.
 */
export function logRep(
  workout: Workout,
  exercise: Exercise,
  setIndex: number,
  reps: number | null,
  now = Date.now(),
) {
  const total = setCount(exercise),
    fresh = reps != null && exercise.today[setIndex] == null;
  pad(exercise.today, total);
  pad(exercise.todayWs, total);
  const before = setIndex > 0 ? exercise.todayWs[setIndex - 1] : null;
  if (fresh && exercise.todayWs[setIndex] == null)
    exercise.todayWs[setIndex] =
      exercise.setWeights[setIndex] ?? // the plan's weight for this set
      (before !== exercise.setWeights[setIndex - 1] ? before : null); // drop sets: carry on at a weight changed today
  exercise.today[setIndex] = reps;
  if (reps == null) {
    exercise.todayWs[setIndex] = null;
    exercise.todayNotes[setIndex] = null;
    exercise.todayNext[setIndex] = null;
  }
  if (exercise.today.every((count) => count == null)) {
    exercise.today = [];
    exercise.todayWs = [];
    exercise.todayNotes = [];
    exercise.todayNext = [];
    exercise.todayW = null;
  } else if (exercise.todayW == null) exercise.todayW = exercise.weight;
  workout.started = tally(workout).done ? workout.started || now : null; // the workout's clock starts at its first set
  let next = -1;
  if (reps != null) {
    for (let step = 1; step <= total && next < 0; step++) {
      // wraps round
      const candidate = (setIndex + step) % total;
      if (exercise.today[candidate] == null) next = candidate;
    }
  }
  return { fresh, next };
}

/** The Edit exercise sheet's fields, as typed. */
export type ExerciseForm = Record<
  "name" | "tag" | "weight" | "step" | "rest" | "sets" | "min" | "max" | "machines",
  string
> & { setWeights?: string; temp?: boolean };

/**
 * Save the Edit exercise sheet. original is the exercise being edited, or a new one's draft; fields are the form's values.
 * A swap replaces the exercise with id swap for today, in its place; a new one can be for today only (temp).
 */
export function saveExercise(
  state: State,
  workout: Workout,
  original: Exercise,
  fields: ExerciseForm,
  { isNew = false, swap = null }: { isNew?: boolean; swap?: string | null } = {},
) {
  const { temp, setWeights, ...form } = fields; // temp only counts for a new exercise; an edited one stays as it was
  const saved = normEx({
    ...original,
    ...form,
    name: form.name.trim() || "Exercise",
    weight: form.weight.trim(),
  });
  if (setWeights != null)
    saved.setWeights = setWeights.split(",").map((typed) => {
      const text = typed.trim();
      return text === "" ? null : num(text) != null ? fmt(num(text)!) : text;
    });
  tidyPlan(saved);
  if (isNew) {
    saved.temp = !!swap || !!temp;
    if (saved.temp) borrowHistory(state, saved);
  }
  saved.todayN = null; // a new plan count replaces today's
  saved.today = saved.today.slice(0, saved.sets);
  saved.todayWs = saved.todayWs.slice(0, saved.sets);
  saved.todayNext = saved.todayNext.slice(0, saved.sets);
  const swapped = swap && workout.exercises.find((exercise) => exercise.id === swap);
  if (swapped) {
    swapped.skip = true;
    workout.exercises.splice(workout.exercises.indexOf(swapped) + 1, 0, saved);
  } else if (isNew) workout.exercises.push(saved);
  else workout.exercises[workout.exercises.indexOf(original)] = saved;
  return saved;
}

/** Add a set to today's session, or remove a set (its reps and weight go with it). */
export function addSet(exercise: Exercise) {
  exercise.todayN = Math.min(10, setCount(exercise) + 1);
}
export function removeSet(exercise: Exercise, setIndex: number) {
  if (setCount(exercise) <= 1) return;
  exercise.today.splice(setIndex, 1);
  exercise.todayWs.splice(setIndex, 1);
  exercise.todayNotes.splice(setIndex, 1);
  exercise.todayNext.splice(setIndex, 1);
  exercise.todayN = setCount(exercise) - 1;
  if (exercise.today.every((count) => count == null)) {
    exercise.today = [];
    exercise.todayWs = [];
    exercise.todayNotes = [];
    exercise.todayNext = [];
    exercise.todayW = null;
  }
}

/**
 * Progression advice for one exercise, or null. Uses today's reps once every set is logged,
 * otherwise the last finished session. Returns { tone: "" | "up" | "low", text, to? } where
 * `to` is the weight a one-tap button should set.
 */
export function hint(
  exercise: Exercise,
): { tone: "" | "up" | "low"; text: string; to?: string } | null {
  if (exercise.tag === "warmup") return null;
  const done = logged(exercise);
  let source: (SetList & { m?: string }) | null, lead: string;
  if (done.reps.length >= setCount(exercise)) {
    source = { r: done.reps, ws: done.weights, w: exercise.todayW ?? exercise.weight };
    lead = "Today";
  } else if ((source = lastTime(exercise)))
    lead = "Last time" + (source.m ? " on " + source.m : "");
  else return null;

  const line = lead + ": " + setsText(source.r, source.ws, source.w) + ".";
  if (String(source.w) !== String(exercise.weight))
    return { tone: "", text: line + " Now set to " + exercise.weight + "." };

  // sets done at a different weight (drop sets) don't count towards progression
  const main = source.r.filter((_, index) => !source.ws?.[index]);
  if (!main.length) return { tone: "", text: line };
  const weight = num(source.w);
  if (main.every((count) => count >= exercise.max)) {
    if (weight == null)
      return { tone: "up", text: line + " Top of the range on every set, so add weight." };
    const to = fmt(weight + exercise.step);
    return {
      tone: "up",
      text: line + " Top of the range on every set, so go up to " + to + ".",
      to,
    };
  }
  if (main.every((count) => count < exercise.min)) {
    if (weight == null || weight - exercise.step <= 0)
      return {
        tone: "low",
        text: line + " Under " + exercise.min + " on every set, so take some weight off.",
      };
    const to = fmt(weight - exercise.step);
    return {
      tone: "low",
      text: line + " Under " + exercise.min + " on every set, so drop to " + to + ".",
      to,
    };
  }
  if (main.some((count) => count < exercise.min))
    return {
      tone: "low",
      text: line + " Stay at this weight until every set reaches " + exercise.min + ".",
    };
  const need = main.reduce((sum, count) => sum + Math.max(0, exercise.max - count), 0);
  return {
    tone: "",
    text:
      line +
      " Stay at this weight; " +
      need +
      " more rep" +
      (need === 1 ? "" : "s") +
      " tops out every set.",
  };
}

/**
 * What to do when the account's copy is read: "push" this phone's data, "pull" the account's,
 * "ask" which to keep, or "none". at = last change on this phone, seen = the account copy's time
 * when they last matched, remote = that copy's time now (null when the account has none yet).
 * ponytail: whole-document, newest wins when both changed; merge per session if two phones log at once.
 */
export function syncAction({
  remote,
  at,
  seen,
  sameAccount,
  localEmpty,
}: {
  remote: number | null;
  at: number;
  seen: number;
  sameAccount: boolean;
  localEmpty: boolean;
}): "push" | "pull" | "ask" | "none" {
  if (remote == null) return localEmpty ? "none" : "push";
  if (!sameAccount) return localEmpty ? "pull" : "ask"; // first sync on this phone with this account
  const remoteNew = remote > seen,
    localNew = at > seen;
  if (remoteNew && localNew) return remote > at ? "pull" : "push";
  return remoteNew ? "pull" : localNew ? "push" : "none";
}

/** Dated copies past the newest `keep` (ids sort by date), to delete. */
export const oldBackups = (ids: string[], keep = 30) => [...ids].sort().reverse().slice(keep);

/** The weight set setIndex is planned at: its own plan weight, or the exercise's. */
export const planWeightOf = (exercise: Exercise, setIndex: number) =>
  exercise.setWeights[setIndex] ?? exercise.weight;

/**
 * The new plan weight of each set given a change for next time: "+2.5" or "-5" changes the weight the set
 * was done at today, "55" sets it. Changes that can't be worked out (a text weight like "light") are left out.
 */
export function nextWeights(exercise: Exercise) {
  const weights = new Map<number, string>();
  exercise.todayNext.forEach((typed, setIndex) => {
    if (setIndex >= exercise.sets || !typed?.trim()) return;
    const text = typed.trim().replace("−", "-"),
      change = text.match(/^([+-])\s*(\d+(?:[.,]\d+)?)/),
      base = num(exercise.todayWs[setIndex] ?? planWeightOf(exercise, setIndex));
    const weight = change
      ? base == null
        ? null
        : base + (change[1] === "-" ? -1 : 1) * Number(change[2].replace(",", "."))
      : num(text);
    if (weight != null && weight >= 0) weights.set(setIndex, fmt(weight));
  });
  return weights;
}

/** Put today's changes for next time into the plan. */
function applyNext(exercise: Exercise) {
  const changes = nextWeights(exercise);
  if (!changes.size) return;
  exercise.setWeights = Array.from(
    { length: exercise.sets },
    (_, setIndex) => changes.get(setIndex) ?? exercise.setWeights[setIndex] ?? null,
  );
  tidyPlan(exercise);
}

/** Keep only the plan weights that differ from the exercise's; when every set has the same one, it becomes the exercise's weight. */
function tidyPlan(exercise: Exercise) {
  const weights = Array.from({ length: exercise.sets }, (_, setIndex) =>
    planWeightOf(exercise, setIndex),
  );
  if (weights.every((weight) => weight === weights[0])) exercise.weight = weights[0];
  exercise.setWeights = weights.map((weight) => (weight === exercise.weight ? null : weight));
  while (exercise.setWeights.length && exercise.setWeights.at(-1) == null)
    exercise.setWeights.pop();
}
