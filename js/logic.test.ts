// Logic checks: npm test
import assert from "node:assert/strict";
import { test } from "vitest";
import {
  num,
  normEx,
  normState,
  hint,
  logRep,
  saveExercise,
  finish,
  setCount,
  addSet,
  removeSet,
  borrowHistory,
  machineOf,
  syncAction,
  oldBackups,
  setsText,
  progress,
  summary,
  tally,
  clock,
  lastTime,
  minutes,
  duration,
  nextWeights,
} from "./model";
import {
  parseTable,
  parsePlan,
  parseImport,
  mergePlan,
  keepHistory,
  tableText,
  replacePlan,
  planText,
  sessionForm,
  sessionFrom,
  replaceSession,
  historyText,
  parseHistory,
  mergeHistory,
  runImport,
} from "./io";
import type { PlanDay } from "./io";
import type { State } from "./model";

const exerciseWith = (overrides: object) =>
  normEx({ weight: "50", sets: 3, min: 8, max: 12, ...overrides });
const state0 = () => normState({ sessions: [{ d: "x", items: null }] });

test("progression, drop sets, history round trip, import formats, finish", () => {
  assert.equal(num("50 kg"), 50);
  assert.equal(num("20 / 40"), null);

  // progression rules
  assert.equal(hint(exerciseWith({})), null);
  assert.equal(hint(exerciseWith({ tag: "warmup", today: [12, 12, 12] })), null);
  assert.equal(hint(exerciseWith({ today: [12, 12, 13] }))!.to, "51");
  assert.equal(hint(exerciseWith({ today: [7, 6, 5], step: 2.5 }))!.to, "47.5");
  assert.match(hint(exerciseWith({ today: [10, 9, 7] }))!.text, /until every set reaches 8/);
  assert.match(hint(exerciseWith({ today: [12, 11, 10] }))!.text, /3 more reps/);
  assert.match(
    hint(exerciseWith({ last: { d: "2026-01-01", w: "45", r: [12, 12, 12] } }))!.text,
    /Now set to 50/,
  );
  assert.equal(hint(exerciseWith({ weight: "light", today: [12, 12, 12] }))!.to, undefined);

  // drop sets: a set done at its own weight is recorded, and ignored by the progression rule
  const drop = exerciseWith({ today: [12, 12, 6], todayWs: [null, null, "40"] });
  assert.equal(hint(drop)!.to, "51");
  assert.match(hint(drop)!.text, /12 @50, 12 @50, 6 @40\./);
  const dropState = normState({ workouts: [{ id: "w", name: "Heavy", exercises: [drop] }] });
  finish(dropState, dropState.workouts[0]);
  assert.deepEqual(dropState.sessions[0].items[0].ws, [null, null, "40"]);
  assert.deepEqual(dropState.workouts[0].exercises[0].todayWs, []);
  assert.deepEqual(
    normState(JSON.parse(JSON.stringify(dropState))).workouts[0].exercises[0].last!.ws,
    [null, null, "40"],
  );
  assert.equal(state0().sessions.length, 0);

  // history round trip: exported text imports back as the same sessions, once
  const exported = historyText(dropState);
  assert.deepEqual(parseHistory(exported), dropState.sessions);
  assert.ok("history" in parseImport(exported)!);
  assert.equal(parseHistory("Bench Press\t50\t3 × 8-12"), null);
  assert.equal(mergeHistory(dropState, parseHistory(exported)!), 0);
  const fresh = normState({
    workouts: [{ id: "w", name: "Heavy", exercises: [exerciseWith({ name: "Exercise" })] }],
  });
  const older = exported.replace(/\d{4}-\d{2}-\d{2}/g, "2020-01-02");
  assert.equal(mergeHistory(fresh, [...parseHistory(older)!, ...parseHistory(exported)!]), 2);
  assert.deepEqual(
    fresh.sessions.map((item) => item.d),
    [dropState.sessions[0].d, "2020-01-02"],
  );
  assert.deepEqual(fresh.workouts[0].exercises[0].last, {
    d: dropState.sessions[0].d,
    w: "50",
    r: [12, 12, 6],
    ws: [null, null, "40"],
  });
  assert.equal(fresh.workouts[0].exercises[0].log.length, 2);

  // import formats
  const [first, second] = parseTable(
    "Exercise\tWeight\tSets and Reps\n[WARM-UP] Band Pull-Apart\tlight\t2 × 12-15\nBench Press\t50\t3 x 10",
  );
  assert.deepEqual(
    [first.name, first.tag, first.weight, first.sets, first.min, first.max],
    ["Band Pull-Apart", "warmup", "light", 2, 12, 15],
  );
  assert.deepEqual(
    [second.name, second.weight, second.min, second.max],
    ["Bench Press", "50", 10, 10],
  );
  const plan = parsePlan(
    "DAY 1 — HEAVY (notes)\nPush-up\tbodyweight\t3 × 8-12\nDAY 2 — LIGHT\nRow\t40\t3 × 8-12",
  );
  assert.deepEqual(
    plan!.map((day) => day.name),
    ["Heavy", "Light"],
  );
  assert.ok("backup" in parseImport('{"workouts":[]}')!);
  assert.equal(parseImport("nothing here"), null);

  // finish, then re-import keeps history; export round-trips
  const state = normState({
    workouts: [
      {
        id: "w",
        name: "Heavy",
        exercises: [exerciseWith({ name: "Push-up", today: [10, null, 9] })],
      },
    ],
  });
  assert.equal(finish(state, state.workouts[0]), 1);
  assert.deepEqual(state.sessions[0].items[0].r, [10, 9]);
  assert.equal(state.sessions[0].items[0].ws, undefined);
  assert.deepEqual(state.workouts[0].exercises[0].today, []);
  mergePlan(state, plan!);
  assert.equal(state.workouts.length, 2);
  assert.deepEqual(state.workouts[0].exercises[0].last!.r, [10, 9]);
  assert.equal(parseTable(tableText(state.workouts[0]))[0].name, "Push-up");
});

