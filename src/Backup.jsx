import React, { useEffect, useRef, useState } from "react";
import { DatabaseBackup, Download, FolderOpen, X } from "lucide-react";
import { readReply, request } from "./client.js";
import { useAsyncAction } from "./useAsyncAction.js";
import "./backup.css";

async function post(path = "", body, action) {
  const response = await request("/api/backup" + path, {
    method: "POST",
    headers: { "X-PixlBox": "1", ...(action && { "X-Backup-Action": action }) },
    body,
  });
  const data = await readReply(response);
  if (!response.ok) throw new Error(data.error || "Please try again.");
  return data;
}

const prints = (n) => (n === 1 ? "1 print" : n + " prints");

export function Backup({
  disabled,
  onRestored = () => window.location.reload(),
}) {
  const dialog = useRef(null);
  const picker = useRef(null);
  const heading = useRef(null);
  const [open, setOpen] = useState(false);
  const [choice, setChoice] = useState(null);
  const [result, setResult] = useState(null);
  const [message, setMessage] = useState("");
  const { busy, error, setError, run } = useAsyncAction();

  useEffect(() => {
    if (open) heading.current.focus();
  }, [open, choice, result]);

  function cancelReview() {
    if (choice)
      void post("/" + choice.id, undefined, "discard").catch(() => {});
    setChoice(null);
  }

  function download() {
    run(async () => {
      setMessage("Creating a verified copy of your archive…");
      try {
        const { id } = await post();
        const link = document.createElement("a");
        link.href = "/api/backup/" + id;
        link.download = "";
        link.click();
        setMessage(
          "Download requested. Check your browser’s downloads before disconnecting a drive.",
        );
      } catch (error) {
        setMessage("");
        throw error;
      }
    });
  }

  function review(e) {
    const file = e.target.files[0];
    e.target.value = "";
    if (!file) return;
    run(async () => {
      setMessage("Checking the backup on this computer…");
      try {
        const checked = await post("/review", file);
        setChoice({ ...checked, name: file.name });
      } finally {
        setMessage("");
      }
    });
  }

  function restore() {
    run(async () => {
      setMessage("Saving a recovery copy and restoring your archive…");
      try {
        setResult(await post("/" + choice.id, undefined, "replace"));
      } finally {
        setChoice(null);
        setMessage("");
      }
    });
  }

  return (
    <>
      <button
        type="button"
        disabled={disabled}
        aria-haspopup="dialog"
        onClick={() => {
          setOpen(true);
          dialog.current.showModal();
        }}
      >
        <DatabaseBackup /> Backups
      </button>
      <dialog
        ref={dialog}
        className="backup-dialog"
        aria-labelledby="backup-title"
        onCancel={(e) => {
          if (busy) e.preventDefault();
        }}
        onClose={() => {
          setOpen(false);
          cancelReview();
          setMessage("");
          setError("");
          if (result) {
            setResult(null);
            onRestored();
          }
        }}
      >
        <div className="backup-top">
          <h2 ref={heading} tabIndex={-1} id="backup-title">
            {result
              ? "Archive restored"
              : choice
                ? "Review backup"
                : "Backup and restore"}
          </h2>
          <button
            type="button"
            aria-label="Close backups"
            disabled={busy}
            onClick={() => dialog.current.close()}
          >
            <X />
          </button>
        </div>
        {result ? (
          <>
            <p role="status">
              {prints(result.active)} in your archive · {result.trash} in Trash
            </p>
            <p>
              Your previous archive is in the PixlBox data folder under{" "}
              <strong>{result.recovery}</strong>.
            </p>
            <button
              type="button"
              className="primary"
              onClick={() => dialog.current.close()}
            >
              View restored archive
            </button>
          </>
        ) : choice ? (
          <>
            <p aria-live="polite">
              <strong>{choice.name}</strong> contains {prints(choice.active)} in
              the archive and {choice.trash} in Trash.
            </p>
            <p>
              Restoring replaces the whole archive on this computer (
              {prints(choice.current)}, including Trash). PixlBox will save a
              recovery copy first.
            </p>
            <div className="backup-buttons">
              <button type="button" disabled={busy} onClick={cancelReview}>
                Cancel restore
              </button>
              <button
                type="button"
                className="primary"
                disabled={busy}
                onClick={restore}
              >
                Replace archive
              </button>
            </div>
          </>
        ) : (
          <>
            <p>
              Save fronts, backs, edits, notes, face data and Trash in one file.
              Backups are unencrypted. Keep a copy on a private, separate drive.
            </p>
            <button
              type="button"
              className="primary"
              disabled={busy}
              onClick={download}
            >
              <Download />
              Download backup
            </button>
            <p className="backup-rule">
              Restore from a trusted PixlBox .sqlite file. You can review the
              print count first.
            </p>
            {!!open && (
              <input
                type="file"
                hidden
                ref={picker}
                accept=".sqlite"
                onChange={review}
              />
            )}
            <button
              type="button"
              disabled={busy}
              onClick={() => picker.current.click()}
            >
              <FolderOpen />
              Choose backup
            </button>
          </>
        )}
        {!!message && <p role="status">{message}</p>}
        {!!error && <p role="alert">{error}</p>}
      </dialog>
    </>
  );
}
