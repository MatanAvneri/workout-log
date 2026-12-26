// The summary shown after finishing a workout.
import { duration } from "../model";
import type { Sheet as SheetState } from "../store";
import { plural } from "../ui";
import { Title } from "./Title";
import { Row } from "./Row";

export function Done({ summary }: { summary: Extract<SheetState, { type: "done" }>["summary"] }) {
  return (
    <>
      <Title text="Workout saved" />
      <p className="note">
        {plural(summary.exercises, "exercise")}, {plural(summary.sets, "set")}
        {summary.min ? ", " + duration(summary.min) : ""}.
      </p>
      {summary.items.length ? (
        <>
          <h3>Better than last time</h3>
          {summary.items.map((item) => (
            <Row key={item.n} left={item.n} right={item.text} />
          ))}
        </>
      ) : (
        <p className="note">Same as last time across the board. Steady counts too.</p>
      )}
      {summary.next.length > 0 && (
        <>
          <h3>Next time</h3>
          {summary.next.map((item) => (
            <Row key={item.n} left={item.n} right={item.text} />
          ))}
        </>
      )}
    </>
  );
}
