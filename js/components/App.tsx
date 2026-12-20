// The whole app: the page, then a sheet over it or the dock at the bottom, and the toast.
import { useEffect, useLayoutEffect } from "react";
import { useApp, shouldStayAwake } from "../state";
import { keepAwake } from "../timer";
import { WorkoutPage } from "./WorkoutPage";
import { Dock } from "./Dock";
import { Sheet } from "./Sheet";

export function App() {
  const sheet = useApp((state) => state.ui.sheet);
  const pick = useApp((state) => state.ui.pick);
  const toastText = useApp((state) => state.ui.toast);
  const awake = useApp(shouldStayAwake);
  useLayoutEffect(() => {
    // before the scroll is settled: picking adds room below the page for the pad
    document.body.classList.toggle("locked", !!sheet);
    document.body.classList.toggle("picking", !sheet && !!pick);
  }, [sheet, pick]);
  useEffect(() => keepAwake(awake), [awake]);
  return (
    <>
      <main id="app">
        <WorkoutPage />
      </main>
      <div id="layer">{sheet ? <Sheet sheet={sheet} /> : <Dock />}</div>
      <div className="toast glass" role="status" hidden={!toastText}>
        {toastText}
      </div>
    </>
  );
}
