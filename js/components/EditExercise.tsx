// Edit an exercise of the open workout, or add a new one.
import { useApp, actions } from "../state";
import { setsText, planWeightOf } from "../model";
import type { Exercise, ExerciseForm } from "../model";
import type { Sheet as SheetState } from "../store";
import { notesLine } from "../ui";
import { Title } from "./Title";
import { Row } from "./Row";
import { Chart } from "./Chart";

export function EditExercise() {
  const sheet = useApp((state) => state.ui.sheet) as Extract<SheetState, { type: "edit" }>;
  const confirm = useApp((state) => state.ui.confirm);
  const data = useApp((state) => state.data);
  const exercise: Exercise | undefined = sheet.isNew
    ? sheet.draft
    : data.workouts
        .find((workout) => workout.id === data.active)
        ?.exercises.find((candidate) => candidate.id === sheet.id);
  if (!exercise) return null;
  const save = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget),
      value = (name: string) => String(form.get(name) ?? "");
    const names = [
      "name",
      "tag",
      "weight",
      "step",
      "rest",
      "sets",
      "min",
      "max",
      "machines",
      "setWeights",
    ] as const;
    const fields = Object.fromEntries(names.map((name) => [name, value(name)])) as Omit<
      ExerciseForm,
      "temp"
    >;
    actions.saveEditedExercise({ ...fields, temp: form.has("temp") });
  };
  return (
    <>
      <Title
        text={sheet.swap ? "Swap for today" : sheet.isNew ? "Add an exercise" : "Edit exercise"}
      />
      <form onSubmit={save}>
        <label>
          Name
          <input type="text" name="name" defaultValue={exercise.name} />
        </label>
        <div className="grid2">
          <label>
            Weight
            <input
              type="text"
              name="weight"
              defaultValue={exercise.weight}
              placeholder="50, or “light”"
            />
          </label>
          <label>
            Step for − and +
            <input
              type="number"
              name="step"
              inputMode="decimal"
              step="any"
              defaultValue={exercise.step}
            />
          </label>
        </div>
        <div className="grid3">
          <label>
            Sets
            <input type="number" name="sets" inputMode="numeric" defaultValue={exercise.sets} />
          </label>
          <label>
            Reps from
            <input type="number" name="min" inputMode="numeric" defaultValue={exercise.min} />
          </label>
          <label>
            Reps to
            <input type="number" name="max" inputMode="numeric" defaultValue={exercise.max} />
          </label>
        </div>
        <label>
          Weight per set (optional, for drop sets)
          <input
            type="text"
            name="setWeights"
            defaultValue={
              exercise.setWeights.length
                ? Array.from({ length: exercise.sets }, (_, setIndex) =>
                    planWeightOf(exercise, setIndex),
                  ).join(", ")
                : ""
            }
            placeholder="50, 50, 40"
          />
        </label>
        <label>
          Rest between sets, in seconds (0 for no timer)
          <input type="number" name="rest" inputMode="numeric" defaultValue={exercise.rest} />
        </label>
        <label>
          Kind
          <select name="tag" defaultValue={exercise.tag}>
            <option value="">Main lift</option>
            <option value="warmup">Warm-up</option>
            <option value="optional">Optional</option>
          </select>
        </label>
        <label>
          Machines (optional)
          <input
            type="text"
            name="machines"
            defaultValue={exercise.machines.join(", ")}
            placeholder="Cable, Smith machine"
          />
        </label>
        {sheet.isNew && (
          <label className="check">
            <input
              type="checkbox"
              name="temp"
              defaultChecked={!!sheet.swap}
              disabled={!!sheet.swap}
            />{" "}
            Only for today’s session
          </label>
        )}
        <div className="row">
          <button className="btn solid" type="submit">
            Save exercise
          </button>
        </div>
      </form>
      {!sheet.isNew && (
        <>
          <div className="row">
            <button className="btn" onClick={() => actions.moveExercise(-1)}>
              Move up
            </button>
            <button className="btn" onClick={() => actions.moveExercise(1)}>
              Move down
            </button>
            <button className="btn danger" onClick={actions.deleteExercise}>
              {confirm === "delex" ? "Tap again to delete" : "Delete"}
            </button>
          </div>
          {!exercise.temp && (
            <>
              <div className="row">
                <button className="btn" onClick={actions.swapExercise}>
                  Swap for today
                </button>
                <button className="btn" onClick={actions.skipExercise}>
                  Skip today
                </button>
              </div>
              <p className="note">
                Both last for this session only; finishing the workout brings the exercise back.
              </p>
            </>
          )}
          <Chart log={exercise.log} />
          {exercise.log.length > 0 && (
            <>
              <h3>History</h3>
              {exercise.log.slice(0, 8).map((result, index) => (
                <Row
                  key={index}
                  left={result.d + (result.m ? " · " + result.m : "")}
                  right={setsText(result.r || [], result.ws, result.w)}
                  note={notesLine(result.notes)}
                />
              ))}
            </>
          )}
        </>
      )}
    </>
  );
}
