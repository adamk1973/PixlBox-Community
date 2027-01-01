import React, { useCallback, useMemo, useRef, useState } from "react";
import { ArrowLeft, Check, Search, Trash2, Undo2 } from "lucide-react";
import { PrintCard, useReturn } from "./PrintCard.jsx";
import { findPrints } from "./search.js";
import { BulkDialog } from "./Selection.jsx";
import { TrashDialog } from "./TrashDialog.jsx";

export function Trash({
  removed,
  busy,
  error,
  message,
  setMessage,
  reload,
  merge,
  emptied,
  close,
}) {
  const heading = useRef(null);
  const [query, setQuery] = useState("");
  const [action, setAction] = useState(null);
  const visible = useMemo(
    () => findPrints(removed, { query }),
    [removed, query],
  );
  const review = useCallback(
    (print, trigger) => setAction({ print, trigger }),
    [],
  );
  useReturn("", heading);
  function finished(note) {
    setAction(null);
    setQuery("");
    setMessage(note);
    window.scrollTo(0, 0);
    heading.current.focus();
  }
  return (
    <>
      {!!error && (
        <p role="alert">
          {error}{" "}
          <button type="button" onClick={reload}>
            Retry
          </button>
        </p>
      )}
      <div className="heading">
        <h1 ref={heading} tabIndex={-1}>
          Trash
        </h1>
        <div className="controls">
          <button type="button" disabled={busy} onClick={close}>
            <ArrowLeft />
            Archive
          </button>
          {removed.length > 0 && (
            <button
              type="button"
              aria-haspopup="dialog"
              disabled={busy || !!error || !visible.length}
              onClick={(e) =>
                setAction({ restore: visible, trigger: e.currentTarget })
              }
            >
              <Undo2 />{" "}
              {visible.length === removed.length
                ? "Restore all"
                : "Restore all shown"}
            </button>
          )}
          {removed.length > 0 && (
            <button
              type="button"
              className="delete-print"
              aria-haspopup="dialog"
              disabled={busy || !!error || visible.length !== removed.length}
              onClick={(e) => setAction({ trigger: e.currentTarget })}
            >
              <Trash2 /> Empty Trash
            </button>
          )}
        </div>
      </div>
      {!!message && (
        <p className="saved" role="status">
          <Check />
          {message}
        </p>
      )}
      {!!action?.restore && (
        <BulkDialog
          task="restore"
          prints={action.restore}
          merge={merge}
          close={() => {
            setAction(null);
            action.trigger.focus({ preventScroll: true });
          }}
          done={finished}
        />
      )}
      {!!action && !action.restore && (
        <TrashDialog
          print={action.print}
          removed={removed}
          close={(changed) => {
            setAction(null);
            if (changed) {
              setQuery("");
              setMessage("");
              reload();
              heading.current.focus();
            } else action.trigger.focus({ preventScroll: true });
          }}
          restored={(p) => {
            merge([p]);
            finished("Print restored.");
          }}
          emptied={({ deleted }) => {
            emptied();
            finished(
              (deleted === 1 ? "1 print" : deleted + " prints") +
                " permanently deleted.",
            );
          }}
        />
      )}
      {removed.length > 0 ? (
        <>
          <p className="trash-help">
            Open a print to preview or restore it. Prints stay here until you
            restore them or empty Trash.
          </p>
          <div className="toolbar">
            <label className="search">
              <Search />
              <input
                type="search"
                aria-label="Search Trash"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search names, dates or notes"
              />
            </label>
            <small role="status">
              {visible.length} {visible.length === 1 ? "print" : "prints"}
            </small>
          </div>
          {visible.length !== removed.length && (
            <button
              type="button"
              className="plain"
              onClick={() => setQuery("")}
            >
              Clear search to see all of Trash
            </button>
          )}
          <section className="grid" aria-label="Prints">
            {visible.map((p) => (
              <PrintCard
                key={p.id}
                print={p}
                popup="dialog"
                disabled={busy}
                onOpen={review}
              />
            ))}
          </section>
          {!visible.length && (
            <div className="no-results">
              <p>No prints match your search.</p>
            </div>
          )}
        </>
      ) : (
        !busy &&
        !error && (
          <section className="trash-empty">
            <Trash2 />
            <h2>Trash is empty</h2>
            <p>Prints you delete from your archive will appear here.</p>
          </section>
        )
      )}
      {!!busy && <p role="status">Checking Trash…</p>}
    </>
  );
}
