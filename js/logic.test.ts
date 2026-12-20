// Logic checks: npm test
import assert from "node:assert/strict";
import { test } from "vitest";
import { num, normEx, normState, hint, logRep, saveExercise, finish, setCount, addSet, removeSet, borrowHistory, machineOf, syncAction, oldBackups, setsText, progress, summary, tally, clock, lastTime, minutes, duration } from "./model";
import { parseTable, parsePlan, parseImport, mergePlan, keepHistory, tableText, replacePlan, planText, sessionForm, sessionFrom, replaceSession, historyText, parseHistory, mergeHistory, runImport } from "./io";
import type { PlanDay } from "./io";
import type { State } from "./model";

const ex = (o: any) => normEx({ weight: "50", sets: 3, min: 8, max: 12, ...o });
const state0 = () => normState({ sessions: [{ d: "x", items: null }] });

test("progression, drop sets, history round trip, import formats, finish", () => {
  assert.equal(num("50 kg"), 50);
  assert.equal(num("20 / 40"), null);

  // progression rules
  assert.equal(hint(ex({})), null);
  assert.equal(hint(ex({ tag: "warmup", today: [12, 12, 12] })), null);
  assert.equal(hint(ex({ today: [12, 12, 13] }))!.to, "51");
  assert.equal(hint(ex({ today: [7, 6, 5], step: 2.5 }))!.to, "47.5");
  assert.match(hint(ex({ today: [10, 9, 7] }))!.text, /until every set reaches 8/);
  assert.match(hint(ex({ today: [12, 11, 10] }))!.text, /3 more reps/);
  assert.match(hint(ex({ last: { d: "2026-01-01", w: "45", r: [12, 12, 12] } }))!.text, /Now set to 50/);
  assert.equal(hint(ex({ weight: "light", today: [12, 12, 12] }))!.to, undefined);

  // drop sets: a set done at its own weight is recorded, and ignored by the progression rule
  const drop = ex({ today: [12, 12, 6], todayWs: [null, null, "40"] });
  assert.equal(hint(drop)!.to, "51");
  assert.match(hint(drop)!.text, /12 @50, 12 @50, 6 @40\./);
  const ds = normState({ workouts: [{ id: "w", name: "Heavy", exercises: [drop] }] });
  finish(ds, ds.workouts[0]);
  assert.deepEqual(ds.sessions[0].items[0].ws, [null, null, "40"]);
  assert.deepEqual(ds.workouts[0].exercises[0].todayWs, []);
  assert.deepEqual(normState(JSON.parse(JSON.stringify(ds))).workouts[0].exercises[0].last!.ws, [null, null, "40"]);
  assert.equal(state0().sessions.length, 0);

  // history round trip: exported text imports back as the same sessions, once
  const exported = historyText(ds);
  assert.deepEqual(parseHistory(exported), ds.sessions);
  assert.ok("history" in parseImport(exported)!);
  assert.equal(parseHistory("Bench Press\t50\t3 × 8-12"), null);
  assert.equal(mergeHistory(ds, parseHistory(exported)!), 0);
  const fresh = normState({ workouts: [{ id: "w", name: "Heavy", exercises: [ex({ name: "Exercise" })] }] });
  const older = exported.replace(/\d{4}-\d{2}-\d{2}/g, "2020-01-02");
  assert.equal(mergeHistory(fresh, [...parseHistory(older)!, ...parseHistory(exported)!]), 2);
  assert.deepEqual(fresh.sessions.map((x) => x.d), [ds.sessions[0].d, "2020-01-02"]);
  assert.deepEqual(fresh.workouts[0].exercises[0].last, { d: ds.sessions[0].d, w: "50", r: [12, 12, 6], ws: [null, null, "40"] });
  assert.equal(fresh.workouts[0].exercises[0].log.length, 2);

  // import formats
  const [a, b] = parseTable("Exercise\tWeight\tSets and Reps\n[WARM-UP] Band Pull-Apart\tlight\t2 × 12-15\nBench Press\t50\t3 x 10");
  assert.deepEqual([a.name, a.tag, a.weight, a.sets, a.min, a.max], ["Band Pull-Apart", "warmup", "light", 2, 12, 15]);
  assert.deepEqual([b.name, b.weight, b.min, b.max], ["Bench Press", "50", 10, 10]);
  const plan = parsePlan("DAY 1 — HEAVY (notes)\nPush-up\tbodyweight\t3 × 8-12\nDAY 2 — LIGHT\nRow\t40\t3 × 8-12");
  assert.deepEqual(plan!.map((d) => d.name), ["Heavy", "Light"]);
  assert.ok("backup" in parseImport('{"workouts":[]}')!);
  assert.equal(parseImport("nothing here"), null);

  // finish, then re-import keeps history; export round-trips
  const state = normState({ workouts: [{ id: "w", name: "Heavy", exercises: [ex({ name: "Push-up", today: [10, null, 9] })] }] });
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
  const s = normState({ v: 1, workouts: [], sessions: [
    { d: "2026-03-06", name: "Heavy", items: [{ n: "Row", w: "40", r: [12, 10, 8], ws: [null, null, "30"] }] },
    { d: "2026-03-04", name: "Light", items: [{ n: "Push-up", w: "", r: [15] }] },
  ] });
  const one = historyText(s, [s.sessions[0]]);
  assert.equal(one.split("\n").length, 2);
  assert.match(one, /12, 10, 8 @30/);
  assert.equal(parseHistory(one)!.length, 1);
});