test("copying one session gives the header plus that session's rows, and imports back", () => {
  const state = normState({
    v: 1,
    workouts: [],
    sessions: [
      {
        d: "2026-03-06",
        name: "Heavy",
        items: [{ n: "Row", w: "40", r: [12, 10, 8], ws: [null, null, "30"] }],
      },
      { d: "2026-03-04", name: "Light", items: [{ n: "Push-up", w: "", r: [15] }] },
    ],
  });
  const one = historyText(state, [state.sessions[0]]);
  assert.equal(one.split("\n").length, 2);
  assert.match(one, /12, 10, 8 @30/);
  assert.equal(parseHistory(one)!.length, 1);
});

test("adding and removing sets changes today's session only", () => {
  const exercise = normEx({ name: "Row", weight: "40", sets: 3, min: 8, max: 12 });
  addSet(exercise);
  assert.equal(setCount(exercise), 4);
  exercise.today = [12, 12, 12, 12];
  assert.match(hint(exercise)!.text, /go up to 41/); // all four sets count before advice switches to today
  removeSet(exercise, 1);
  assert.deepEqual(exercise.today, [12, 12, 12]);
  assert.equal(setCount(exercise), 3);
  removeSet(exercise, 0);
  removeSet(exercise, 0);
  removeSet(exercise, 0); // never below one set
  assert.equal(setCount(exercise), 1);
  const state = normState({
    v: 1,
    workouts: [{ name: "Heavy", exercises: [exercise] }],
    sessions: [],
  });
  const saved = state.workouts[0].exercises[0];
  assert.equal(saved.todayN, 1);
  finish(state, state.workouts[0]);
  assert.equal(saved.todayN, null);
  assert.equal(setCount(saved), 3);
});

