import React, { useEffect, useRef, useState } from "react";
import { SlidersHorizontal, RotateCcw, Sparkles } from "lucide-react";
import { developScan, scaled } from "./imaging.js";
import { adjustPixels, controls, hasAdjustments } from "./adjustments.js";
import "./enhance.css";

const presets = [
  ["light", "Light enhance", "Sharpen details and boost contrast."],
  ["restore", "Restore faded colors", "Bring back color and reduce tints."],
  ["natural", "Natural", "Start with the original colors."],
  ["color-negative", "Color negative"],
  ["bw-negative", "B&W negative"],
];

export function Enhance({ image, edit, disabled, onApply, frontOnly }) {
  const [open, setOpen] = useState(false);
  const trigger = useRef(null);
  return (
    <>
      <button
        ref={trigger}
        className="enhance-button"
        title="Choose an automatic preset or adjust colors and sharpness manually"
        type="button"
        disabled={disabled}
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        <SlidersHorizontal />
        {frontOnly ? "Enhance front" : "Enhance"}
      </button>
      {!!open && (
        <Panel
          image={image}
          edit={edit}
          onApply={onApply}
          onClose={() => {
            setOpen(false);
            trigger.current?.focus({ preventScroll: true });
          }}
        />
      )}
    </>
  );
}

function Panel({ image, edit, onApply, onClose }) {
  const modal = useRef(null);
  const canvas = useRef(null);
  const [preset, setPreset] = useState(edit.enhance);
  const [values, setValues] = useState(edit.adjustments);
  const [manual, setManual] = useState(false);
  const [original, setOriginal] = useState(false);
  const [base, setBase] = useState(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    modal.current.showModal();
  }, []);
  useEffect(() => {
    let active = true;
    setBase(null);
    setError("");
    async function load() {
      const { output, before } = await developScan(
        scaled(image, 900),
        {
          corners: edit.corners,
          turns: edit.turns,
          enhance: preset,
        },
        true,
      );
      if (!active) return;
      const { width, height } = output;
      const pixels = output.getContext("2d").getImageData(0, 0, width, height);
      setBase({ pixels, before, preset });
    }
    load().catch((e) => {
      if (active) setError(e.message || "Could not prepare a preview.");
    });
    return () => {
      active = false;
    };
  }, [image, edit.corners, edit.turns, preset, attempt]);

  // Reuse the corrected image while dragging. Only the small preview changes.
  useEffect(() => {
    if (!base) return;
    const frame = requestAnimationFrame(() => {
      const target = canvas.current;
      if (!target) return;
      const { pixels, before } = base;
      const { width, height } = pixels;
      if (target.width !== width) target.width = width;
      if (target.height !== height) target.height = height;
      const ctx = target.getContext("2d");
      if (original) ctx.drawImage(before, 0, 0, width, height);
      else {
        const copy = new ImageData(pixels.data.slice(), width, height);
        adjustPixels(copy.data, width, height, values);
        ctx.putImageData(copy, 0, 0);
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [base, original, values]);

  const ready = base?.preset === preset && !error;
  const custom = hasAdjustments(values);
  return (
    <dialog
      ref={modal}
      className="enhance-dialog"
      aria-labelledby="enhance-title"
      onClose={onClose}
    >
      <div className="enhance-header">
        <button
          type="button"
          className="plain"
          onClick={() => modal.current.close()}
        >
          Cancel
        </button>
        <h2 id="enhance-title">Enhance</h2>
        <button
          type="button"
          className="primary"
          disabled={!ready}
          onClick={() => {
            onApply(preset, values);
            modal.current.close();
          }}
        >
          Done
        </button>
      </div>
      <div className="enhance-body">
        <section className="enhance-preview">
          <div className="enhance-frame">
            <canvas
              ref={canvas}
              role="img"
              aria-label={
                original ? "Before enhancements" : "After enhancements"
              }
            />
            {!ready &&
              (error ? (
                <div role="alert">
                  {error}
                  <button
                    type="button"
                    onClick={() => setAttempt((n) => n + 1)}
                  >
                    Try again
                  </button>
                </div>
              ) : (
                <span role="status">Updating preview…</span>
              ))}
          </div>
          <div
            role="group"
            aria-label="Compare enhancements"
            className="enhance-compare"
          >
            <button
              type="button"
              aria-pressed={original}
              onClick={() => setOriginal(true)}
            >
              Before
            </button>
            <button
              type="button"
              aria-pressed={!original}
              onClick={() => setOriginal(false)}
            >
              After
            </button>
          </div>
        </section>
        <div className="enhance-tools">
          <div
            className="enhance-modes"
            role="group"
            aria-label="Enhancement controls"
          >
            <button
              type="button"
              aria-pressed={!manual}
              onClick={() => setManual(false)}
            >
              <Sparkles /> Automatic
            </button>
            <button
              type="button"
              aria-pressed={manual}
              onClick={() => setManual(true)}
            >
              <SlidersHorizontal /> Manual
            </button>
          </div>
          <div
            className="enhance-options"
            key={manual ? "manual" : "automatic"}
          >
            {!manual && !!custom && (
              <small className="enhance-notice">
                Manual adjustments are also applied.
              </small>
            )}
            {manual ? (
              <p className="enhance-base">
                Starting point{" "}
                <strong>{presets.find(([id]) => id === preset)[1]}</strong>
              </p>
            ) : (
              <div
                className="enhance-presets"
                role="radiogroup"
                aria-label="Automatic presets"
              >
                {presets.map(([id, name, detail]) => (
                  <label className="enhance-preset" key={id}>
                    <input
                      type="radio"
                      name="enhance-preset"
                      value={id}
                      checked={id === preset}
                      aria-label={name}
                      aria-describedby={detail ? id + "-detail" : undefined}
                      onClick={() => setOriginal(false)}
                      onChange={() => setPreset(id)}
                    />
                    <span>
                      {name}
                      {!!detail && <small id={id + "-detail"}>{detail}</small>}
                    </span>
                  </label>
                ))}
              </div>
            )}
            {!!manual &&
              controls.map(([key, label, min = -100]) => {
                const value = values[key] || 0;
                return (
                  <label className="adjust-line" key={key}>
                    {label}
                    <input
                      type="range"
                      min={min}
                      max="100"
                      value={value}
                      onChange={(e) => {
                        const number = e.target.valueAsNumber;
                        setOriginal(false);
                        setValues((v) => ({ ...v, [key]: number }));
                      }}
                    />
                    <span aria-hidden="true">
                      {value > 0 ? "+" : ""}
                      {value}
                    </span>
                  </label>
                );
              })}
            {!!(manual || custom) && (
              <button
                type="button"
                className="plain"
                disabled={!custom}
                onClick={() => {
                  setValues({});
                  setOriginal(false);
                }}
              >
                <RotateCcw />
                Reset sliders
              </button>
            )}
            {!!(manual || !custom) && (
              <small>Your original stays untouched.</small>
            )}
          </div>
        </div>
      </div>
    </dialog>
  );
}