test("adding and removing sets changes today's session only", () => {
  const e = normEx({ name: "Row", weight: "40", sets: 3, min: 8, max: 12 });
  addSet(e);
  assert.equal(setCount(e), 4);
  e.today = [12, 12, 12, 12];
  assert.match(hint(e)!.text, /go up to 41/); // all four sets count before advice switches to today
  removeSet(e, 1);
  assert.deepEqual(e.today, [12, 12, 12]);
  assert.equal(setCount(e), 3);
  removeSet(e, 0); removeSet(e, 0); removeSet(e, 0); // never below one set
  assert.equal(setCount(e), 1);
  const s = normState({ v: 1, workouts: [{ name: "Heavy", exercises: [e] }], sessions: [] });
  const x = s.workouts[0].exercises[0];
  assert.equal(x.todayN, 1);
  finish(s, s.workouts[0]);
  assert.equal(x.todayN, null);
  assert.equal(setCount(x), 3);
});

test("today-only and skipped exercises last until the workout is finished", () => {
  const s = normState({ v: 1, workouts: [
    { name: "Heavy", exercises: [{ name: "Row", weight: "40", sets: 2, min: 8, max: 12, today: [10, 10] }] },
    { name: "Light", exercises: [{ name: "Push-up", weight: "", sets: 2, min: 10, max: 15, last: { d: "2026-03-01", w: "", r: [12, 12] } }] },
  ], sessions: [] });
  const w = s.workouts[0], row = w.exercises[0];
  row.skip = true; // skipped after logging: not saved
  const sub = normEx({ name: "push-up ", sets: 2, min: 10, max: 15, temp: true, today: [14, 13] });
  borrowHistory(s, sub);
  assert.deepEqual(sub.last!.r, [12, 12]);
  w.exercises.push(sub);
  assert.ok(!tableText(w).includes("push-up"));
  assert.equal(finish(s, w), 1);
  assert.deepEqual(s.sessions[0].items.map((i) => i.n), ["push-up "]);
  assert.equal(w.exercises.length, 1);
  assert.equal(row.skip, false);
  assert.deepEqual(row.today, []);
});

test("machines and notes: saved with the session, round-trip through copied history, hint follows the machine", () => {
  const s = normState({ v: 1, workouts: [{ name: "Heavy", exercises: [{ name: "Row", weight: "40", sets: 2, min: 8, max: 12, machines: "Cable, Seated ,Cable" }] }], sessions: [] });
  const w = s.workouts[0], e = w.exercises[0];
  assert.deepEqual(e.machines, ["Cable", "Seated"]);
  assert.equal(machineOf(e), null);
  e.todayM = "Seated"; e.todayNotes = [null, "seat\tat 4\n"]; e.today = [12, 12];
  finish(s, w);
  assert.deepEqual([e.last!.m, e.last!.notes], ["Seated", [null, "seat at 4"]]);
  assert.equal(machineOf(e), "Seated"); // last machine is the default next time
  e.todayM = "Cable"; e.today = [9, 9]; finish(s, w);
  e.todayM = "Seated";
  assert.match(hint(e)!.text, /^Last time on Seated: 12 @\d+, 12 @/);
  const text = historyText(s);
  assert.match(text.split("\n")[0], /Machine\tNote$/);
  const back = parseHistory(text); // same day + workout: both sessions come back as one
  assert.match(text, /\tSeated\t2: seat at 4$/m);
  assert.deepEqual([back![0].items[1].m, back![0].items[1].notes], ["Seated", [null, "seat at 4"]]);
  assert.deepEqual(normState(JSON.parse(JSON.stringify(s))).sessions[1].items[0].notes, [null, "seat at 4"]);
});

