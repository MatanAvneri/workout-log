// What floats at the bottom while no sheet is open: the rest timer, and the rep pad or the Finish bar.
import { useApp, actions } from "../state";
import { tally } from "../model";
import { stopRest } from "../timer";
import { RepPad } from "./RepPad";
import { RestCountdown } from "./RestCountdown";

export function Dock() {
  const data = useApp((state) => state.data);
  const pick = useApp((state) => state.ui.pick);
  const rest = useApp((state) => state.ui.rest);
  const workout = data.workouts.find((candidate) => candidate.id === data.active) ?? null;
  const { done, total } = tally(workout);
  const picked = pick && workout?.exercises.find((exercise) => exercise.id === pick.exercise);
  if (!rest && !picked && !done) return null;
  return (
    <div className="dock">
      {rest && <RestCountdown timer={rest} />}
      {pick && picked ? (
        <RepPad exercise={picked} setIndex={pick.set} />
      ) : (
        done > 0 && (
          <div className="bar glass">
            <button
              className="primary"
              onClick={() => {
                stopRest();
                actions.finishWorkout();
              }}
            >
              Finish workout · {done} of {total} sets
            </button>
          </div>
        )
      )}
    </div>
  );
}
