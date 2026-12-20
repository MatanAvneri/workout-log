// The page: header, workout tabs and one card per exercise of the open workout.
import { useApp, actions } from "../state";
import { ExerciseCard } from "./ExerciseCard";

export function WorkoutPage() {
  const data = useApp((state) => state.data);
  const pick = useApp((state) => state.ui.pick);
  const status = useApp((state) => state.ui.status);
  const workout = data.workouts.find((candidate) => candidate.id === data.active) ?? null;
  return (
    <>
      <header className="hdr">
        <div className="title">
          <h1>{workout ? workout.name : "Workouts"}</h1>
          <p className="status">{status}</p>
        </div>
        <button className="chip" onClick={() => actions.openSheet({ type: "history" })}>
          History
        </button>
        <button className="chip" onClick={() => actions.openSheet({ type: "manage" })}>
          Manage
        </button>
      </header>
      {data.workouts.length > 0 && (
        <nav className="days glass">
          {data.workouts.map((tab, index) => (
            <button
              key={tab.id}
              className="day"
              aria-pressed={tab.id === data.active}
              onClick={() => {
                scrollTo(0, 0); // to the top first, so the page never shrinks under the scroll
                actions.openWorkout(tab.id);
              }}
            >
              <span className="n">{index + 1}</span>
              {tab.name}
            </button>
          ))}
        </nav>
      )}
      {workout ? (
        <>
          {workout.exercises.map((exercise) => (
            <ExerciseCard key={exercise.id} exercise={exercise} pick={pick} />
          ))}
          <button className="add" onClick={() => actions.newExercise()}>
            Add an exercise
          </button>
        </>
      ) : (
        <div className="card empty-state">
          <h2>No workouts yet</h2>
          <p>
            Paste your table from Notes, or import a backup file, and it becomes a workout you can
            log against.
          </p>
          <button className="primary" onClick={() => actions.openSheet({ type: "manage" })}>
            Import a workout
          </button>
        </div>
      )}
    </>
  );
}
