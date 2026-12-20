// Small helpers shared by the sheets: copying, and wording for counts, notes and dates.
import { toast } from "./state";

/** Copy to the clipboard; the fallback runs where the browser won't allow it. */
export function copy(
  text: string,
  done: string,
  fallback = () => toast("Copying isn’t allowed here. Use Save backup file under Manage."),
) {
  if (navigator.clipboard?.writeText)
    navigator.clipboard.writeText(text).then(() => toast(done), fallback);
  else fallback();
}

export const plural = (count: number, word: string) =>
  count + " " + word + (count === 1 ? "" : "s");
export const notesLine = (notes: (string | null)[] | undefined) =>
  (notes || [])
    .map((note, index) => (note ? "Set " + (index + 1) + ": " + note : ""))
    .filter(Boolean)
    .join(" · ");
export const parseDay = (date: string) => new Date(date + "T12:00:00");
export const niceDate = (date: string) =>
  isNaN(parseDay(date).getTime())
    ? date
    : parseDay(date).toLocaleDateString(undefined, {
        weekday: "short",
        day: "numeric",
        month: "short",
        year: "numeric",
      });
export const shortDate = (date: string) =>
  isNaN(parseDay(date).getTime())
    ? date
    : parseDay(date).toLocaleDateString(undefined, { day: "numeric", month: "short" });
