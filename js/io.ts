// Import and export as text. Pure: no DOM, no storage. Checked by logic.test.ts.
import { normEx, normState, uid, repsText, extras, notesText } from "./model";
import type { State, Workout, Exercise, Session, SessionItem } from "./model";

/** A workout as read from a plan: its name and exercises. */
export type PlanDay = { name: string; exercises: Exercise[] };
/** What the Import box holds. */
export type Import =
  | { backup: State }
  | { history: Session[] }
  | { plan: PlanDay[] }
  | { exercises: Exercise[] };
/** The Edit session sheet: one session as plain strings; source remembers which saved item a row came from. */
export type SessionForm = {
  date: string;
  name: string;
  items: {
    source: number;
    exercise: string;
    weight: string;
    reps: string;
    machine: string;
    notes: string;
  }[];
};
type EditedSession = { d: string; name: string; items: (SessionItem & { source: number })[] };

const newestFirst = (first: { d: string }, second: { d: string }) =>
  first.d < second.d ? 1 : first.d > second.d ? -1 : 0;
const sameName = (first: string, second: string) => first.toLowerCase() === second.toLowerCase();

// "12, 10, 6 @40" -> { reps: [12, 10, 6], weights: [null, null, "40"] }; reps is empty if nothing reads as reps.
export function parseReps(text: unknown) {
  const reps: number[] = [],
    weights: (string | null)[] = [];
  for (const part of String(text || "").split(",")) {
    const match = part.trim().match(/^(\d+)(?:\s*@\s*(.+))?$/); // "6 @40" = 6 reps at its own weight
    if (match) {
      reps.push(+match[1]);
      weights.push(match[2]?.trim() || null);
    }
  }
  return { reps, weights };
}
/** "2: felt easy | 3: grip" -> a note per set, for setCount sets. */
export function parseNotes(text: unknown, setCount: number) {
  const notes: (string | null)[] = Array(setCount).fill(null);
  for (const part of String(text || "").split("|")) {
    const match = part.trim().match(/^(\d+):\s*(.+)$/);
    if (match && +match[1] >= 1 && +match[1] <= setCount) notes[+match[1] - 1] = match[2];
  }
  return notes;
}

/** One exercise per line: `Name<TAB>Weight<TAB>3 × 10-12<TAB>Machine, Machine`, optional [WARM-UP] / [OPTIONAL] prefix and machines column. */
export function parseTable(text: unknown) {
  const exercises: Exercise[] = [];
  for (let line of String(text || "").split(/\r?\n/)) {
    line = line.replace(/[‘’'`]{3}/g, "").trim();
    if (!line || /^exercise\b/i.test(line)) continue;
    let machines = "";
    const columns = line.split(/\t+|\s*\|\s*/),
      setsAndReps = /\d+\s*[×xX*]\s*\d+/;
    if (
      columns.length >= 4 &&
      setsAndReps.test(columns.at(-2) ?? "") &&
      !setsAndReps.test(columns.at(-1) ?? "")
    ) {
      machines = columns.pop() ?? ""; // a column after the reps lists machines
      line = columns.join("\t");
    }
    const scheme = line.match(
      /(\d+)\s*[×xX*]\s*(\d+)(?:\s*[-–—]\s*(\d+))?(?:\s*(?:per|each)\s+\w+)?\s*$/,
    );
    let sets = 3,
      min = 8,
      max = 12,
      nameAndWeight = line;
    if (scheme) {
      sets = +scheme[1];
      min = +scheme[2];
      max = scheme[3] ? +scheme[3] : +scheme[2];
      nameAndWeight = line.slice(0, scheme.index).trim();
    }
    const parts = nameAndWeight
      .split(/\t+|\s{2,}|\s*\|\s*/)
      .map((part) => part.trim())
      .filter(Boolean);
    let name = parts[0] || "",
      weight = parts.slice(1).join(" ");
    if (parts.length < 2) {
      const split = nameAndWeight.match(/^(.*?[A-Za-z)\]])\s+(\d.*|light|bodyweight|bw)$/i);
      if (split) {
        name = split[1];
        weight = split[2];
      } else if (!scheme) continue;
    }
    let tag = "";
    const prefix = name.match(/^\[([^\]]+)\]\s*/);
    if (prefix) {
      tag = /warm/i.test(prefix[1]) ? "warmup" : /opt/i.test(prefix[1]) ? "optional" : "";
      name = name.slice(prefix[0].length);
    }
    if (name) exercises.push(normEx({ name, tag, weight, sets, min, max, machines }));
  }
  return exercises;
}

