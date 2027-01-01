import React, { useEffect, useRef, useState } from "react";
import { ArrowRight, Download, SplitSquareHorizontal, X } from "lucide-react";
import { openImage, request } from "./client.js";
import { fullFrame, renderScan } from "./imaging.js";
import "./restoration.css";

async function compare(print, signal) {
  // A saved scan may already have been color corrected. Always start from its
  // untouched front, and only open that large file when the user asks.
  const response = await request("/api/prints/" + print.id + "/original", {
    signal,
  });
  if (!response.ok) throw new Error("Could not open the original print.");
  const bitmap = await openImage(await response.blob());
  try {
    signal.throwIfAborted();
    return await renderScan(
      bitmap,
      { enhance: "restore", corners: fullFrame, turns: 0 },
      true,
    );
  } finally {
    bitmap.close();
  }
}

export function Restoration({ print, disabled }) {
  const modal = useRef(null);
  const [requested, setRequested] = useState(false);
  const [pair, setPair] = useState(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!requested) {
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
    async function load() {
      try {
        const { natural, thumb, scan } = await compare(print, signal);
        if (!signal.aborted) {
          setPair({
            original: url(natural),
            restored: url(thumb),
            download: url(scan),
          });
        }
      } catch (e) {
        if (!signal.aborted)
          setError(e.message || "Could not prepare the comparison.");
      }
    }
    load();
    return () => {
      controller.abort();
      urls.forEach((value) => URL.revokeObjectURL(value));
    };
  }, [requested, print, attempt]);

  const close = () => modal.current.close();
  return (
    <>
      <button
        type="button"
        className="compare-trigger"
        aria-haspopup="dialog"
        disabled={disabled}
        onClick={() => {
          setRequested(true);
          modal.current.showModal();
        }}
      >
        <SplitSquareHorizontal />
        Compare colors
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
              This copy starts from the original front. Downloading it leaves
              your archive unchanged.
            </p>
            <div className="compare-actions">
              <button type="button" onClick={close}>
                Cancel
              </button>
              <a
                className="primary"
                href={pair.download}
                download={print.title + "-restored.jpg"}
              >
                <Download /> Download restored copy
              </a>
            </div>
          </>
        )}
      </dialog>
    </>
  );
}