test("today-only and skipped exercises last until the workout is finished", () => {
  const state = normState({
    v: 1,
    workouts: [
      {
        name: "Heavy",
        exercises: [{ name: "Row", weight: "40", sets: 2, min: 8, max: 12, today: [10, 10] }],
      },
      {
        name: "Light",
        exercises: [
          {
            name: "Push-up",
            weight: "",
            sets: 2,
            min: 10,
            max: 15,
            last: { d: "2026-03-01", w: "", r: [12, 12] },
          },
        ],
      },
    ],
    sessions: [],
  });
  const workout = state.workouts[0],
    row = workout.exercises[0];
  row.skip = true; // skipped after logging: not saved
  const substitute = normEx({
    name: "push-up ",
    sets: 2,
    min: 10,
    max: 15,
    temp: true,
    today: [14, 13],
  });
  borrowHistory(state, substitute);
  assert.deepEqual(substitute.last!.r, [12, 12]);
  workout.exercises.push(substitute);
  assert.ok(!tableText(workout).includes("push-up"));
  assert.equal(finish(state, workout), 1);
  assert.deepEqual(
    state.sessions[0].items.map((item) => item.n),
    ["push-up "],
  );
  assert.equal(workout.exercises.length, 1);
  assert.equal(row.skip, false);
  assert.deepEqual(row.today, []);
});

test("machines and notes: saved with the session, round-trip through copied history, hint follows the machine", () => {
  const state = normState({
    v: 1,
    workouts: [
      {
        name: "Heavy",
        exercises: [
          { name: "Row", weight: "40", sets: 2, min: 8, max: 12, machines: "Cable, Seated ,Cable" },
        ],
      },
    ],
    sessions: [],
  });
  const workout = state.workouts[0],
    exercise = workout.exercises[0];
  assert.deepEqual(exercise.machines, ["Cable", "Seated"]);
  assert.equal(machineOf(exercise), null);
  exercise.todayM = "Seated";
  exercise.todayNotes = [null, "seat\tat 4\n"];
  exercise.today = [12, 12];
  finish(state, workout);
  assert.deepEqual([exercise.last!.m, exercise.last!.notes], ["Seated", [null, "seat at 4"]]);
  assert.equal(machineOf(exercise), "Seated"); // last machine is the default next time
  exercise.todayM = "Cable";
  exercise.today = [9, 9];
  finish(state, workout);
  exercise.todayM = "Seated";
  assert.match(hint(exercise)!.text, /^Last time on Seated: 12 @\d+, 12 @/);
  const text = historyText(state);
  assert.match(text.split("\n")[0], /Machine\tNote$/);
  const back = parseHistory(text); // same day + workout: both sessions come back as one
  assert.match(text, /\tSeated\t2: seat at 4$/m);
  assert.deepEqual([back![0].items[1].m, back![0].items[1].notes], ["Seated", [null, "seat at 4"]]);
  assert.deepEqual(normState(JSON.parse(JSON.stringify(state))).sessions[1].items[0].notes, [
    null,
    "seat at 4",
  ]);
});

test("machines import from a column after the reps and survive Copy table", () => {
  const tableRows = parseTable(
    "Row\t40\t3 × 8-12\tCable, Seated row\nSquat | 60 | 3 × 6-8 | Rack\nCurl\t10\t2 × 12-15\nLunge\t20\t3 × 10 per leg\tSmith",
  );
  assert.deepEqual(
    tableRows.map((exercise) => exercise.machines),
    [["Cable", "Seated row"], ["Rack"], [], ["Smith"]],
  );
  assert.deepEqual(
    [tableRows[0].weight, tableRows[0].sets, tableRows[0].max, tableRows[3].max],
    ["40", 3, 12, 10],
  );
  const again = parseTable(tableText({ id: "w", name: "A", exercises: tableRows }));
  assert.deepEqual(
    again.map((exercise) => [exercise.name, exercise.machines.join(",")]),
    tableRows.map((exercise) => [exercise.name, exercise.machines.join(",")]),
  );
  const old = [normEx({ name: "Curl", machines: "Cable" })];
  keepHistory(tableRows, old);
  assert.deepEqual(tableRows[2].machines, ["Cable"]); // kept when the import lists none
});