/** A whole plan with `DAY 1 — NAME (…)` headings -> [{ name, exercises }], or null if there are none. */
export function parsePlan(text: unknown): PlanDay[] | null {
  const days: { name: string; lines: string[] }[] = [],
    seen: Record<string, number> = {};
  let current: { name: string; lines: string[] } | null = null;
  for (const line of String(text || "").split(/\r?\n/)) {
    const heading = line.match(/^\s*day\s*\d+\s*[—–:-]+\s*(.+)$/i);
    if (!heading) {
      current?.lines.push(line);
      continue;
    }
    let name = heading[1].split("(")[0].trim();
    if (name === name.toUpperCase()) {
      // "PUSH DAY" -> "Push Day"
      name = name
        .toLowerCase()
        .replace(
          /(^|[\s/&-])([a-z])/g,
          (_, before: string, letter: string) => before + letter.toUpperCase(),
        );
    }
    name ||= "Day " + (days.length + 1);
    const key = name.toLowerCase();
    seen[key] = (seen[key] || 0) + 1;
    if (seen[key] > 1) name += " " + seen[key];
    days.push((current = { name, lines: [] }));
  }
  const plan = days
    .map((day) => ({ name: day.name, exercises: parseTable(day.lines.join("\n")) }))
    .filter((day) => day.exercises.length);
  return plan.length ? plan : null;
}

/** The text from "Copy all history" (Date, Workout, Exercise, Weight, Reps) -> sessions, or null if there are no such rows. */
export function parseHistory(text: unknown): Session[] | null {
  const byDayAndWorkout = new Map<string, Session>(); // ponytail: two sessions of the same workout on one day merge into one; add a session id column if that matters
  for (const line of String(text || "").split(/\r?\n/)) {
    const [date, workout, exercise, weight, repsColumn, machine, note] = line
      .split("\t")
      .map((cell) => cell.trim());
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date || "") || !exercise || !repsColumn) continue; // also skips the header row
    const { reps, weights } = parseReps(repsColumn);
    if (!reps.length) continue;
    const key = date + "\t" + workout;
    if (!byDayAndWorkout.has(key))
      byDayAndWorkout.set(key, { d: date, name: workout || "Workout", items: [] });
    const notes = parseNotes(note, reps.length);
    byDayAndWorkout.get(key)!.items.push({
      n: exercise,
      w: weight || "",
      r: reps,
      ...(weights.some(Boolean) ? { ws: weights } : {}),
      ...extras({ m: machine, notes }),
    });
  }
  return byDayAndWorkout.size ? [...byDayAndWorkout.values()] : null;
}

/**
 * Add imported sessions. One that is already here (same date and workout) is skipped, so importing
 * your own export twice changes nothing. Matching exercises get the entry in their log, so
 * "Last time" works again. Returns how many sessions were added.
 */
export function mergeHistory(state: State, sessions: Session[]) {
  const keyOf = (session: Session) => session.d + "\t" + session.name.toLowerCase();
  const have = new Set(state.sessions.map(keyOf));
  const added = sessions.filter((session) => !have.has(keyOf(session)));
  for (const session of added) {
    const workout = state.workouts.find((workout) => sameName(workout.name, session.name));
    for (const item of session.items) {
      const exercise = workout?.exercises.find((exercise) => sameName(exercise.name, item.n));
      if (!exercise) continue;
      exercise.log = [
        ...exercise.log,
        {
          d: session.d,
          w: item.w,
          r: item.r,
          ...(item.ws ? { ws: item.ws } : {}),
          ...extras(item),
        },
      ]
        .sort(newestFirst)
        .slice(0, 20);
      exercise.last = exercise.log[0];
    }
  }
  state.sessions = [...state.sessions, ...added].sort(newestFirst).slice(0, 400);
  return added.length;
}

/** One session as plain strings for the edit sheet; source remembers which saved item a row came from. */
export function sessionForm(session: Session): SessionForm {
  return {
    date: session.d,
    name: session.name,
    items: session.items.map((item, source) => ({
      source,
      exercise: item.n,
      weight: item.w,
      reps: repsText(item.r, item.ws),
      machine: item.m || "",
      notes: notesText(item.notes),
    })),
  };
}

