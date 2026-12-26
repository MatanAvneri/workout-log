// The app's state: the saved data and what the screen shows, in one Zustand store, with every change to it
// as an action. The screen reads the store and calls actions; saving and sync (sync.ts) subscribe to the data.
// No DOM, no storage, no timers here, so the actions run in tests as they do in the app.
import { createStore } from "zustand/vanilla";
import {
  normEx,
  num,
  fmt,
  finish,
  summary,
  tally,
  setCount,
  addSet,
  removeSet,
  machineOf,
  pad,
  logRep,
  saveExercise,
  planWeightOf,
} from "./model";
import type { State, Workout, Exercise, ExerciseForm } from "./model";
import { parseImport, runImport, sessionForm, sessionFrom, replaceSession } from "./io";
import type { SessionForm } from "./io";
import type { RestTimer } from "./timer";

/** The set whose rep pad is open. */
export type Pick = { exercise: string; set: number };
export type Sheet =
  | { type: "manage" | "history" }
  | { type: "edit"; id?: string; isNew?: boolean; draft?: Exercise; swap?: string } // id: the exercise edited; draft: a new one
  | { type: "done"; summary: ReturnType<typeof summary> }
  | { type: "sess"; session: number; draft: SessionForm }; // session: its index in data.sessions
export type Ui = {
  pick: Pick | null;
  sheet: Sheet | null;
  confirm: string | null; // the button armed by a first tap on "Tap again to …"
  cloud: boolean;
  user: string | null; // user: the signed-in email
  backups: string[] | "loading" | null; // the account's dated copies, once listed
  rest: RestTimer | null; // a copy of the rest timer, renewed on every tick (timer.ts)
  toast: string | null; // the short message at the bottom
  status: string; // the line under the workout's name: where the data is saved
};
export type AppState = { data: State; ui: Ui };

const workoutIn = (data: State) =>
  data.workouts.find((workout) => workout.id === data.active) ?? null;
const exerciseIn = (data: State, id: string) =>
  workoutIn(data)?.exercises.find((exercise) => exercise.id === id) ?? null;

