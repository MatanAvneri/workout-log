// Manage: rename, export, import and delete workouts, the account, and updating the app.
import { useState } from "react";
import { useApp, actions, store, toast } from "../state";
import { today } from "../model";
import { tableText, planText } from "../io";
import { signIn, signOut } from "../cloud";
import { flush } from "../sync";
import { copy } from "../ui";
import { Title } from "./Title";
import { Backups } from "./Backups";

function saveBackupFile() {
  const name = "workouts-backup-" + today() + ".json";
  const file = new File([JSON.stringify(store.getState().data, null, 1)], name, {
    type: "application/json",
  });
  if (navigator.canShare?.({ files: [file] })) {
    // iOS: share sheet -> Save to Files
    navigator.share({ files: [file] }).catch(() => {});
    return;
  }
  const link = document.createElement("a");
  link.href = URL.createObjectURL(file);
  link.download = name;
  link.click();
}

/** Throw away the cached app files and reload; the data in localStorage is not touched. */
async function updateApp() {
  flush();
  try {
    await fetch("index.html?fresh=" + Date.now(), { cache: "no-store" }); // would the reload work?
  } catch {
    toast("You’re offline. Try again with a connection.");
    return;
  }
  try {
    for (const cache of await caches.keys()) await caches.delete(cache);
    await (await navigator.serviceWorker?.getRegistration())?.update();
  } catch {}
  location.reload();
}

export function Manage() {
  const data = useApp((state) => state.data);
  const ui = useApp((state) => state.ui);
  const [pasted, setPasted] = useState("");
  const workout = data.workouts.find((candidate) => candidate.id === data.active) ?? null;
  const armed = (key: string, yes: string, no: string) => (ui.confirm === key ? yes : no);
  const runImport = (mode: "new" | "this" | "all") => toast(actions.importText(pasted, mode));
  const table = workout ? tableText(workout) : "";
  return (
    <>
      <Title text="Workouts and backup" />
      {workout && (
        <>
          <label>
            Name of this workout
            <input
              type="text"
              defaultValue={workout.name}
              onBlur={(event) =>
                event.currentTarget.value !== workout.name &&
                actions.renameWorkout(event.currentTarget.value)
              }
            />
          </label>
          <h3>Export</h3>
          <textarea id="exp" readOnly value={table} />
          <div className="row">
            <button
              className="btn"
              onClick={() =>
                copy(table, "Table copied", () => {
                  (document.getElementById("exp") as HTMLTextAreaElement | null)?.select();
                  toast("Select the text and copy it");
                })
              }
            >
              Copy table
            </button>
            <button className="btn" onClick={saveBackupFile}>
              Save backup file
            </button>
          </div>
          <p className="note">
            The table pastes straight into Notes. The backup file holds every workout with its
            history.
          </p>
          <div className="row">
            <button className="btn" onClick={() => copy(planText(data), "All workouts copied")}>
              Copy all workouts
            </button>
          </div>
          <p className="note">
            Every workout as one plan with DAY headings, for Replace all workouts.
          </p>
        </>
      )}
      <h3>Import</h3>
      <textarea
        value={pasted}
        onChange={(event) => setPasted(event.target.value)}
        placeholder="Paste one table, your whole plan with its DAY 1, DAY 2 headings, or copied history"
      />
      <input
        type="file"
        accept=".json,.txt,.csv,.tsv,text/plain,application/json"
        onChange={(event) => event.target.files?.[0]?.text().then(setPasted)}
      />
      <div className="row">
        <button className="btn solid" onClick={() => runImport("new")}>
          Add as new workout
        </button>
        {workout && (
          <button className="btn" onClick={() => runImport("this")}>
            {armed("imprep", "Tap again to replace", "Replace this workout")}
          </button>
        )}
        {workout && (
          <button className="btn" onClick={() => runImport("all")}>
            {armed("impall", "Tap again to replace all", "Replace all workouts")}
          </button>
        )}
      </div>
      <p className="note">
        A whole plan with DAY headings becomes one workout per day; a day whose name already exists
        is updated and keeps its history. A backup file replaces every workout. History copied from
        the History sheet is added to your sessions with Add or Replace this workout; sessions
        already here are skipped. Replace all workouts swaps every workout for the pasted plan and
        keeps your history: exercises with the same name keep their past sessions.
      </p>
      {workout && (
        <div className="row">
          <button className="btn danger" onClick={actions.deleteWorkout}>
            {armed("delw", `Tap again to delete “${workout.name}”`, "Delete this workout")}
          </button>
        </div>
      )}
      {ui.cloud && (
        <>
          <h3>Account</h3>
          {ui.user ? (
            <>
              <p className="note">Signed in as {ui.user}.</p>
              <div className="row">
                <button
                  className="btn"
                  onClick={() =>
                    signOut()
                      .then(() => toast("Signed out"))
                      .catch(() => {})
                  }
                >
                  Sign out
                </button>
              </div>
              <Backups ui={ui} />
            </>
          ) : (
            <div className="row">
              <button
                className="btn"
                onClick={
                  () =>
                    signIn() // straight from the tap with nothing awaited first, or Safari blocks the pop-up
                      .then((user) =>
                        toast("Signed in as " + (user.email || "your Google account")),
                      )
                      .catch((err) => toast("Sign-in didn’t finish: " + (err.code || err.message))) // the code helps tell an iPhone pop-up problem apart
                }
              >
                Sign in with Google
              </button>
            </div>
          )}
          <p className="note">
            Signed in, your workouts and history are also kept in your account and loaded on any
            phone you sign in on. They stay on this phone too, and the app works offline.
          </p>
        </>
      )}
      <h3>App</h3>
      <div className="row">
        <button className="btn" onClick={updateApp}>
          Update app
        </button>
      </div>
      <p className="note">
        Loads the newest version of the app. Your workouts and history stay on this phone.
      </p>
    </>
  );
}
