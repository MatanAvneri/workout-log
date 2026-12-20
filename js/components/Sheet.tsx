import { useEffect, useRef } from "react";
import { actions } from "../state";
import type { Sheet as SheetState } from "../store";
import { Done } from "./Done";
import { EditExercise } from "./EditExercise";
import { Manage } from "./Manage";
import { EditSession } from "./EditSession";
import { History } from "./History";

/** The open sheet over a dimmed page. Tapping the dimmed part or swiping the sheet down closes it. */
export function Sheet({ sheet }: { sheet: SheetState }) {
  const ref = useRef<HTMLDivElement>(null);
  useSwipeToClose(ref);
  const body =
    sheet.type === "history" ? (
      <History />
    ) : sheet.type === "sess" ? (
      <EditSession />
    ) : sheet.type === "edit" ? (
      <EditExercise />
    ) : sheet.type === "done" ? (
      <Done summary={sheet.summary} />
    ) : (
      <Manage />
    );
  const id = "id" in sheet ? sheet.id : "session" in sheet ? sheet.session : "";
  return (
    <div
      className="veil fresh"
      onClick={(event) => event.target === event.currentTarget && actions.closeSheet()}
    >
      {/* keyed by what it shows, so opening another sheet starts from fresh fields */}
      <div
        key={sheet.type + ":" + (id ?? "")}
        ref={ref}
        className="sheet glass"
        role="dialog"
        aria-modal="true"
      >
        {body}
      </div>
    </div>
  );
}

/** Swipe a sheet down to close it. Starts only when it is scrolled to its top, so scrolling the content still works. */
function useSwipeToClose(ref: React.RefObject<HTMLDivElement | null>) {
  useEffect(() => {
    const sheet = ref.current;
    if (!sheet) return;
    let drag: { startY: number; distance: number } | null = null;
    const start = (event: TouchEvent) => {
      if (
        sheet.scrollTop > 0 ||
        (event.target as Element).closest("textarea") ||
        event.touches.length > 1
      )
        return;
      drag = { startY: event.touches[0].clientY, distance: 0 };
    };
    const move = (event: TouchEvent) => {
      if (!drag) return;
      drag.distance = event.touches[0].clientY - drag.startY;
      if (drag.distance < 0) {
        // finger went up: that's a scroll
        sheet.style.transform = "";
        drag = null;
        return;
      }
      if (event.cancelable) event.preventDefault();
      sheet.style.transition = "none";
      sheet.style.transform = `translateY(${drag.distance}px)`;
    };
    const end = () => {
      if (!drag) return;
      const close = drag.distance > 90;
      drag = null;
      sheet.style.transition = "transform .2s ease-out";
      sheet.style.transform = close ? "translateY(100%)" : "";
      if (close) setTimeout(() => actions.closeSheet(), 180);
    };
    sheet.addEventListener("touchstart", start, { passive: true });
    sheet.addEventListener("touchmove", move, { passive: false }); // not passive, so it can stop the page scrolling
    sheet.addEventListener("touchend", end);
    sheet.addEventListener("touchcancel", end);
    return () => {
      sheet.removeEventListener("touchstart", start);
      sheet.removeEventListener("touchmove", move);
      sheet.removeEventListener("touchend", end);
      sheet.removeEventListener("touchcancel", end);
    };
  });
}
