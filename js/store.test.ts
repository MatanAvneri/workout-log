// Store checks: npm test
import assert from "node:assert/strict";
import { test } from "vitest";
import { normState } from "./model";
import { createAppStore } from "./store";

const fresh = () =>
  createAppStore(
    normState({
      workouts: [
        {
          id: "w",
          name: "Pull",
          exercises: [
            { id: "row", name: "Row", weight: "50", sets: 2, min: 8, max: 12, rest: 60 },
            { id: "curl", name: "Curl", weight: "10", sets: 2, min: 10, max: 12 },
          ],
        },
      ],
    }),
  );

test("logging a set: new data each change, the pad moves on, the rest time comes back", () => {
  const { store, actions } = fresh(),
    before = store.getState().data;
  actions.pickSet("row", 0);
  assert.equal(store.getState().data, before); // opening the pad is not a data change, so nothing is saved
  assert.equal(actions.logReps(10), 60);
  const after = store.getState();
  assert.notEqual(after.data, before);
  assert.deepEqual(before.workouts[0].exercises[0].today, []); // the old data is left as it was
  assert.deepEqual(after.data.workouts[0].exercises[0].today, [10, null]);
  assert.deepEqual(after.ui.pick, { exercise: "row", set: 1 });
  assert.equal(actions.logReps(9), 60);
  assert.equal(store.getState().ui.pick, null);
  assert.equal(actions.logReps(8), 0); // no set picked: nothing happens
});

test("deleting asks for a second tap", () => {
  const { store, actions } = fresh();
  actions.openSheet({ type: "edit", id: "curl" });
  actions.deleteExercise();
  assert.equal(store.getState().ui.confirm, "delex");
  assert.equal(store.getState().data.workouts[0].exercises.length, 2);
  actions.deleteExercise();
  assert.deepEqual(
    store.getState().data.workouts[0].exercises.map((exercise) => exercise.id),
    ["row"],
  );
  assert.equal(store.getState().ui.sheet, null);
});

test("finishing shows the summary; importing changes nothing on an error and replaces after a second tap", () => {
  const { store, actions } = fresh();
  actions.pickSet("row", 0);
  actions.logReps(12);
  actions.finishWorkout();
  const { data, ui } = store.getState();
  assert.equal(data.sessions.length, 1);
  assert.equal(ui.sheet?.type, "done");
  assert.match(actions.importText("nothing here", "new")!, /Nothing to import/);
  assert.equal(store.getState().data, data);
  assert.equal(actions.importText("Squat\t60\t3 × 6-8", "all"), null); // armed
  assert.equal(
    actions.importText("Squat\t60\t3 × 6-8", "all"),
    "Replaced with 1 workout; history kept",
  );
  assert.deepEqual(
    store.getState().data.workouts.map((workout) => workout.name),
    ["Workout 1"],
  );
  assert.equal(store.getState().data.sessions.length, 1);
});

test("editing a session through its sheet", () => {
  const { store, actions } = fresh();
  actions.pickSet("row", 0);
  actions.logReps(12);
  actions.finishWorkout();
  actions.editSession(0);
  actions.setSessionField("reps", "oops", 0);
  assert.match(actions.saveSession()!, /reps for Row/);
  actions.setSessionField("reps", "12, 11", 0);
  actions.setSessionField("date", "2026-01-05");
  assert.equal(actions.saveSession(), "Session saved");
  const { data } = store.getState();
  assert.deepEqual([data.sessions[0].d, data.sessions[0].items[0].r], ["2026-01-05", [12, 11]]);
  assert.deepEqual(data.workouts[0].exercises[0].last?.r, [12, 11]);
});