export function createAppStore(initial: State, cloud = false) {
  const store = createStore<AppState>()(() => ({
    data: initial,
    ui: {
      pick: null,
      sheet: null,
      confirm: null,
      cloud,
      user: null,
      backups: null,
      rest: null,
      toast: null,
      status: "",
    },
  }));
  const get = store.getState;

  const setUi = (patch: Partial<Ui>) =>
    store.setState((current) => ({ ui: { ...current.ui, ...patch } }));
  /**
   * Change the data: the recipe edits a copy, so subscribers get a new object and saving notices.
   * ponytail: copies all of it on every change, fine at a few hundred sessions; immer if it ever shows.
   */
  const edit = (recipe: (data: State, ui: Ui) => void) =>
    store.setState((current) => {
      const data = structuredClone(current.data),
        ui = { ...current.ui };
      recipe(data, ui);
      return { data, ui };
    });
  /** Change one exercise of the open workout; nothing happens when it isn't there. */
  const editExercise = (
    id: string,
    recipe: (exercise: Exercise, workout: Workout, ui: Ui) => void,
  ) => {
    if (!exerciseIn(get().data, id)) return;
    edit((data, ui) => {
      const workout = workoutIn(data)!;
      recipe(exerciseIn(data, id)!, workout, ui);
    });
  };
  /** The exercise the open Edit exercise sheet is about. */
  const sheetExercise = () => {
    const sheet = get().ui.sheet;
    return sheet?.type === "edit" && sheet.id ? sheet.id : null;
  };
  const sessionSheet = () => {
    const sheet = get().ui.sheet;
    return sheet?.type === "sess" ? sheet : null;
  };

  const actions = {
    setUi,
    /** For a button that says "Tap again to …": true on its second tap in a row; the first tap only arms it. */
    sure(key: string) {
      if (get().ui.confirm === key) {
        setUi({ confirm: null });
        return true;
      }
      setUi({ confirm: key });
      return false;
    },
    openWorkout(id: string) {
      edit((data, ui) => {
        data.active = id;
        ui.pick = null;
      });
    },
    openSheet(sheet: Sheet) {
      setUi({ sheet });
    },
    closeSheet() {
      setUi({ sheet: null, confirm: null });
    },
    /** Open the sheet for a new exercise, or for one that replaces swapFor today. */
    newExercise(swapFor?: string) {
      const from = swapFor ? exerciseIn(get().data, swapFor) : null;
      if (swapFor && !from) return;
      const draft = normEx(
        from
          ? { sets: from.sets, min: from.min, max: from.max, step: from.step }
          : { sets: 3, min: 10, max: 12 },
      );
      draft.name = "";
      setUi({ sheet: { type: "edit", isNew: true, draft, ...(from ? { swap: from.id } : {}) } });
    },

    stepWeight(id: string, direction: 1 | -1) {
      const weight = num(exerciseIn(get().data, id)?.weight);
      if (weight != null)
        editExercise(id, (exercise) => {
          exercise.weight = fmt(Math.max(0, weight + direction * exercise.step));
        });
    },
    setWeight(id: string, weight: string) {
      editExercise(id, (exercise) => {
        exercise.weight = weight;
      });
    },
    pickSet(id: string, setIndex: number) {
      const pick = get().ui.pick;
      setUi({
        pick:
          pick?.exercise === id && pick.set === setIndex ? null : { exercise: id, set: setIndex },
      });
    },
    unpick() {
      setUi({ pick: null });
    },
    /** Reps for the picked set (null clears it); moves to the next empty set. Returns the rest to start, in seconds (0: none). */
    logReps(reps: number | null) {
      const pick = get().ui.pick;
      let restSeconds = 0;
      if (pick)
        editExercise(pick.exercise, (exercise, workout, ui) => {
          const { fresh, next } = logRep(workout, exercise, pick.set, reps);
          if (fresh) restSeconds = exercise.rest;
          ui.pick = next >= 0 ? { exercise: exercise.id, set: next } : null;
        });
      return restSeconds;
    },
    addSetToday(id: string) {
      editExercise(id, (exercise, _workout, ui) => {
        addSet(exercise);
        ui.pick = { exercise: id, set: setCount(exercise) - 1 };
      }); // open the new set's pad
    },
    removePickedSet() {
      const pick = get().ui.pick;
      if (pick)
        editExercise(pick.exercise, (exercise, workout, ui) => {
          removeSet(exercise, pick.set);
          if (!tally(workout).done) workout.started = null;
          ui.pick = null;
        });
    },
    setNote(id: string, setIndex: number, text: string) {
      editExercise(id, (exercise) => {
        pad(exercise.todayNotes, setIndex + 1);
        exercise.todayNotes[setIndex] = text.trim() ? text : null; // as typed: a redraw mid-word must not eat the space; trimmed when saved
      });
    },
    /** A different weight for one set (drop set); the set's planned weight or "" means none. */
    setSetWeight(id: string, setIndex: number, typed: string) {
      editExercise(id, (exercise) => {
        const text = typed.trim(),
          weight = num(text);
        pad(exercise.todayWs, setCount(exercise));
        exercise.todayWs[setIndex] =
          text === "" || text === planWeightOf(exercise, setIndex)
            ? null
            : weight != null
              ? fmt(weight)
              : text;
      });
    },
    /** The weight change for one set next time, as typed: "+2.5", "-5" or "55". Finishing puts it into the plan. */
    setNextChange(id: string, setIndex: number, text: string) {
      editExercise(id, (exercise) => {
        pad(exercise.todayNext, setIndex + 1);
        exercise.todayNext[setIndex] = text.trim() ? text : null;
      });
    },
    pickMachine(id: string, machine: string) {
      editExercise(id, (exercise) => {
        exercise.todayM = machineOf(exercise) === machine ? "" : machine;
      }); // the picked one again: none
    },
    unskip(id: string) {
      editExercise(id, (exercise) => {
        exercise.skip = false;
      });
    },
    finishWorkout() {
      if (!workoutIn(get().data)) return;
      edit((data, ui) => {
        const workout = workoutIn(data)!,
          done = summary(workout);
        finish(data, workout);
        ui.pick = null;
        ui.sheet = { type: "done", summary: done };
      });
    },

    /** Save the Edit exercise sheet's fields. */
    saveEditedExercise(fields: ExerciseForm) {
      const sheet = get().ui.sheet;
      if (
        sheet?.type !== "edit" ||
        !workoutIn(get().data) ||
        !(sheet.isNew ? sheet.draft : sheet.id && exerciseIn(get().data, sheet.id))
      )
        return;
      edit((data, ui) => {
        const workout = workoutIn(data)!,
          original = sheet.isNew ? sheet.draft! : exerciseIn(data, sheet.id!)!;
        saveExercise(data, workout, original, fields, {
          isNew: sheet.isNew,
          swap: sheet.swap ?? null,
        });
        ui.sheet = null;
      });
    },
    /** Open the sheet for an exercise that replaces the one being edited, for today only. */
    swapExercise() {
      const id = sheetExercise();
      if (id) actions.newExercise(id);
    },
    skipExercise() {
      const id = sheetExercise();
      if (id)
        editExercise(id, (exercise, _workout, ui) => {
          // its logged sets are kept for Undo
          exercise.skip = true;
          ui.sheet = null;
          if (ui.pick?.exercise === id) ui.pick = null;
        });
    },
    moveExercise(direction: 1 | -1) {
      const id = sheetExercise();
      if (id)
        editExercise(id, (exercise, workout) => {
          const from = workout.exercises.indexOf(exercise),
            to = from + direction;
          if (to >= 0 && to < workout.exercises.length) {
            workout.exercises.splice(from, 1);
            workout.exercises.splice(to, 0, exercise);
          }
        });
    },
    deleteExercise() {
      const id = sheetExercise();
      if (!actions.sure("delex") || !id) return;
      editExercise(id, (exercise, workout, ui) => {
        workout.exercises.splice(workout.exercises.indexOf(exercise), 1);
        ui.sheet = null;
      });
    },
    deleteWorkout() {
      if (!actions.sure("delw") || !workoutIn(get().data)) return;
      edit((data, ui) => {
        data.workouts.splice(data.workouts.indexOf(workoutIn(data)!), 1);
        data.active = data.workouts[0]?.id ?? null;
        ui.sheet = null;
      });
    },
    renameWorkout(name: string) {
      if (workoutIn(get().data))
        edit((data) => {
          workoutIn(data)!.name = name.trim() || "Workout";
        });
    },

    editSession(index: number) {
      const session = get().data.sessions[index];
      if (session) setUi({ sheet: { type: "sess", session: index, draft: sessionForm(session) } });
    },
    /** A field of the Edit session sheet as typed: the date or workout name, or one row's field. */
    setSessionField(field: string, value: string, row?: number) {
      const sheet = sessionSheet();
      if (!sheet) return;
      const draft = structuredClone(sheet.draft);
      const target = (row == null ? draft : draft.items[row]) as
        | Record<string, unknown>
        | undefined;
      if (target) target[field] = value;
      setUi({ sheet: { ...sheet, draft } });
    },
    removeSessionRow(row: number) {
      const sheet = sessionSheet();
      if (!sheet) return;
      const draft = structuredClone(sheet.draft);
      draft.items.splice(row, 1);
      setUi({ sheet: { ...sheet, draft } });
    },
    /** Returns the message to show, or null when there is no session sheet. */
    saveSession() {
      const sheet = sessionSheet();
      if (!sheet) return null;
      const next = sessionFrom(sheet.draft);
      if ("error" in next) return next.error;
      edit((data, ui) => {
        replaceSession(data, sheet.session, next);
        ui.sheet = { type: "history" };
      });
      return "Session saved";
    },
    deleteSession() {
      const sheet = sessionSheet();
      if (!sheet || !actions.sure("delsess")) return null;
      edit((data, ui) => {
        replaceSession(data, sheet.session, null);
        ui.sheet = { type: "history" };
      });
      return "Session deleted";
    },

    /**
     * Import what was pasted: "new" adds it, "this" replaces the open workout, "all" every workout (history is kept).
     * Replacing asks for a second tap first. Returns the message to show, or null while waiting for that tap.
     */
    importText(text: string, mode: "new" | "this" | "all") {
      const imported = parseImport(text);
      const replaces =
        mode === "all"
          ? !!imported && !("history" in imported)
          : mode === "this" && !!imported && !("plan" in imported) && !("history" in imported);
      if (replaces && !actions.sure(mode === "all" ? "impall" : "imprep")) return null;
      const data = structuredClone(get().data),
        result = runImport(data, workoutIn(data), imported, mode);
      if ("error" in result) return result.error; // and nothing changed
      store.setState((current) => ({
        data: result.state ?? data,
        ui: { ...current.ui, sheet: null, pick: null },
      }));
      return result.text;
    },
    /** Swap in all new data (a restored copy). */
    replaceData(data: State) {
      store.setState((current) => ({
        data,
        ui: { ...current.ui, sheet: null, pick: null, backups: null },
      }));
    },
  };
  return { store, actions };
}
export type AppStore = ReturnType<typeof createAppStore>["store"];