test("machines import from a column after the reps and survive Copy table", () => {
  const ex = parseTable("Row\t40\t3 × 8-12\tCable, Seated row\nSquat | 60 | 3 × 6-8 | Rack\nCurl\t10\t2 × 12-15\nLunge\t20\t3 × 10 per leg\tSmith");
  assert.deepEqual(ex.map((e) => e.machines), [["Cable", "Seated row"], ["Rack"], [], ["Smith"]]);
  assert.deepEqual([ex[0].weight, ex[0].sets, ex[0].max, ex[3].max], ["40", 3, 12, 10]);
  const again = parseTable(tableText({ id: "w", name: "A", exercises: ex }));
  assert.deepEqual(again.map((e) => [e.name, e.machines.join(",")]), ex.map((e) => [e.name, e.machines.join(",")]));
  const old = [normEx({ name: "Curl", machines: "Cable" })];
  keepHistory(ex, old);
  assert.deepEqual(ex[2].machines, ["Cable"]); // kept when the import lists none
});

test("Copy all workouts -> Replace all workouts: same workouts back, history kept", () => {
  const s = normState({ v: 1, workouts: [
    { id: "a", name: "Upper A", exercises: [{ name: "Row", weight: "40", sets: 3, min: 8, max: 12, machines: "Cable", last: { d: "2026-03-02", w: "40", r: [12, 12, 12] } }] },
    { id: "b", name: "Legs", exercises: [{ name: "Squat", weight: "60", sets: 3, min: 6, max: 8, last: { d: "2026-03-04", w: "60", r: [8, 7, 6] } }] },
  ], sessions: [{ d: "2026-03-04", name: "Legs", items: [{ n: "Squat", w: "60", r: [8, 7, 6] }] }] });
  const text = planText(s);
  assert.match(text, /^DAY 1 — Upper A\nRow\t40\t3 × 8-12\tCable\n\nDAY 2 — Legs\n/);
  const plan = (parseImport(text) as { plan: PlanDay[] }).plan;
  assert.deepEqual(plan.map((p) => p.name), ["Upper A", "Legs"]); // names keep their case
  // new plan: days renamed and reordered, Row moved to another day
  replacePlan(s, (parseImport("DAY 1 — PUSH\nBench Press\t50\t3 × 8-10\nDAY 2 — Legs\nSquat\t62.5\t3 × 6-8\nRow\t40\t3 × 8-12") as { plan: PlanDay[] }).plan);
  assert.deepEqual(s.workouts.map((w) => w.name), ["Push", "Legs"]);
  assert.equal(s.workouts[1].id, "b"); // same name keeps its id
  const [squat, row] = s.workouts[1].exercises;
  assert.deepEqual([squat.weight, squat.last!.r, row.last!.r, row.machines], ["62.5", [8, 7, 6], [12, 12, 12], ["Cable"]]);
  assert.equal(s.sessions.length, 1);
  assert.equal(s.active, s.workouts[0].id);
});

test("editing a session: form round trip, exercise logs follow, delete removes both", () => {
  const s = normState({ v: 1, workouts: [{ name: "Heavy", exercises: [{ name: "Row", weight: "40", sets: 3, min: 8, max: 12 }, { name: "Curl", weight: "10", sets: 2, min: 10, max: 12 }] }], sessions: [] });
  const w = s.workouts[0], [row, curl] = w.exercises;
  row.today = [12, 10, 6]; row.todayWs = [null, null, "30"]; row.todayNotes = [null, "slow"]; curl.today = [12, 12];
  finish(s, w);
  const f = sessionForm(s.sessions[0]);
  assert.deepEqual(f.items.map((it) => [it.reps, it.notes]), [["12, 10, 6 @30", "2: slow"], ["12, 12", ""]]);
  assert.deepEqual((sessionFrom(f) as any).items[0], { k: 0, n: "Row", w: "40", r: [12, 10, 6], ws: [null, null, "30"], notes: [null, "slow", null] });
  f.d = "2026-03-01"; f.items[0].reps = "12, 12, 12"; f.items[0].w = "42.5"; f.items.splice(1, 1);
  replaceSession(s, 0, sessionFrom(f) as any);
  assert.deepEqual([s.sessions[0].d, s.sessions[0].items.length, (s.sessions[0].items[0] as any).k], ["2026-03-01", 1, undefined]);
  assert.deepEqual([row.last!.d, row.last!.w, row.last!.r], ["2026-03-01", "42.5", [12, 12, 12]]);
  assert.equal(curl.last, null); // its row was removed from the session
  f.items[0].reps = "lots";
  assert.match((sessionFrom(f) as any).error, /reps for Row/);
  replaceSession(s, 0, null);
  assert.deepEqual([s.sessions.length, row.log.length, row.last], [0, 0, null]);
});

