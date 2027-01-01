import React, { useEffect, useRef, useState } from "react";
import { ArrowRight, Download, SplitSquareHorizontal, X } from "lucide-react";
import { openImage } from "./client.js";
import { fullFrame, renderScan, scaled } from "./imaging.js";
import "./restoration.css";

async function compare(print, corners, turns, signal) {
  const edit = { corners, turns, enhance: "restore" };
  if (print.file) return renderScan(scaled(print.small, 960), edit, true);

  // A saved scan may already have been color corrected. Always start from its
  // untouched front, and only open that large file when the user asks.
  const response = await fetch("/api/prints/" + print.id + "/original", {
    signal,
  });
  if (!response.ok) throw new Error("Could not open the original print.");
  const bitmap = await openImage(await response.blob());
  try {
    signal.throwIfAborted();
    return await renderScan(
      bitmap,
      { ...edit, corners: fullFrame, turns: 0 },
      true,
    );
  } finally {
    bitmap.close();
  }
}

export function Restoration({ print, edit, disabled, onTreatment }) {
  // A film inversion needs its own color treatment.
  if (edit.enhance.endsWith("-negative")) return null;
  return (
    <ColorComparison
      key={print.id}
      print={print}
      corners={edit.corners}
      turns={edit.turns}
      selected={edit.enhance === "restore"}
      disabled={disabled}
      onTreatment={onTreatment}
    />
  );
}

function ColorComparison({
  print,
  corners,
  turns,
  selected,
  disabled,
  onTreatment,
}) {
  const modal = useRef(null);
  const [requested, setRequested] = useState(false);
  const [pair, setPair] = useState(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const draft = !!print.file;
  useEffect(() => {
    if (!draft && !requested) {
      setPair(null);
      setError("");
      return;
    }
    const controller = new AbortController();
    const { signal } = controller;
    const urls = [];
    const url = (blob) => {
      const value = URL.createObjectURL(blob);
      urls.push(value);
      return value;
    };
    setPair(null);
    setError("");
    // Leave time for the main preview and coalesce rapid taps on Rotate.
    const timer = setTimeout(
      async () => {
        try {
          const { natural, thumb, scan } = await compare(
            print,
            corners,
            turns,
            signal,
          );
          if (!signal.aborted) {
            setPair({
              original: url(natural),
              restored: url(thumb),
              download: draft ? null : url(scan),
            });
          }
        } catch (e) {
          if (!signal.aborted)
            setError(e.message || "Could not prepare the comparison.");
        }
      },
      draft ? 180 : 0,
    );
    return () => {
      clearTimeout(timer);
      controller.abort();
      urls.forEach((value) => URL.revokeObjectURL(value));
    };
  }, [requested, draft, print, corners, turns, attempt]);

  const close = () => modal.current.close();
  return (
    <>
      <button
        type="button"
        className="compare-trigger"
        aria-haspopup="dialog"
        disabled={disabled}
        onClick={() => {
          if (!draft) setRequested(true);
          modal.current.showModal();
        }}
      >
        {draft && pair ? (
          <span className="color-samples" aria-hidden="true">
            <img src={pair.original} alt="" />
            <img src={pair.restored} alt="" />
          </span>
        ) : (
          <SplitSquareHorizontal />
        )}
        {draft && selected ? "Restored colors" : "Compare colors"}
        <ArrowRight />
      </button>
      <dialog
        ref={modal}
        className="compare-dialog"
        aria-labelledby="compare-heading"
        onClose={() => setRequested(false)}
      >
        <div className="compare-header">
          <h2 id="compare-heading">Compare colors</h2>
          <button type="button" aria-label="Close comparison" onClick={close}>
            <X />
          </button>
        </div>
        {error ? (
          <>
            <p role="alert">{error}</p>
            <button type="button" onClick={() => setAttempt((n) => n + 1)}>
              Try again
            </button>
          </>
        ) : !pair ? (
          <p role="status">Preparing a color preview on this device…</p>
        ) : (
          <>
            <div className="compare-pair">
              <figure>
                <figcaption>Original colors</figcaption>
                <img src={pair.original} alt="Print before color restoration" />
              </figure>
              <figure>
                <figcaption>Restored colors</figcaption>
                <img src={pair.restored} alt="Print after color restoration" />
              </figure>
            </div>
            <p>
              {draft
                ? "Your original stays untouched. Save the print to keep the color treatment on the scan."
                : "This copy starts from the original front. Downloading it leaves your archive unchanged."}
            </p>
            <div className="compare-actions">
              <button type="button" onClick={close}>
                Cancel
              </button>
              {draft ? (
                <button
                  type="button"
                  className="primary"
                  disabled={disabled}
                  onClick={() => {
                    onTreatment(selected ? "natural" : "restore");
                    close();
                  }}
                >
                  {selected ? "Use original colors" : "Use restored colors"}
                </button>
              ) : (
                <a
                  className="primary"
                  href={pair.download}
                  download={print.title + "-restored.jpg"}
                >
                  <Download /> Download restored copy
                </a>
              )}
            </div>
          </>
        )}
      </dialog>
    </>
  );
}