test("Copy all workouts -> Replace all workouts: same workouts back, history kept", () => {
  const state = normState({
    v: 1,
    workouts: [
      {
        id: "a",
        name: "Upper A",
        exercises: [
          {
            name: "Row",
            weight: "40",
            sets: 3,
            min: 8,
            max: 12,
            machines: "Cable",
            last: { d: "2026-03-02", w: "40", r: [12, 12, 12] },
          },
        ],
      },
      {
        id: "b",
        name: "Legs",
        exercises: [
          {
            name: "Squat",
            weight: "60",
            sets: 3,
            min: 6,
            max: 8,
            last: { d: "2026-03-04", w: "60", r: [8, 7, 6] },
          },
        ],
      },
    ],
    sessions: [{ d: "2026-03-04", name: "Legs", items: [{ n: "Squat", w: "60", r: [8, 7, 6] }] }],
  });
  const text = planText(state);
  assert.match(text, /^DAY 1 — Upper A\nRow\t40\t3 × 8-12\tCable\n\nDAY 2 — Legs\n/);
  const plan = (parseImport(text) as { plan: PlanDay[] }).plan;
  assert.deepEqual(
    plan.map((day) => day.name),
    ["Upper A", "Legs"],
  ); // names keep their case
  // new plan: days renamed and reordered, Row moved to another day
  replacePlan(
    state,
    (
      parseImport(
        "DAY 1 — PUSH\nBench Press\t50\t3 × 8-10\nDAY 2 — Legs\nSquat\t62.5\t3 × 6-8\nRow\t40\t3 × 8-12",
      ) as { plan: PlanDay[] }
    ).plan,
  );
  assert.deepEqual(
    state.workouts.map((workout) => workout.name),
    ["Push", "Legs"],
  );
  assert.equal(state.workouts[1].id, "b"); // same name keeps its id
  const [squat, row] = state.workouts[1].exercises;
  assert.deepEqual(
    [squat.weight, squat.last!.r, row.last!.r, row.machines],
    ["62.5", [8, 7, 6], [12, 12, 12], ["Cable"]],
  );
  assert.equal(state.sessions.length, 1);
  assert.equal(state.active, state.workouts[0].id);
});

test("editing a session: form round trip, exercise logs follow, delete removes both", () => {
  const state = normState({
    v: 1,
    workouts: [
      {
        name: "Heavy",
        exercises: [
          { name: "Row", weight: "40", sets: 3, min: 8, max: 12 },
          { name: "Curl", weight: "10", sets: 2, min: 10, max: 12 },
        ],
      },
    ],
    sessions: [],
  });
  const workout = state.workouts[0],
    [row, curl] = workout.exercises;
  row.today = [12, 10, 6];
  row.todayWs = [null, null, "30"];
  row.todayNotes = [null, "slow"];
  curl.today = [12, 12];
  finish(state, workout);
  const form = sessionForm(state.sessions[0]);
  assert.deepEqual(
    form.items.map((row) => [row.reps, row.notes]),
    [
      ["12, 10, 6 @30", "2: slow"],
      ["12, 12", ""],
    ],
  );
  assert.deepEqual((sessionFrom(form) as any).items[0], {
    source: 0,
    n: "Row",
    w: "40",
    r: [12, 10, 6],
    ws: [null, null, "30"],
    notes: [null, "slow", null],
  });
  form.date = "2026-03-01";
  form.items[0].reps = "12, 12, 12";
  form.items[0].weight = "42.5";
  form.items.splice(1, 1);
  replaceSession(state, 0, sessionFrom(form) as any);
  assert.deepEqual(
    [
      state.sessions[0].d,
      state.sessions[0].items.length,
      (state.sessions[0].items[0] as any).source,
    ],
    ["2026-03-01", 1, undefined],
  );
  assert.deepEqual([row.last!.d, row.last!.w, row.last!.r], ["2026-03-01", "42.5", [12, 12, 12]]);
  assert.equal(curl.last, null); // its row was removed from the session
  form.items[0].reps = "lots";
  assert.match((sessionFrom(form) as any).error, /reps for Row/);
  replaceSession(state, 0, null);
  assert.deepEqual([state.sessions.length, row.log.length, row.last], [0, 0, null]);
});