test("what sync does with this phone's data and the account's copy", () => {
  const a = (o: object) => syncAction({ remote: null, at: 0, seen: 0, sameAccount: true, localEmpty: false, ...o });
  assert.equal(a({}), "push");                                   // account empty: upload
  assert.equal(a({ localEmpty: true }), "none");
  assert.equal(a({ remote: 5, sameAccount: false, localEmpty: true }), "pull"); // new phone
  assert.equal(a({ remote: 5, sameAccount: false }), "ask");     // both have data, never synced here
  assert.equal(a({ remote: 5, at: 5, seen: 5 }), "none");
  assert.equal(a({ remote: 9, at: 5, seen: 5 }), "pull");        // changed elsewhere
  assert.equal(a({ remote: 5, at: 9, seen: 5 }), "push");        // changed here
  assert.equal(a({ remote: 8, at: 9, seen: 5 }), "push");        // both: newest wins
  assert.equal(a({ remote: 9, at: 8, seen: 5 }), "pull");
});

test("dated copies: keep the newest 30, a before-restore copy sorts with its day", () => {
  const ids = Array.from({ length: 33 }, (_, i) => "2026-01-" + String(i + 1).padStart(2, "0")).reverse();
  assert.deepEqual(oldBackups(ids), ["2026-01-03", "2026-01-02", "2026-01-01"]);
  assert.deepEqual(oldBackups(["2026-01-02", "2026-01-02-before-restore-0930", "2026-01-01"], 2), ["2026-01-01"]);
});
test("every set shows its weight", () => {
  assert.equal(setsText([10, 8], [null, "40"], "50"), "10 @50, 8 @40");
  assert.equal(setsText([10], [], ""), "10");
});
test("finish summary, set tally, rest clock", () => {
  const e = normEx({ name: "Row", weight: "50", min: 8, max: 12, sets: 3, last: { d: "2026-01-02", w: "50", r: [10, 10, 9] },
    log: [{ d: "2026-01-02", w: "50", r: [10, 10, 9] }, { d: "2026-01-01", w: "55", r: [6, 6, 6] }] });
  assert.equal(e.rest, 90);
  assert.equal(normEx({ rest: "0" }).rest, 0);
  e.today = [10, 11, 9];
  assert.equal(progress(e), "1 more rep than last time");
  e.today = [10, 10, 8];
  assert.equal(progress(e), null);
  e.todayW = "52.5";
  assert.equal(progress(e), "Up 2.5 since last time"); // above last time, not above the best (55)
  e.todayW = "57.5";
  assert.equal(progress(e), "Best weight yet: 57.5");
  e.todayW = null; e.today = [10, 10]; e.todayWs = [null, "60"];
  assert.equal(progress(e), "Best weight yet: 60"); // a drop set at a heavier weight counts too
  assert.equal(progress(normEx({ today: [8] })), "First time logged");
  const w = { id: "w", name: "A", exercises: [e, normEx({ sets: 4 }), normEx({ today: [5], skip: true })] };
  assert.deepEqual(tally(w), { done: 2, total: 7 }); // skipped exercises don't count
  const sum = summary(w);
  assert.deepEqual([sum.exercises, sum.sets, sum.items.length], [1, 2, 1]);
  assert.equal(clock(95), "1:35");
  assert.equal(clock(5), "0:05");
  assert.equal(lastTime(normEx({})), null);
});
test("workout duration: first set to Finish, kept on the session and through load and edit", () => {
  const st = normState({ workouts: [{ name: "A", exercises: [{ name: "Row", weight: "40", today: [10] }] }] }), w = st.workouts[0];
  assert.equal(minutes(w), 0);
  w.started = Date.now() - 52 * 60000;
  assert.equal(minutes(w), 52);
  assert.equal(minutes(w, w.started + 301 * 60000), 0); // left open overnight
  assert.equal(summary(w).min, 52);
  finish(st, w);
  assert.equal(st.sessions[0].min, 52);
  assert.equal(w.started, null);
  assert.equal(normState(JSON.parse(JSON.stringify(st))).sessions[0].min, 52);
  replaceSession(st, 0, sessionFrom(sessionForm(st.sessions[0])) as any);
  assert.equal(st.sessions[0].min, 52);
  assert.equal(duration(52), "52 min");
  assert.equal(duration(75), "1 h 15 min");
  assert.equal(duration(120), "2 h");
});

