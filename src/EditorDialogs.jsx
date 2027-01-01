import React, { useImperativeHandle, useRef } from "react";
import { Trash2 } from "lucide-react";
import { useAsyncAction } from "./useAsyncAction.js";

// Each dialog opens through its ref. The safe choice comes first and takes the
// focus, and the browser returns focus to the button that opened it.
export function DiscardDialog({ ref, isNew, discard }) {
  const dialog = useRef(null);
  useImperativeHandle(ref, () => ({
    open: () => {
      // Back can be pressed again while this is already showing.
      if (!dialog.current.open) dialog.current.showModal();
    },
  }));
  return (
    <dialog className="discard" ref={dialog} aria-labelledby="discard-title">
      <h2 id="discard-title">Discard your changes?</h2>
      <p>
        {isNew
          ? "This print has not been saved."
          : "Your last saved version will stay in the archive."}
      </p>
      <div className="controls">
        <button
          className="primary"
          type="button"
          onClick={() => dialog.current.close()}
        >
          Keep editing
        </button>
        <button
          type="button"
          onClick={() => {
            dialog.current.close();
            discard();
          }}
        >
          Discard changes
        </button>
      </div>
    </dialog>
  );
}

export function DeleteDialog({ ref, print, session, hasBack, dirty, remove }) {
  const dialog = useRef(null);
  const trigger = useRef(null);
  const { busy, error, setError, run } = useAsyncAction();
  useImperativeHandle(ref, () => ({
    open: (button) => {
      trigger.current = button;
      setError("");
      dialog.current.showModal();
    },
  }));
  return (
    <dialog
      className="discard delete-dialog"
      ref={dialog}
      aria-labelledby="remove-title"
      onCancel={(e) => {
        if (busy) e.preventDefault();
      }}
      // Safari does not focus a clicked button, so it cannot return to it.
      onClose={() => trigger.current?.focus({ preventScroll: true })}
    >
      <h2 id="remove-title">
        {session ? "Delete this scan?" : "Move print to Trash?"}
      </h2>
      <p>
        {session ? (
          <>
            This removes {hasBack ? "both sides" : "the unsaved scan"} and any
            edits from this session.
            {session.phone
              ? " Your camera roll stays unchanged."
              : " Your source files stay on your computer."}
          </>
        ) : (
          <>
            Move “{print.title}”{print.hasBack ? " and its back" : ""} to Trash?
            You can restore it from Trash.
            {!!dirty && " Unsaved changes will be lost."}
          </>
        )}
      </p>
      {!!error && <p role="alert">{error}</p>}
      <div className="controls">
        <button
          type="button"
          disabled={busy}
          onClick={() => dialog.current.close()}
        >
          {session ? "Keep editing" : "Keep print"}
        </button>
        <button
          className="delete-print"
          type="button"
          disabled={busy}
          onClick={() => run(remove)}
        >
          <Trash2 />
          {busy ? "Removing…" : session ? "Delete scan" : "Move to Trash"}
        </button>
      </div>
    </dialog>
  );
}

// Asked before Save changes takes away something that cannot be made again.
export function SaveDialog({ ref, replaces, lost, known, save, copy }) {
  const dialog = useRef(null);
  useImperativeHandle(ref, () => ({ open: () => dialog.current.showModal() }));
  const names = [...new Set(lost.map((face) => face.person))].join(", ");
  const choose = (action) => () => {
    dialog.current.close();
    action();
  };
  return (
    <dialog
      className="discard delete-dialog"
      ref={dialog}
      aria-labelledby="confirm-title"
    >
      <h2 id="confirm-title">
        {replaces
          ? "Replace your saved scan?"
          : "Remove names from this print?"}
      </h2>
      {!!replaces && (
        <p>
          This replaces your saved scan with a new one made from the original
          photo. PixlBox can’t repeat the crop or colors the saved scan has now.
          {!!copy && " Choose Edit a copy to keep both."}
        </p>
      )}
      {!!names && (
        <p>
          {known
            ? "The new crop leaves out these faces: "
            : "PixlBox can’t tell where these faces are after this edit: "}
          <strong>{names}</strong>. Saving clears their names and face examples
          from this print. You can find faces again afterwards.
        </p>
      )}
      <div className="controls">
        <button type="button" onClick={() => dialog.current.close()}>
          Keep editing
        </button>
        {!!(replaces && copy) && (
          <button type="button" onClick={choose(copy)}>
            Edit a copy
          </button>
        )}
        <button className="delete-print" type="button" onClick={choose(save)}>
          {replaces ? "Replace saved scan" : "Save and remove names"}
        </button>
      </div>
    </dialog>
  );
}