test("what sync does with this phone's data and the account's copy", () => {
  const action = (overrides: object) =>
    syncAction({
      remote: null,
      at: 0,
      seen: 0,
      sameAccount: true,
      localEmpty: false,
      ...overrides,
    });
  assert.equal(action({}), "push"); // account empty: upload
  assert.equal(action({ localEmpty: true }), "none");
  assert.equal(action({ remote: 5, sameAccount: false, localEmpty: true }), "pull"); // new phone
  assert.equal(action({ remote: 5, sameAccount: false }), "ask"); // both have data, never synced here
  assert.equal(action({ remote: 5, at: 5, seen: 5 }), "none");
  assert.equal(action({ remote: 9, at: 5, seen: 5 }), "pull"); // changed elsewhere
  assert.equal(action({ remote: 5, at: 9, seen: 5 }), "push"); // changed here
  assert.equal(action({ remote: 8, at: 9, seen: 5 }), "push"); // both: newest wins
  assert.equal(action({ remote: 9, at: 8, seen: 5 }), "pull");
});

test("dated copies: keep the newest 30, a before-restore copy sorts with its day", () => {
  const ids = Array.from(
    { length: 33 },
    (_, index) => "2026-01-" + String(index + 1).padStart(2, "0"),
  ).reverse();
  assert.deepEqual(oldBackups(ids), ["2026-01-03", "2026-01-02", "2026-01-01"]);
  assert.deepEqual(oldBackups(["2026-01-02", "2026-01-02-before-restore-0930", "2026-01-01"], 2), [
    "2026-01-01",
  ]);
});
test("every set shows its weight", () => {
  assert.equal(setsText([10, 8], [null, "40"], "50"), "10 @50, 8 @40");
  assert.equal(setsText([10], [], ""), "10");
});
test("finish summary, set tally, rest clock", () => {
  const exercise = normEx({
    name: "Row",
    weight: "50",
    min: 8,
    max: 12,
    sets: 3,
    last: { d: "2026-01-02", w: "50", r: [10, 10, 9] },
    log: [
      { d: "2026-01-02", w: "50", r: [10, 10, 9] },
      { d: "2026-01-01", w: "55", r: [6, 6, 6] },
    ],
  });
  assert.equal(exercise.rest, 90);
  assert.equal(normEx({ rest: "0" }).rest, 0);
  exercise.today = [10, 11, 9];
  assert.equal(progress(exercise), "1 more rep than last time");
  exercise.today = [10, 10, 8];
  assert.equal(progress(exercise), null);
  exercise.todayW = "52.5";
  assert.equal(progress(exercise), "Up 2.5 since last time"); // above last time, not above the best (55)
  exercise.todayW = "57.5";
  assert.equal(progress(exercise), "Best weight yet: 57.5");
  exercise.todayW = null;
  exercise.today = [10, 10];
  exercise.todayWs = [null, "60"];
  assert.equal(progress(exercise), "Best weight yet: 60"); // a drop set at a heavier weight counts too
  assert.equal(progress(normEx({ today: [8] })), "First time logged");
  const workout = {
    id: "w",
    name: "A",
    exercises: [exercise, normEx({ sets: 4 }), normEx({ today: [5], skip: true })],
  };
  assert.deepEqual(tally(workout), { done: 2, total: 7 }); // skipped exercises don't count
  const finished = summary(workout);
  assert.deepEqual([finished.exercises, finished.sets, finished.items.length], [1, 2, 1]);
  assert.equal(clock(95), "1:35");
  assert.equal(clock(5), "0:05");
  assert.equal(lastTime(normEx({})), null);
});
test("workout duration: first set to Finish, kept on the session and through load and edit", () => {
  const state = normState({
      workouts: [{ name: "A", exercises: [{ name: "Row", weight: "40", today: [10] }] }],
    }),
    workout = state.workouts[0];
  assert.equal(minutes(workout), 0);
  workout.started = Date.now() - 52 * 60000;
  assert.equal(minutes(workout), 52);
  assert.equal(minutes(workout, workout.started + 301 * 60000), 0); // left open overnight
  assert.equal(summary(workout).min, 52);
  finish(state, workout);
  assert.equal(state.sessions[0].min, 52);
  assert.equal(workout.started, null);
  assert.equal(normState(JSON.parse(JSON.stringify(state))).sessions[0].min, 52);
  replaceSession(state, 0, sessionFrom(sessionForm(state.sessions[0])) as any);
  assert.equal(state.sessions[0].min, 52);
  assert.equal(duration(52), "52 min");
  assert.equal(duration(75), "1 h 15 min");
  assert.equal(duration(120), "2 h");
});

