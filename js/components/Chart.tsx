import { fmt, topWeight } from "../model";
import type { Result } from "../model";
import { niceDate, shortDate } from "../ui";

/** Top weight per session, oldest to newest. The History list below it is the table view. */
export function Chart({ log }: { log: Result[] }) {
  const points = log
    .map((result) => ({ date: result.d, weight: topWeight(result) }))
    .filter((point) => point.weight > -Infinity)
    .reverse();
  if (points.length < 2) return null;
  const weights = points.map((point) => point.weight);
  const low = Math.min(...weights),
    high = Math.max(...weights);
  const WIDTH = 320,
    HEIGHT = 96;
  const xOf = (index: number) => 12 + (index * (WIDTH - 24)) / (points.length - 1);
  const yOf = (weight: number) =>
    high === low ? HEIGHT / 2 : HEIGHT - 14 - ((weight - low) / (high - low)) * (HEIGHT - 28);
  const first = points[0],
    last = points[points.length - 1];
  return (
    <>
      <h3>Top weight</h3>
      <div className="chart">
        <svg
          viewBox={"0 0 " + WIDTH + " " + HEIGHT}
          role="img"
          aria-label={`Top weight over the last ${points.length} sessions, from ${fmt(first.weight)} to ${fmt(last.weight)}`}
        >
          <polyline
            points={points
              .map((point, index) => xOf(index).toFixed(1) + "," + yOf(point.weight).toFixed(1))
              .join(" ")}
          />
          {points.map((point, index) => (
            <circle key={index} cx={xOf(index).toFixed(1)} cy={yOf(point.weight).toFixed(1)} r="4">
              <title>{niceDate(point.date) + ": " + fmt(point.weight)}</title>
            </circle>
          ))}
        </svg>
        <p className="axis">
          <span>
            {shortDate(first.date)} · <b>{fmt(first.weight)}</b>
          </span>
          <span>
            {shortDate(last.date)} · <b>{fmt(last.weight)}</b>
          </span>
        </p>
      </div>
    </>
  );
}
