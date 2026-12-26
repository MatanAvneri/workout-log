// @vitest-environment jsdom
// Component checks: the app drawn in a simulated browser and used the way a person taps and types. npm test
import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { App } from "./components/App";
import { store } from "./state";
import { normState } from "./model";
import { stopRest } from "./timer";

const startUi = store.getState().ui;
const fixture = () =>
  normState({
    workouts: [
      {
        id: "w",
        name: "Pull",
        exercises: [
          {
            id: "row",
            name: "Row",
            weight: "50",
            sets: 3,
            min: 8,
            max: 12,
            rest: 60,
            machines: ["Cable", "Seated"],
          },
          { id: "curl", name: "Curl", weight: "10", sets: 2, min: 10, max: 12 },
        ],
      },
    ],
    sessions: [{ d: "2026-12-01", name: "Pull", items: [{ n: "Row", w: "50", r: [12, 12, 11] }] }],
  });
const row = () => store.getState().data.workouts[0].exercises[0];
const exercises = () => store.getState().data.workouts[0].exercises;
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const pad = () => within(screen.getByRole("group", { name: /Reps for set/ }));
/** One exercise's card, by its place on the page: 0 is Row, 1 is Curl. */
const card = (index: number) => within(document.querySelectorAll<HTMLElement>("section.ex")[index]);
const sets = (index: number) => card(index).getAllByRole("button", { name: /^Set \d/ });

let user: ReturnType<typeof userEvent.setup>;
beforeEach(() => {
  store.setState({ data: fixture(), ui: startUi });
  user = userEvent.setup();
  render(<App />);
});
afterEach(() => {
  cleanup();
  stopRest();
});

test("logging reps saves them and starts the rest timer, which −15, +30 and Skip change", async () => {
  await user.click(card(0).getByRole("button", { name: "Set 1, not logged" }));
  await user.click(pad().getByRole("button", { name: "10" }));
  assert.equal(row().today[0], 10);
  assert.match(screen.getByRole("timer").textContent!, /Rest 1:00/);
  await user.click(button("30 seconds more"));
  assert.match(screen.getByRole("timer").textContent!, /1:30/);
  await user.click(button("15 seconds less"));
  assert.match(screen.getByRole("timer").textContent!, /1:15/);
  await user.click(button("Skip"));
  assert.equal(screen.queryByRole("timer"), null);
});

test("a note keeps its field focused while typing, and a set's own weight is saved", async () => {
  await user.click(card(0).getByRole("button", { name: "Set 2, not logged" }));
  const note = screen.getByRole("textbox", { name: "Note for set 2" });
  await user.type(note, "slow");
  assert.equal(document.activeElement, note); // redrawn on every letter without losing the field
  assert.equal(row().todayNotes[1], "slow");
  await user.type(screen.getByLabelText("Different weight for set 2"), "45");
  await user.tab();
  assert.equal(row().todayWs[1], "45");
});

test("a typed weight is saved when leaving the field, and an empty one puts it back", async () => {
  const weight = () => card(0).getByRole<HTMLInputElement>("spinbutton", { name: "Weight" }); // a new field once the weight changes
  await user.clear(weight());
  await user.type(weight(), "62.5");
  await user.tab();
  assert.equal(row().weight, "62.5");
  await user.clear(weight());
  await user.tab();
  assert.equal(weight().value, "62.5");
  await user.click(screen.getAllByRole("button", { name: "More weight" })[0]);
  assert.equal(row().weight, "63.5");
});

test("adding a set opens its pad, and the set can be removed again", async () => {
  await user.click(screen.getAllByRole("button", { name: "Add a set for today" })[0]);
  assert.equal(sets(0).length, 4);
  pad(); // open on the new set
  await user.click(button("Remove set 4 for today"));
  assert.equal(sets(0).length, 3);
});

test("Edit exercise saves through its form, with Enter too", async () => {
  await user.click(button(/^Row/));
  const name = screen.getByLabelText("Name");
  await user.clear(name);
  await user.type(name, "Cable row");
  await user.clear(screen.getByLabelText("Sets"));
  await user.type(screen.getByLabelText("Sets"), "4");
  await user.click(button("Save exercise"));
  assert.equal(row().name, "Cable row");
  assert.equal(row().sets, 4);
  assert.equal(screen.queryByRole("dialog"), null);
  await user.click(button(/^Cable row/));
  await user.type(screen.getByLabelText("Name"), "s{Enter}");
  assert.equal(row().name, "Cable rows");
});