test("logging reps: moves to the next empty set, carries a drop-set weight, starts the clock; clearing undoes it", () => {
  const exercise = exerciseWith({ name: "Row" }),
    workout = { id: "w", name: "Pull", exercises: [exercise], started: null };
  assert.deepEqual(logRep(workout, exercise, 0, 10, 1000), { fresh: true, next: 1 });
  assert.equal(workout.started, 1000);
  assert.equal(exercise.todayW, "50");
  exercise.todayWs[1] = "40";
  assert.deepEqual(logRep(workout, exercise, 1, 8, 2000), { fresh: true, next: 2 });
  assert.deepEqual(logRep(workout, exercise, 2, 6), { fresh: true, next: -1 });
  assert.equal(exercise.todayWs[2], "40"); // the drop-set weight carries on
  assert.deepEqual(logRep(workout, exercise, 2, 7), { fresh: false, next: -1 }); // a correction: no new rest timer
  logRep(workout, exercise, 0, null);
  assert.deepEqual([exercise.today[0], workout.started], [null, 1000]);
  logRep(workout, exercise, 1, null);
  logRep(workout, exercise, 2, null);
  assert.deepEqual([exercise.today, exercise.todayW, workout.started], [[], null, null]);
});

test("saving the Edit exercise sheet: edit in place, add, add for today only, swap", () => {
  const state = normState({
    workouts: [
      {
        id: "w",
        name: "Pull",
        exercises: [exerciseWith({ id: "a", name: "Row", today: [10, 9, 8] })],
      },
    ],
  });
  const workout = state.workouts[0],
    form = (overrides: object) => ({
      name: " Row ",
      tag: "",
      weight: " 55 ",
      step: "2.5",
      rest: "60",
      sets: "2",
      min: "8",
      max: "10",
      machines: "",
      ...overrides,
    });
  saveExercise(state, workout, workout.exercises[0], form({}));
  assert.deepEqual(
    [
      workout.exercises.length,
      workout.exercises[0].name,
      workout.exercises[0].weight,
      workout.exercises[0].today,
    ],
    [1, "Row", "55", [10, 9]],
  );
  saveExercise(state, workout, normEx({}), form({ name: " ", temp: true }), { isNew: true });
  assert.deepEqual([workout.exercises[1].name, workout.exercises[1].temp], ["Exercise", true]);
  saveExercise(state, workout, workout.exercises[1], form({ name: "Curl" })); // editing keeps it for today only
  assert.equal(workout.exercises[1].temp, true);
  saveExercise(state, workout, normEx({}), form({ name: "Pulldown" }), { isNew: true, swap: "a" });
  assert.deepEqual(
    workout.exercises.map((item) => [item.name, item.skip, item.temp]),
    [
      ["Row", true, false],
      ["Pulldown", false, true],
      ["Curl", false, true],
    ],
  );
});

test("importing: errors change nothing; each mode adds, replaces one, or replaces all, keeping history", () => {
  const make = () =>
    normState({
      workouts: [
        {
          id: "w",
          name: "Pull",
          exercises: [exerciseWith({ name: "Row", log: [{ d: "2026-01-01", w: "50", r: [10] }] })],
        },
      ],
    });
  let state = make();
  assert.ok((runImport(state, state.workouts[0], null, "new") as any).error);
  assert.match(
    (
      runImport(
        state,
        state.workouts[0],
        parseImport(
          historyText(
            normState({
              sessions: [{ d: "2026-01-01", name: "A", items: [{ n: "Row", w: "50", r: [10] }] }],
            }),
          ),
        ),
        "all",
      ) as any
    ).error,
    /history/,
  );
  assert.equal(state.workouts.length, 1);
  const table = parseImport("Row\t60\t3 × 8-12\nCurl\t20\t3 × 10-12");
  assert.equal((runImport(state, state.workouts[0], table, "new") as any).text, "Imported");
  assert.deepEqual(
    state.workouts.map((workout) => workout.name),
    ["Pull", "Workout 2"],
  );
  state = make();
  runImport(
    state,
    state.workouts[0],
    parseImport("Row\t60\t3 × 8-12\nCurl\t20\t3 × 10-12"),
    "this",
  );
  assert.deepEqual(
    [
      state.workouts[0].exercises.map((exercise) => exercise.name),
      state.workouts[0].exercises[0].log.length,
    ],
    [["Row", "Curl"], 1],
  );
  state = make();
  assert.equal(
    (runImport(state, state.workouts[0], parseImport("Row\t60\t3 × 8-12"), "all") as any).text,
    "Replaced with 1 workout; history kept",
  );
  assert.deepEqual(
    [state.workouts[0].name, state.workouts[0].exercises[0].log.length],
    ["Workout 1", 1],
  );
  const backup = parseImport(JSON.stringify(make()));
  assert.equal(
    (runImport(state, state.workouts[0], backup, "this") as any).state,
    (backup as { backup: State }).backup,
  );
});

