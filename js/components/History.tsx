// Every finished session, newest first.
import { Fragment } from "react";
import { useApp, actions } from "../state";
import { setsText, duration } from "../model";
import { historyText } from "../io";
import { copy, notesLine, niceDate } from "../ui";
import { Title } from "./Title";
import { Row } from "./Row";

export function History() {
  const data = useApp((state) => state.data);
  return (
    <>
      <Title text="History" />
      {!data.sessions.length ? (
        <p className="note">
          No sessions yet. Log your sets and tap Finish workout, and each session is listed here.
        </p>
      ) : (
        <>
          <div className="row">
            <button className="btn" onClick={() => copy(historyText(data), "History copied")}>
              Copy all history
            </button>
          </div>
          {data.sessions.map((session, index) => (
            <Fragment key={index}>
              <h3>
                <span>
                  {niceDate(session.d)} · {session.name}
                  {session.min ? " · " + duration(session.min) : ""}
                </span>
                <span>
                  <button className="link" onClick={() => actions.editSession(index)}>
                    Edit
                  </button>{" "}
                  <button
                    className="link"
                    onClick={() => copy(historyText(data, [session]), "Session copied")}
                  >
                    Copy
                  </button>
                </span>
              </h3>
              {session.items.map((item, itemIndex) => (
                <Row
                  key={itemIndex}
                  left={item.n + (item.m ? " · " + item.m : "")}
                  right={setsText(item.r, item.ws, item.w)}
                  note={notesLine(item.notes)}
                />
              ))}
            </Fragment>
          ))}
        </>
      )}
    </>
  );
}
