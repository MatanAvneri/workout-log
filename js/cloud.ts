// Optional Google sign-in through Firebase. The SDK loads only when needed, so the app keeps working
// offline and without an account. The config below is public by design: who can read what is set by
// the Firestore rule in the README, not by keeping this secret.
export const FIREBASE = { // the web app config from the Firebase console (Analytics left out on purpose)
  apiKey: "AIzaSyBgpAeTaD2bTjMUXnoqZmCO99szQ99EwBs",
  authDomain: "workout-log-161b0.firebaseapp.com",
  projectId: "workout-log-161b0",
  storageBucket: "workout-log-161b0.firebasestorage.app",
  messagingSenderId: "694793202939",
  appId: "1:694793202939:web:245b63ea296663e94a145e",
};
const V = "https://www.gstatic.com/firebasejs/13.4.0/";

// The few parts of the Firebase SDK used here; it is loaded from Google at runtime, so it has no package types.
export type User = { uid: string; email: string | null; getIdToken(): Promise<string> };
type Auth = { currentUser: User | null };
type AuthSdk = {
  getAuth(app: unknown): Auth;
  signInWithPopup(auth: Auth, provider: unknown): Promise<{ user: User }>;
  GoogleAuthProvider: new () => unknown;
  signOut(auth: Auth): Promise<void>;
  onAuthStateChanged(auth: Auth, cb: (u: User | null) => void): void;
};
let A: AuthSdk | undefined, auth: Auth; // the auth SDK and its instance, once loaded

async function sdk(): Promise<AuthSdk> {
  if (!FIREBASE) throw new Error("Sign-in isn’t set up");
  const [{ initializeApp }, a]: [{ initializeApp(c: typeof FIREBASE): unknown }, AuthSdk] = await Promise.all([import(/* @vite-ignore */ V + "firebase-app.js"), import(/* @vite-ignore */ V + "firebase-auth.js")]);
  auth ??= a.getAuth(initializeApp(FIREBASE));
  return (A = a);
}

/**
 * Opens Google's sign-in pop-up. Must run straight from the tap with nothing awaited first,
 * or Safari blocks the pop-up; watchUser has loaded the SDK by then.
 */
export function signIn() {
  if (!A) return Promise.reject(new Error("No connection to Google. Try again when online."));
  return A.signInWithPopup(auth, new A.GoogleAuthProvider()).then((r) => r.user);
}
export async function signOut() { const a = await sdk(); await a.signOut(auth); }
/** Loads the SDK, then calls back with the user (or null) now and whenever it changes. Quiet when offline. */
export async function watchUser(cb: (u: User | null) => void) {
  if (!FIREBASE) return;
  try { const a = await sdk(); a.onAuthStateChanged(auth, cb); } catch {}
}

/** The signed-in account's id, or null. */
export const accountId = () => auth?.currentUser?.uid ?? null;

// The account's copy is one Firestore document, users/{uid}: { data: the whole state as JSON, at: ms }.
// Dated copies sit under it in users/{uid}/backups/{YYYY-MM-DD}, same fields.
// Plain REST with the sign-in token; the access rule in the README limits it to its own account.
/** path is below users/{uid}, e.g. "/backups/2026-12-08". Returns the parsed document, or null when there is none. */
async function doc(method: "GET" | "PATCH" | "DELETE", body?: string, path = "", query = ""): Promise<any> {
  const u = auth?.currentUser;
  if (!u) throw new Error("Not signed in");
  const url = `https://firestore.googleapis.com/v1/projects/${FIREBASE.projectId}/databases/(default)/documents/users/${u.uid}${path}`;
  const r = await fetch(url + (method === "PATCH" ? "?updateMask.fieldPaths=data&updateMask.fieldPaths=at" : query), {
    method, body, headers: { Authorization: "Bearer " + (await u.getIdToken()), "Content-Type": "application/json" },
  });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error("Online copy error " + r.status);
  return r.json();
}
/** { data, at } from the account, or null when it has none yet. */
export async function pullRemote(): Promise<{ data: string; at: number } | null> {
  const d = await doc("GET");
  return d?.fields?.data ? { data: d.fields.data.stringValue, at: Number(d.fields.at?.integerValue || 0) } : null;
}
export async function pushRemote(data: string, at: number) {
  await doc("PATCH", fieldsOf(data, at));
}

const fieldsOf = (data: string, at: number) => JSON.stringify({ fields: { data: { stringValue: data }, at: { integerValue: String(at) } } });
/** Save a dated copy, e.g. id "2026-12-08"; saving again the same day replaces it. */
export async function saveBackup(id: string, data: string, at: number) { await doc("PATCH", fieldsOf(data, at), "/backups/" + id); }
/** Ids of the dated copies, newest first. */
export async function listBackups(): Promise<string[]> {
  const r = await doc("GET", undefined, "/backups", "?pageSize=300&mask.fieldPaths=at");
  return (r?.documents || []).map((d: { name: string }) => d.name.split("/").pop()).sort().reverse();
}
/** The data saved in one dated copy, as JSON text. */
export async function readBackup(id: string): Promise<string | null> { return (await doc("GET", undefined, "/backups/" + id))?.fields?.data?.stringValue ?? null; }
export async function deleteBackup(id: string) { await doc("DELETE", undefined, "/backups/" + id); }
