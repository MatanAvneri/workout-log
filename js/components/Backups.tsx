import { actions, store, toast } from "../state";
import { today, normState } from "../model";
import type { Ui } from "../store";
import { listBackups, readBackup, saveBackup } from "../cloud";
import { flush } from "../sync";
import { niceDate } from "../ui";

function loadBackups() {
  actions.setUi({ backups: "loading" });
  listBackups()
    .then((ids) => actions.setUi({ backups: ids }))
    .catch((err) => {
      actions.setUi({ backups: null });
      toast("Couldn’t load the copies: " + err.message);
    });
}

function restore(id: string) {
  if (!actions.sure("restore:" + id)) return;
  const now = new Date();
  const stamp =
    today() +
    "-before-restore-" +
    String(now.getHours()).padStart(2, "0") +
    String(now.getMinutes()).padStart(2, "0");
  flush();
  saveBackup(stamp, JSON.stringify(store.getState().data), Date.now()) // keep what is being replaced, so a restore can be undone too
    .then(() => readBackup(id))
    .then((saved) => {
      if (!saved) throw new Error("that copy is empty");
      actions.replaceData(normState(JSON.parse(saved))); // saved here and, a few seconds later, to the account
      toast("Restored the copy from " + id);
    })
    .catch((err) => toast("Restore didn’t finish: " + err.message));
}

/** The account's dated copies: one per day, plus one saved just before each restore. */
export function Backups({ ui }: { ui: Ui }) {
  if (ui.backups === "loading") return <p className="note">Loading earlier copies…</p>;
  if (!Array.isArray(ui.backups)) {
    return (
      <div className="row">
        <button className="btn" onClick={loadBackups}>
          Earlier copies
        </button>
      </div>
    );
  }
  if (!ui.backups.length)
    return (
      <p className="note">
        No earlier copies yet. One is kept for each day the app saves to your account.
      </p>
    );
  return (
    <>
      <p className="note">
        One copy per day, the last 30. Restoring replaces your workouts and history with that copy;
        what it replaces is kept as a copy too.
      </p>
      {ui.backups.map((id) => {
        const [, date] = id.match(/^(\d{4}-\d{2}-\d{2})/) || [];
        const label =
          niceDate(date || id) +
          (id.includes("before-restore")
            ? " · before a restore at " + id.slice(-4, -2) + ":" + id.slice(-2)
            : "");
        return (
          <p className="sess" key={id}>
            <span>{label}</span>
            <button className="link" onClick={() => restore(id)}>
              {ui.confirm === "restore:" + id ? "Tap again to restore" : "Restore"}
            </button>
          </p>
        );
      })}
    </>
  );
}
