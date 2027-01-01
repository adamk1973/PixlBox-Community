import React, { useLayoutEffect, useRef, useState } from "react";
import { Expand, X, ZoomIn, ZoomOut } from "lucide-react";

export function PrintPreview({ src, side, fault }) {
  const dialog = useRef(null);
  const [zoom, setZoom] = useState(1);
  const pan = useRef(null);
  const center = useRef({ x: 0.5, y: 0.5 });
  function changeZoom(next) {
    const area = pan.current;
    center.current = {
      x: (area.scrollLeft + area.clientWidth / 2) / area.scrollWidth,
      y: (area.scrollTop + area.clientHeight / 2) / area.scrollHeight,
    };
    setZoom(next);
  }
  useLayoutEffect(() => {
    const area = pan.current;
    if (!area || !dialog.current.open) return;
    area.scrollLeft =
      area.scrollWidth * center.current.x - area.clientWidth / 2;
    area.scrollTop =
      area.scrollHeight * center.current.y - area.clientHeight / 2;
    area.focus({ preventScroll: true });
  }, [zoom]);
  const alt = side === "front" ? "Front of print" : "Back of print";
  return (
    <>
      {src ? (
        <button
          type="button"
          className="stage"
          aria-label="Enlarge print"
          aria-haspopup="dialog"
          onClick={() => dialog.current.showModal()}
        >
          <img src={src} alt={alt} />
          <span>
            <Expand /> Enlarge
          </span>
        </button>
      ) : (
        <div className="stage" role="status">
          {fault || "Preparing preview…"}
        </div>
      )}
      <dialog
        ref={dialog}
        className="lightbox"
        aria-label={alt}
        onClose={() => setZoom(1)}
      >
        <div className="zoom-tools">
          <button
            type="button"
            aria-label="Zoom out"
            disabled={zoom === 1}
            onClick={() => changeZoom(zoom - 1)}
          >
            <ZoomOut />
          </button>
          <output aria-live="polite">{zoom}×</output>
          <button
            type="button"
            aria-label="Zoom in"
            disabled={zoom === 4}
            onClick={() => changeZoom(zoom + 1)}
          >
            <ZoomIn />
          </button>
          <button type="button" onClick={() => dialog.current.close()}>
            <X /> Close
          </button>
        </div>
        <div
          ref={pan}
          className="pan"
          tabIndex={0}
          aria-label="Enlarged print"
          role="region"
        >
          <img
            src={src}
            alt=""
            style={{ width: zoom * 100 + "%", height: zoom * 100 + "%" }}
          />
        </div>
      </dialog>
    </>
  );
}
