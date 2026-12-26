// One exercise of the open workout: its weight, machines, today's sets and the advice for next time.
import { actions } from "../state";
import { fmt, num, range, hint, setCount, machineOf, lastTime, nextWeights } from "../model";
import type { Exercise } from "../model";
import type { Pick } from "../store";

const selectAll = (event: React.FocusEvent<HTMLInputElement>) => event.currentTarget.select(); // typing replaces the old weight

export function ExerciseCard({ exercise, pick }: { exercise: Exercise; pick: Pick | null }) {
  const id = exercise.id;
  const weight = num(exercise.weight);
  const picked = pick?.exercise === id ? pick.set : -1;
  const edit = () => actions.openSheet({ type: "edit", id });
  if (exercise.skip) {
    return (
      <section className="card ex skipped">
        <div className="head">
          <p className="name">
            <b>{exercise.name}</b>
            <span>Skipped today</span>
          </p>
          <button className="link" onClick={() => actions.unskip(id)}>
            Undo
          </button>
        </div>
      </section>
    );
  }
  const count = setCount(exercise);
  const previous = lastTime(exercise);
  const machine = machineOf(exercise);
  const advice = hint(exercise);
  const lastNote = picked >= 0 ? exercise.last?.notes?.[picked] : null;
  const ownWeight = picked >= 0 ? (exercise.todayWs[picked] ?? "") : "";
  const nextWeight = picked >= 0 ? nextWeights(exercise).get(picked) : undefined;
  /** The weight set setIndex is done at when it isn't the exercise's: today's own, else the plan's. */
  const setWeight = (setIndex: number) =>
    exercise.todayWs[setIndex] ?? exercise.setWeights[setIndex] ?? null;

  return (
    <section className="card ex">
      <div className="head">
        <button className="name" onClick={edit}>
          <b>
            {exercise.temp && <span className="tag">Today only</span>}
            {exercise.tag && (
              <span className="tag">{exercise.tag === "warmup" ? "Warm-up" : "Optional"}</span>
            )}
            {exercise.name}
          </b>
          <span>
            {count} × {range(exercise)}
          </span>
        </button>
        {weight != null ? (
          <div className="wt">
            <button
              className="step"
              aria-label="Less weight"
              onClick={() => actions.stepWeight(id, -1)}
            >
              −
            </button>
            <input
              key={exercise.weight} // a new weight from − + or a hint resets what is shown
              className="val num"
              type="number"
              inputMode="decimal"
              step="any"
              min="0"
              defaultValue={fmt(weight)}
              aria-label="Weight"
              onFocus={selectAll}
              onBlur={(event) => {
                const typed = parseFloat(event.currentTarget.value);
                if (!(typed >= 0)) event.currentTarget.value = fmt(weight); // not a weight: put the old one back
                else if (fmt(typed) !== exercise.weight) actions.setWeight(id, fmt(typed));
              }}
            />
            <button
              className="step"
              aria-label="More weight"
              onClick={() => actions.stepWeight(id, 1)}
            >
              +
            </button>
          </div>
        ) : (
          <div className="wt txt">
            <button className="val" onClick={edit}>
              {exercise.weight || "Set weight"}
            </button>
          </div>
        )}
      </div>
      {exercise.machines.length > 0 && (
        <div className="machines">
          {exercise.machines.map((name) => (
            <button
              key={name}
              className="mach"
              aria-pressed={name === machine}
              onClick={() => actions.pickMachine(id, name)}
            >
              {name}
            </button>
          ))}
        </div>
      )}
      <div className="sets">
        {Array.from({ length: count }, (_, setIndex) => {
          const reps = exercise.today[setIndex];
          const tone =
            reps == null
              ? "empty"
              : reps >= exercise.max
                ? "top"
                : reps < exercise.min && !setWeight(setIndex)
                  ? "low"
                  : "";
          return (
            <button
              key={setIndex}
              className={["set", tone, picked === setIndex ? "on" : ""].join(" ")}
              aria-label={
                "Set " +
                (setIndex + 1) +
                (reps == null ? ", not logged" : ", " + reps + " reps") +
                (exercise.todayNext[setIndex] ? ", weight changes next time" : "")
              }
              onClick={() => actions.pickSet(id, setIndex)}
            >
              <small>
                Set {setIndex + 1}
                {setWeight(setIndex) ? " · " + setWeight(setIndex) : ""}
                {exercise.todayNotes[setIndex] ? " ✎" : ""}
                {exercise.todayNext[setIndex] ? " ↗" : ""}
              </small>
              <span className="num">{reps ?? previous?.r[setIndex] ?? "–"}</span>
            </button>
          );
        })}
        {count < 10 && (
          <button
            className="set more"
            aria-label="Add a set for today"
            onClick={() => actions.addSetToday(id)}
          >
            +
          </button>
        )}
      </div>
      {picked >= 0 && (
        <>
          <label className="setw">
            Different weight for set {picked + 1}
            <input
              key={picked + ":" + ownWeight}
              type={weight != null ? "number" : "text"}
              inputMode="decimal"
              step="any"
              min="0"
              defaultValue={ownWeight}
              placeholder={
                exercise.setWeights[picked] ?? exercise.todayWs[picked - 1] ?? exercise.weight
              }
              onFocus={selectAll}
              onBlur={(event) => {
                if (event.currentTarget.value !== ownWeight)
                  actions.setSetWeight(id, picked, event.currentTarget.value);
              }}
            />
          </label>
          <label className="setw">
            Next time, set {picked + 1}
            {nextWeight ? " → " + nextWeight : ""}
            <input
              type="text"
              value={exercise.todayNext[picked] ?? ""}
              placeholder="+2.5, −5 or 55"
              onChange={(event) => actions.setNextChange(id, picked, event.target.value)} // saved while typing, like the note
            />
          </label>
          {count > 1 && (
            <button className="link drop" onClick={() => actions.removePickedSet()}>
              Remove set {picked + 1} for today
            </button>
          )}
          <input
            className="note-in"
            type="text"
            value={exercise.todayNotes[picked] ?? ""}
            placeholder={lastNote ? "Last time: " + lastNote : "Note for set " + (picked + 1)}
            aria-label={"Note for set " + (picked + 1)}
            onChange={(event) => actions.setNote(id, picked, event.target.value)} // saved while typing, so leaving the app mid-word keeps it
          />
        </>
      )}
      {advice && (
        <div className={"hint " + advice.tone}>
          <p>{advice.text}</p>
          {advice.to && (
            <button onClick={() => actions.setWeight(id, advice.to!)}>Set {advice.to}</button>
          )}
        </div>
      )}
    </section>
  );
}
