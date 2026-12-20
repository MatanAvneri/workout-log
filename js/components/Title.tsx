// A sheet's heading, with Done to close it.
import { actions } from "../state";

export const Title = ({ text }: { text: string }) => (
  <h2>
    {text}
    <button className="link" onClick={actions.closeSheet}>
      Done
    </button>
  </h2>
);