test("Delete needs a second tap, and any other tap disarms it", async () => {
  await user.click(button(/^Row/));
  await user.click(button("Delete"));
  button("Tap again to delete");
  await user.click(button("Move down"));
  button("Delete");
  assert.deepEqual(
    exercises().map((exercise) => exercise.name),
    ["Curl", "Row"],
  );
  await user.click(button("Delete"));
  await user.click(button("Tap again to delete"));
  assert.deepEqual(
    exercises().map((exercise) => exercise.name),
    ["Curl"],
  );
});

test("Swap for today skips the exercise and adds a today-only one", async () => {
  await user.click(button(/^Curl/));
  await user.click(button("Swap for today"));
  screen.getByRole("heading", { name: /Swap for today/ });
  const todayOnly = screen.getByRole("checkbox", { name: /Only for today/ }) as HTMLInputElement;
  assert.ok(todayOnly.checked && todayOnly.disabled);
  await user.type(screen.getByLabelText("Name"), "Hammer curl");
  await user.click(button("Save exercise"));
  screen.getByText("Skipped today");
  assert.ok(exercises().some((exercise) => exercise.name === "Hammer curl" && exercise.temp));
});

test("finishing shows the summary and saves the session", async () => {
  await user.click(card(0).getByRole("button", { name: "Set 1, not logged" }));
  await user.click(pad().getByRole("button", { name: "12" }));
  await user.click(pad().getByRole("button", { name: "Done" })); // Finish is hidden while the pad is open
  await user.click(button(/^Finish workout/));
  screen.getByRole("heading", { name: /Workout saved/ });
  assert.equal(store.getState().data.sessions.length, 2);
  assert.equal(screen.queryByRole("timer"), null); // finishing stops the rest timer
});

test("editing a past session keeps the field focused while typing, then saves", async () => {
  await user.click(button("History"));
  await user.click(button("Edit"));
  const reps = screen.getByLabelText("Reps");
  await user.clear(reps);
  await user.type(reps, "12, 12, 12");
  assert.equal(document.activeElement, reps);
  await user.click(button("Save session"));
  assert.deepEqual(store.getState().data.sessions[0].items[0].r, [12, 12, 12]);
  screen.getByText("Session saved");
});

test("Replace all workouts needs a second tap, and closing the sheet disarms it", async () => {
  await user.click(button("Manage"));
  await user.type(screen.getByPlaceholderText(/Paste one table/), "Squat\t3\t5\t100");
  await user.click(button("Replace all workouts"));
  button("Tap again to replace all");
  await user.click(button("Done"));
  await user.click(button("Manage"));
  button("Replace all workouts");
  assert.equal(store.getState().data.workouts[0].name, "Pull");
});

test("weights per set in the plan show on their sets", async () => {
  await user.click(button(/^Row/));
  await user.type(screen.getByLabelText(/Weight per set/), "50, 50, 40");
  await user.click(button("Save exercise"));
  assert.deepEqual(row().setWeights, [null, null, "40"]);
  assert.match(sets(0)[2].textContent!, /Set 3 · 40/);
  await user.click(button(/^Row/));
  assert.equal((screen.getByLabelText(/Weight per set/) as HTMLInputElement).value, "50, 50, 40");
});

test("a change for next time shows its new weight, marks the set, and goes into the plan on Finish", async () => {
  await user.click(card(0).getByRole("button", { name: "Set 1, not logged" }));
  const next = screen.getByLabelText(/Next time, set 1/);
  await user.type(next, "+2.5");
  assert.equal(document.activeElement, next);
  screen.getByText(/Next time, set 1 → 52\.5/);
  await user.click(pad().getByRole("button", { name: "10" }));
  await user.click(pad().getByRole("button", { name: "Done" }));
  card(0).getByRole("button", { name: "Set 1, 10 reps, weight changes next time" });
  assert.match(sets(0)[0].textContent!, /↗/);
  await user.click(button(/^Finish workout/));
  screen.getByRole("heading", { name: "Next time" });
  screen.getByText("Set 1 → 52.5");
  assert.deepEqual(row().setWeights, ["52.5"]);
  assert.equal(row().weight, "50");
});
