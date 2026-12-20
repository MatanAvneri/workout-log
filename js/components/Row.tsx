// One line of a history list: what on the left, the sets on the right, and any notes below.

export const Row = ({ left, right, note }: { left: string; right: string; note?: string }) => (
  <p className="sess">
    <span>{left}</span>
    <span className="r">{right}</span>
    {note && <i>{note}</i>}
  </p>
);