/** The edit sheet back to a session, or { error } naming the first row whose reps don't read. */
export function sessionFrom(form: SessionForm): EditedSession | { error: string } {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(form.date)) return { error: "Pick a date for this session." };
  const items: EditedSession["items"] = [];
  for (const row of form.items) {
    const { reps, weights } = parseReps(row.reps);
    if (!reps.length)
      return {
        error: "Write the reps for " + (row.exercise || "each exercise") + " like 12, 10, 8.",
      };
    items.push({
      source: row.source,
      n: row.exercise.trim() || "Exercise",
      w: row.weight.trim(),
      r: reps,
      ...(weights.some(Boolean) ? { ws: weights } : {}),
      ...extras({ m: row.machine, notes: parseNotes(row.notes, reps.length) }),
    });
  }
  if (!items.length)
    return { error: "A session needs at least one exercise. Delete the session instead." };
  return { d: form.date, name: form.name.trim() || "Workout", items };
}

/**
 * Save an edited session at sessionIndex, or delete it when next is null. Exercise logs that came from
 * this session (same date, exercise name and reps) follow the edit, so "Last time" stays right.
 */
export function replaceSession(state: State, sessionIndex: number, next: EditedSession | null) {
  const old = state.sessions[sessionIndex];
  if (!old) return;
  const bySource = new Map((next?.items || []).map((item) => [item.source, item]));
  for (const exercise of state.workouts.flatMap((workout) => workout.exercises)) {
    let changed = false;
    exercise.log = exercise.log.flatMap((result) => {
      const source =
        result.d === old.d
          ? old.items.findIndex(
              (item) => sameName(item.n, exercise.name) && String(item.r) === String(result.r),
            )
          : -1;
      if (source < 0) return [result];
      changed = true;
      const item = bySource.get(source);
      return item && next
        ? [
            {
              d: next.d,
              w: item.w,
              r: item.r,
              ...(item.ws ? { ws: item.ws } : {}),
              ...extras(item),
            },
          ]
        : [];
    });
    if (changed) {
      exercise.log.sort(newestFirst);
      exercise.last = exercise.log[0] ?? null;
    }
  }
  if (next)
    state.sessions[sessionIndex] = {
      ...next,
      ...(old.min ? { min: old.min } : {}),
      items: next.items.map(({ source: _source, ...item }) => item),
    };
  else state.sessions.splice(sessionIndex, 1);
  state.sessions.sort(newestFirst);
}

/** What the Import box holds: { backup } | { history } | { plan } | { exercises } | null. */
export function parseImport(text: unknown): Import | null {
  const trimmed = String(text || "").trim();
  if (trimmed[0] === "{") {
    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed?.workouts)) return { backup: normState(parsed) };
    } catch {}
  }
  const history = parseHistory(trimmed);
  if (history) return { history };
  const plan = parsePlan(trimmed);
  if (plan) return { plan };
  const exercises = parseTable(trimmed);
  return exercises.length ? { exercises } : null;
}

/** Carry last/log/step over to re-imported exercises that match by name. */
export function keepHistory(imported: Exercise[], old: Exercise[]) {
  for (const exercise of imported) {
    const match = old.find((previous) => sameName(previous.name, exercise.name));
    if (!match) continue;
    exercise.last = match.last;
    exercise.log = match.log;
    exercise.step = match.step;
    exercise.rest = match.rest;
    if (!exercise.machines.length) exercise.machines = match.machines;
  }
}

/** Merge a parsed plan: a day whose name already exists is updated and keeps its history. */
export function mergePlan(state: State, plan: PlanDay[]) {
  plan.forEach((day, dayIndex) => {
    let workout = state.workouts.find((workout) => sameName(workout.name, day.name));
    if (workout) {
      keepHistory(day.exercises, workout.exercises);
      workout.exercises = day.exercises;
    } else state.workouts.push((workout = { id: uid(), name: day.name, exercises: day.exercises }));
    if (dayIndex === 0) state.active = workout.id;
  });
}

/**
 * Replace every workout with a plan, keeping history: sessions are untouched and each exercise
 * gets its last/log from one of the same name, preferring the workout of the same name.
 */
