import React, { useLayoutEffect, useRef, useState } from "react";
import { Trash2, Undo2, X } from "lucide-react";
import { api } from "./client.js";
import { useAsyncAction } from "./useAsyncAction.js";
import "./trash.css";

export function TrashDialog({ print, removed, close, restored, emptied }) {
  const dialog = useRef(null);
  const [back, setBack] = useState(false);
  const [changed, setChanged] = useState(false);
  const { busy, error, run } = useAsyncAction();
  const count = removed.length === 1 ? "1 print" : removed.length + " prints";
  useLayoutEffect(() => {
    dialog.current.showModal();
  }, []);

  function confirm() {
    run(async () => {
      try {
        if (print) {
          const result = await api(
            "prints/" + print.id + "/restore",
            String(print.version),
          );
          dialog.current.close();
          restored(result);
        } else {
          const reviewed = removed.map(({ id, version }) => ({ id, version }));
          const result = await api("trash/empty", JSON.stringify(reviewed));
          dialog.current.close();
          emptied(result);
        }
      } catch (e) {
        if (e.status === 409) setChanged(true);
        throw e;
      }
    });
  }

  return (
    <dialog
      ref={dialog}
      className={"discard " + (print ? "trash-preview" : "delete-dialog")}
      aria-labelledby="trash-title"
      onCancel={(e) => {
        if (busy) e.preventDefault();
      }}
      onClose={() => close(changed)}
    >
      <h2 id="trash-title">{print ? print.title : "Empty Trash?"}</h2>
      {print ? (
        <>
          {!!print.hasBack && (
            <div className="sides" role="group" aria-label="Print side">
              <button aria-pressed={!back} onClick={() => setBack(false)}>
                Front
              </button>
              <button aria-pressed={back} onClick={() => setBack(true)}>
                Back
              </button>
            </div>
          )}
          <img
            src={"/api/prints/" + print.id + (back ? "/back" : "/scan")}
            alt={back ? "Back of print" : "Front of print"}
          />
          {!!print.taken && <p>{print.taken}</p>}
          {!!print.notes && <p>{print.notes}</p>}
        </>
      ) : (
        <p>
          Permanently delete <strong>{count}</strong> from this archive,
          including originals, edits, backs and notes? You can’t undo this.
          Files and backups saved outside PixlBox stay untouched.
        </p>
      )}
      {!!error && <p role="alert">{error}</p>}
      <div className="controls">
        <button disabled={busy} onClick={() => dialog.current.close()}>
          {changed ? (
            "Review Trash"
          ) : print ? (
            <>
              <X /> Close
            </>
          ) : (
            "Cancel"
          )}
        </button>
        {!changed && (
          <button
            className={print ? "primary" : "delete-print"}
            disabled={busy}
            onClick={confirm}
          >
            {print ? (
              <>
                <Undo2 /> {busy ? "Restoring…" : "Restore"}
              </>
            ) : (
              <>
                <Trash2 /> {busy ? "Emptying…" : "Delete forever"}
              </>
            )}
          </button>
        )}
      </div>
    </dialog>
  );
}
