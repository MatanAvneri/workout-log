import { actions } from "../state";
import { lastTime } from "../model";
import type { Exercise } from "../model";
import { startRest } from "../timer";

/** The rep pad: 1-40 within thumb reach, the target range tinted and last time's reps ringed. */
export function RepPad({ exercise, setIndex }: { exercise: Exercise; setIndex: number }) {
  const now = exercise.today[setIndex];
  const last = lastTime(exercise)?.r[setIndex];
  const log = (reps: number | null) => startRest(actions.logReps(reps)); // a newly logged set starts the rest timer
  return (
    <div className="pad glass" role="group" aria-label={"Reps for set " + (setIndex + 1)}>
      <p className="pad-h">
        <span>
          <b>{exercise.name}</b> · Set {setIndex + 1}
          {last != null ? " · last time " + last : ""}
        </span>
        {now != null && (
          <button className="link" onClick={() => log(null)}>
            Clear
          </button>
        )}
        <button className="link" onClick={() => actions.unpick()}>
          Done
        </button>
      </p>
      <div className="keys">
        {Array.from({ length: 40 }, (_, index) => {
          const reps = index + 1;
          const tint =
            (reps >= exercise.min && reps <= exercise.max ? " goal" : "") +
            (reps === last ? " last" : "") +
            (reps === now ? " cur" : "");
          return (
            <button
              key={reps}
              className={"num" + tint}
              aria-label={reps === last ? reps + ", last time" : undefined}
              onClick={() => log(reps)}
            >
              {reps}
            </button>
          );
        })}
      </div>
    </div>
  );
}
