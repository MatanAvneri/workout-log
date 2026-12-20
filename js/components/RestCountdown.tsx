// The rest countdown between sets, with buttons to shorten, lengthen or skip it.
import { clock } from "../model";
import { addRest, stopRest } from "../timer";
import type { RestTimer } from "../timer";

/** Rest countdown; the timer renews it in the store every quarter second. */
export function RestCountdown({ timer }: { timer: RestTimer }) {
  if (timer.over) {
    return (
      <div className="rest over glass" role="status">
        <span className="t">Rest over</span>
        <button onClick={stopRest}>OK</button>
      </div>
    );
  }
  const left = Math.max(0, Math.ceil((timer.until - Date.now()) / 1000));
  return (
    <div
      className="rest glass"
      role="timer"
      style={{ "--p": ((100 * left) / timer.total).toFixed(1) + "%" } as React.CSSProperties}
    >
      <span className="t">
        Rest <b className="num">{clock(left)}</b>
      </span>
      <button aria-label="15 seconds less" onClick={() => addRest(-15)}>
        −15
      </button>
      <button aria-label="30 seconds more" onClick={() => addRest(30)}>
        +30
      </button>
      <button onClick={stopRest}>Skip</button>
    </div>
  );
}
