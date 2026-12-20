import { Fragment } from "react";
import { useApp, actions, toast } from "../state";
import type { Sheet as SheetState } from "../store";

/** The edit sheet works on a draft (ui.sheet.draft), so removing a row keeps what was typed in the others. */
export function EditSession() {
  const sheet = useApp((state) => state.ui.sheet) as Extract<SheetState, { type: "sess" }>;
  const confirm = useApp((state) => state.ui.confirm);
  const draft = sheet.draft;
  const field = (
    row: number,
    key: "exercise" | "weight" | "reps" | "machine" | "notes",
    label: string,
    placeholder?: string,
  ) => (
    <label>
      {label}
      <input
        type="text"
        value={draft.items[row][key]}
        placeholder={placeholder}
        onChange={(event) => actions.setSessionField(key, event.target.value, row)}
      />
    </label>
  );
  return (
    <>
      <h2>
        Edit session
        <button className="link" onClick={() => actions.openSheet({ type: "history" })}>
          Cancel
        </button>
      </h2>
      <div className="grid2">
        <label>
          Date
          <input
            type="date"
            value={draft.date}
            onChange={(event) => actions.setSessionField("date", event.target.value)}
          />
        </label>
        <label>
          Workout
          <input
            type="text"
            value={draft.name}
            onChange={(event) => actions.setSessionField("name", event.target.value)}
          />
        </label>
      </div>
      {draft.items.map((item, row) => (
        <Fragment key={item.source}>
          <h3>
            <span>{item.exercise || "Exercise"}</span>
            <button className="link" onClick={() => actions.removeSessionRow(row)}>
              Remove
            </button>
          </h3>
          {field(row, "exercise", "Exercise")}
          <div className="grid2">
            {field(row, "weight", "Weight")}
            {field(row, "reps", "Reps", "12, 10, 6 @40")}
          </div>
          <div className="grid2">
            {field(row, "machine", "Machine")}
            {field(row, "notes", "Notes", "2: felt easy | 3: grip")}
          </div>
        </Fragment>
      ))}
      <div className="row">
        <button className="btn solid" onClick={() => toast(actions.saveSession())}>
          Save session
        </button>
      </div>
      <div className="row">
        <button className="btn danger" onClick={() => toast(actions.deleteSession())}>
          {confirm === "delsess" ? "Tap again to delete this session" : "Delete session"}
        </button>
      </div>
      <p className="note">
        “6 @40” is a set done at its own weight. Changes also update each exercise’s “Last time”.
      </p>
    </>
  );
}