test("plan weights per set: typed in Edit exercise, used when a set is logged, kept tidy", () => {
  const state = normState({
    workouts: [
      {
        id: "w",
        name: "Legs",
        exercises: [{ id: "press", name: "Press", weight: "100", sets: 3, min: 8, max: 12 }],
      },
    ],
  });
  const workout = state.workouts[0],
    form = (setWeights: string) => ({
      name: "Press",
      tag: "",
      weight: "100",
      step: "5",
      rest: "60",
      sets: "3",
      min: "8",
      max: "12",
      machines: "",
      setWeights,
    });
  let press = saveExercise(state, workout, workout.exercises[0], form("100, 100 kg, 80"));
  assert.deepEqual(press.setWeights, [null, null, "80"]); // only the set that differs
  logRep(workout, press, 0, 10);
  logRep(workout, press, 1, 9);
  logRep(workout, press, 2, 12);
  assert.deepEqual(press.todayWs, [null, null, "80"]); // the drop set starts at its plan weight, not the set before's
  assert.equal(
    setsText(press.today as number[], press.todayWs, press.weight),
    "10 @100, 9 @100, 12 @80",
  );
  press = saveExercise(state, workout, press, form("90, 90, 90"));
  assert.equal(press.weight, "90"); // every set the same: that is the exercise's weight
  assert.deepEqual(press.setWeights, []);
  press = saveExercise(state, workout, press, form(""));
  assert.deepEqual(press.setWeights, []);
  assert.deepEqual(normEx({ setWeights: ["50", null, 7] }).setWeights, ["50", null, "7"]); // repaired on load
});

test("a change for next time goes into that set's plan weight when the workout is finished", () => {
  const state = normState({
    workouts: [
      {
        id: "w",
        name: "Push",
        exercises: [
          { id: "bench", name: "Bench", weight: "60", sets: 3, min: 8, max: 12 },
          { id: "curl", name: "Curl", weight: "light", sets: 2, min: 10, max: 12 },
        ],
      },
    ],
  });
  const workout = state.workouts[0],
    [bench, curl] = workout.exercises;
  for (const setIndex of [0, 1, 2]) logRep(workout, bench, setIndex, 10);
  bench.todayWs[2] = "50"; // a drop set today
  bench.todayNext = ["+2.5", null, "−5"]; // the phone's minus sign works too
  logRep(workout, curl, 0, 12);
  curl.todayNext = ["+2", "8"]; // "light" can't go up by 2; 8 is a weight of its own
  assert.deepEqual(
    [...nextWeights(bench)],
    [
      [0, "62.5"],
      [2, "45"],
    ],
  ); // from the weight each set was done at
  assert.deepEqual([...nextWeights(curl)], [[1, "8"]]);
  assert.deepEqual(summary(workout).next, [
    { n: "Bench", text: "Set 1 → 62.5, Set 3 → 45" },
    { n: "Curl", text: "Set 2 → 8" },
  ]);
  finish(state, workout);
  assert.equal(bench.weight, "60");
  assert.deepEqual(bench.setWeights, ["62.5", null, "45"]);
  assert.deepEqual(bench.todayNext, []);
  for (const setIndex of [0, 1, 2]) logRep(workout, bench, setIndex, 10);
  bench.todayNext = [null, "+2.5", "62.5"];
  finish(state, workout); // every set now at 62.5
  assert.equal(bench.weight, "62.5");
  assert.deepEqual(bench.setWeights, []);
});