test("logging reps: moves to the next empty set, carries a drop-set weight, starts the clock; clearing undoes it", () => {
  const e = ex({ name: "Row" }), w = { id: "w", name: "Pull", exercises: [e], started: null };
  assert.deepEqual(logRep(w, e, 0, 10, 1000), { fresh: true, next: 1 });
  assert.equal(w.started, 1000);
  assert.equal(e.todayW, "50");
  e.todayWs[1] = "40";
  assert.deepEqual(logRep(w, e, 1, 8, 2000), { fresh: true, next: 2 });
  assert.deepEqual(logRep(w, e, 2, 6), { fresh: true, next: -1 });
  assert.equal(e.todayWs[2], "40"); // the drop-set weight carries on
  assert.deepEqual(logRep(w, e, 2, 7), { fresh: false, next: -1 }); // a correction: no new rest timer
  logRep(w, e, 0, null);
  assert.deepEqual([e.today[0], w.started], [null, 1000]);
  logRep(w, e, 1, null); logRep(w, e, 2, null);
  assert.deepEqual([e.today, e.todayW, w.started], [[], null, null]);
});

test("saving the Edit exercise sheet: edit in place, add, add for today only, swap", () => {
  const st = normState({ workouts: [{ id: "w", name: "Pull", exercises: [ex({ id: "a", name: "Row", today: [10, 9, 8] })] }] });
  const w = st.workouts[0], form = (o: object) => ({ name: " Row ", tag: "", weight: " 55 ", step: "2.5", rest: "60", sets: "2", min: "8", max: "10", machines: "", ...o });
  saveExercise(st, w, w.exercises[0], form({}));
  assert.deepEqual([w.exercises.length, w.exercises[0].name, w.exercises[0].weight, w.exercises[0].today], [1, "Row", "55", [10, 9]]);
  saveExercise(st, w, normEx({}), form({ name: " ", temp: true }), { isNew: true });
  assert.deepEqual([w.exercises[1].name, w.exercises[1].temp], ["Exercise", true]);
  saveExercise(st, w, w.exercises[1], form({ name: "Curl" })); // editing keeps it for today only
  assert.equal(w.exercises[1].temp, true);
  saveExercise(st, w, normEx({}), form({ name: "Pulldown" }), { isNew: true, swap: "a" });
  assert.deepEqual(w.exercises.map((x) => [x.name, x.skip, x.temp]), [["Row", true, false], ["Pulldown", false, true], ["Curl", false, true]]);
});

test("importing: errors change nothing; each mode adds, replaces one, or replaces all, keeping history", () => {
  const make = () => normState({ workouts: [{ id: "w", name: "Pull", exercises: [ex({ name: "Row", log: [{ d: "2026-01-01", w: "50", r: [10] }] })] }] });
  let st = make();
  assert.ok((runImport(st, st.workouts[0], null, "new") as any).error);
  assert.match((runImport(st, st.workouts[0], parseImport(historyText(normState({ sessions: [{ d: "2026-01-01", name: "A", items: [{ n: "Row", w: "50", r: [10] }] }] }))), "all") as any).error, /history/);
  assert.equal(st.workouts.length, 1);
  const table = parseImport("Row\t60\t3 × 8-12\nCurl\t20\t3 × 10-12");
  assert.equal((runImport(st, st.workouts[0], table, "new") as any).text, "Imported");
  assert.deepEqual(st.workouts.map((w) => w.name), ["Pull", "Workout 2"]);
  st = make();
  runImport(st, st.workouts[0], parseImport("Row\t60\t3 × 8-12\nCurl\t20\t3 × 10-12"), "this");
  assert.deepEqual([st.workouts[0].exercises.map((e) => e.name), st.workouts[0].exercises[0].log.length], [["Row", "Curl"], 1]);
  st = make();
  assert.equal((runImport(st, st.workouts[0], parseImport("Row\t60\t3 × 8-12"), "all") as any).text, "Replaced with 1 workout; history kept");
  assert.deepEqual([st.workouts[0].name, st.workouts[0].exercises[0].log.length], ["Workout 1", 1]);
  const backup = parseImport(JSON.stringify(make()));
  assert.equal((runImport(st, st.workouts[0], backup, "this") as any).state, (backup as { backup: State }).backup);
});

