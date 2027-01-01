import React, { useLayoutEffect, useRef, useState } from "react";
import { Crop, X } from "lucide-react";
import { fullFrame, validQuad } from "./imaging.js";
import "./crop.css";

const names = ["Top left", "Top right", "Bottom right", "Bottom left"];
const arrows = {
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
};
const clamp = (value) => Math.max(0, Math.min(1, value));

// The handles follow the displayed rotation. The scan pipeline always needs
// the four corners in the original camera frame, before rotation.
export function rotateCorners(points, turns) {
  for (let i = 0; i < turns % 4; i++) {
    points = points.map(([x, y]) => [1 - y, x]);
    points.unshift(points.pop());
  }
  return points;
}

export function CropEditor({ image, corners, turns, disabled, onApply }) {
  const modal = useRef(null);
  const trigger = useRef(null);
  const canvas = useRef(null);
  const [draft, renderDraft] = useState(null);
  // Pointer moves can be batched until after a keypress or Apply. Keep the
  // latest complete set of corners for those events, even between frames.
  const latest = useRef(null);
  function setDraft(points) {
    latest.current = points;
    renderDraft(points);
  }
  const width = turns % 2 ? image.height : image.width;
  const height = turns % 2 ? image.width : image.height;
  const open = !!draft;
  useLayoutEffect(() => {
    if (!open) return;
    const ctx = canvas.current.getContext("2d");
    ctx.save();
    ctx.translate(width / 2, height / 2);
    ctx.rotate((turns * Math.PI) / 2);
    ctx.drawImage(image, -image.width / 2, -image.height / 2);
    ctx.restore();
    modal.current.showModal();
  }, [open, image, width, height, turns]);

  function move(i, x, y) {
    const next = latest.current.map((p, index) =>
      i === index ? [clamp(x), clamp(y)] : p,
    );
    if (validQuad(next)) setDraft(next);
  }
  const close = () => modal.current.close();
  const polygon = draft
    ?.map(([x, y]) => [x * 100, y * 100].join(","))
    .join(" ");
  return (
    <>
      <button
        ref={trigger}
        type="button"
        disabled={disabled}
        aria-haspopup="dialog"
        onClick={() => setDraft(rotateCorners(corners, turns))}
      >
        <Crop /> Adjust crop
      </button>
      <dialog
        className="crop-dialog"
        ref={modal}
        aria-labelledby="crop-title"
        aria-describedby="crop-help"
        onClose={() => {
          setDraft(null);
          trigger.current?.focus({ preventScroll: true });
        }}
      >
        {!!draft && (
          <>
            <div className="crop-header">
              <h2 id="crop-title">Adjust crop</h2>
              <button type="button" onClick={close} aria-label="Close crop">
                <X />
              </button>
            </div>
            <p id="crop-help">
              Drag each circle to a corner of the print. Use the arrow keys for
              small adjustments.
            </p>
            <div className="crop-pad">
              <div className="crop-sheet" style={{ "--ratio": width / height }}>
                <canvas
                  width={width}
                  height={height}
                  ref={canvas}
                  aria-label="Uncropped photo"
                />
                <svg
                  viewBox="0 0 100 100"
                  preserveAspectRatio="none"
                  aria-hidden="true"
                >
                  <path
                    fillRule="evenodd"
                    fill="#0b0816a8"
                    d={"M0 0 H100 V100 H0 Z M" + polygon + "Z"}
                  />
                  <polygon
                    points={polygon}
                    fill="none"
                    stroke="#fff"
                    strokeWidth="2"
                    vectorEffect="non-scaling-stroke"
                  />
                </svg>
                {draft.map(([x, y], i) => (
                  <button
                    key={i}
                    type="button"
                    className="crop-handle"
                    aria-label={names[i] + " corner"}
                    aria-describedby="crop-help"
                    style={{ left: x * 100 + "%", top: y * 100 + "%" }}
                    onPointerDown={(e) => {
                      if (e.button === 0)
                        e.currentTarget.setPointerCapture(e.pointerId);
                    }}
                    onPointerMove={(e) => {
                      if (!e.currentTarget.hasPointerCapture(e.pointerId))
                        return;
                      const box = canvas.current.getBoundingClientRect();
                      move(
                        i,
                        (e.clientX - box.left) / box.width,
                        (e.clientY - box.top) / box.height,
                      );
                    }}
                    onKeyDown={(e) => {
                      const step = arrows[e.key];
                      if (!step) return;
                      e.preventDefault();
                      const pixels = e.shiftKey ? 10 : 1;
                      move(
                        i,
                        latest.current[i][0] + (step[0] * pixels) / width,
                        latest.current[i][1] + (step[1] * pixels) / height,
                      );
                    }}
                  />
                ))}
              </div>
            </div>
            <div className="crop-footer">
              <button
                type="button"
                className="plain"
                onClick={() => setDraft(fullFrame)}
              >
                Reset
              </button>
              <button type="button" onClick={close}>
                Cancel
              </button>
              <button
                type="button"
                className="primary"
                disabled={disabled}
                onClick={() => {
                  onApply(rotateCorners(latest.current, 4 - turns));
                  close();
                }}
              >
                Apply crop
              </button>
            </div>
          </>
        )}
      </dialog>
    </>
  );
}