export function replacePlan(state: State, plan: PlanDay[]) {
  const old = state.workouts.flatMap((workout) =>
    workout.exercises.filter((exercise) => !exercise.temp),
  );
  state.workouts = plan.map((day) => {
    const same = state.workouts.find((workout) => sameName(workout.name, day.name));
    keepHistory(day.exercises, old);
    if (same) keepHistory(day.exercises, same.exercises);
    return { id: same?.id || uid(), name: day.name, exercises: day.exercises };
  });
  state.active = state.workouts[0]?.id ?? null;
}

/** Every workout as one plan with DAY headings: imports back with Replace all workouts. */
export function planText(state: State) {
  return state.workouts
    .map(
      (workout, index) =>
        "DAY " +
        (index + 1) +
        " — " +
        workout.name +
        "\n" +
        tableText(workout).split("\n").slice(1).join("\n"),
    )
    .join("\n\n");
}

/** One workout as the tab-separated table used in Notes. */
export function tableText(workout: Workout) {
  const hasMachines = workout.exercises.some(
    (exercise) => !exercise.temp && exercise.machines.length,
  );
  const rows = ["Exercise\tWeight\tSets and Reps" + (hasMachines ? "\tMachines" : "")];
  for (const exercise of workout.exercises) {
    if (exercise.temp) continue; // today-only, not part of the plan
    const prefix =
      exercise.tag === "warmup" ? "[WARM-UP] " : exercise.tag === "optional" ? "[OPTIONAL] " : "";
    const repRange =
      exercise.min === exercise.max ? exercise.min : exercise.min + "-" + exercise.max;
    rows.push(
      prefix +
        exercise.name +
        "\t" +
        exercise.weight +
        "\t" +
        exercise.sets +
        " × " +
        repRange +
        (exercise.machines.length ? "\t" + exercise.machines.join(", ") : ""),
    );
  }
  return rows.join("\n");
}

/** Every finished session as tab-separated text. */
export function historyText(state: State, sessions = state.sessions) {
  const rows = ["Date\tWorkout\tExercise\tWeight\tReps\tMachine\tNote"];
  for (const session of sessions) {
    for (const item of session.items) {
      rows.push(
        [
          session.d,
          session.name,
          item.n,
          item.w,
          repsText(item.r, item.ws),
          item.m || "",
          notesText(item.notes),
        ].join("\t"),
      );
    }
  }
  return rows.join("\n");
}

/**
 * Run what the Import box holds (from parseImport). mode: "new" adds it, "this" replaces the open workout,
 * "all" replaces every workout; history is kept in every mode. Returns { error } and changes nothing,
 * or { text } for the toast, plus state when a backup file replaces the whole state.
 */
export function runImport(
  state: State,
  workout: Workout | null,
  imported: Import | null,
  mode: "new" | "this" | "all",
): { error: string } | { text: string; state?: State } {
  if (mode === "all") {
    const plan =
      !imported || "history" in imported
        ? null
        : "plan" in imported
          ? imported.plan
          : "exercises" in imported
            ? [{ name: "Workout 1", exercises: imported.exercises }]
            : imported.backup.workouts.map((backupWorkout) => ({
                name: backupWorkout.name,
                exercises: backupWorkout.exercises,
              }));
    if (!plan)
      return {
        error: imported
          ? "That’s history. Use Add as new workout to add it."
          : "Nothing to import. Paste your plan with its DAY headings.",
      };
    replacePlan(state, plan);
    return {
      text:
        "Replaced with " +
        plan.length +
        " workout" +
        (plan.length === 1 ? "" : "s") +
        "; history kept",
    };
  }
  if (!imported) return { error: "Nothing to import. Paste a table with one exercise per line." };
  if ("history" in imported) {
    const added = mergeHistory(state, imported.history);
    return {
      text: added
        ? "Imported " + added + " session" + (added === 1 ? "" : "s")
        : "Those sessions are already here",
    };
  }
  if ("plan" in imported) mergePlan(state, imported.plan);
  else if ("backup" in imported) {
    if (mode === "this") return { text: "Imported", state: imported.backup };
    for (const backupWorkout of imported.backup.workouts) {
      backupWorkout.id = uid();
      state.workouts.push(backupWorkout);
      state.active = backupWorkout.id;
    }
  } else if (mode === "new") {
    const added = {
      id: uid(),
      name: "Workout " + (state.workouts.length + 1),
      exercises: imported.exercises,
    };
    state.workouts.push(added);
    state.active = added.id;
  } else if (workout) {
    keepHistory(imported.exercises, workout.exercises);
    workout.exercises = imported.exercises;
  }
  return { text: "Imported" };
}
