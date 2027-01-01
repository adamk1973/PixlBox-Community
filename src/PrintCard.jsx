import React, { memo, useLayoutEffect, useRef } from "react";
import { Layers } from "lucide-react";
import { photoPath } from "./client.js";

// Memoized, because an archive can show thousands of these while someone types
// in the search box. Pass stable callbacks.
export const PrintCard = memo(function PrintCard({
  print,
  names,
  noDate,
  disabled,
  popup,
  onOpen,
  onSelect,
  selected,
}) {
  const details = (
    <>
      <img src={photoPath(print, "thumb")} alt="" loading="lazy" />
      <strong>{print.title}</strong>
      <small>
        {print.taken?.trim() || noDate}{" "}
        {!!print.hasBack && (
          <span>
            <Layers /> Both sides
          </span>
        )}
      </small>
      {!!names?.length && <small>{names.join(" · ")}</small>}
    </>
  );
  if (onSelect)
    return (
      <label className="card choose">
        <input
          type="checkbox"
          checked={selected}
          data-print={print.id}
          onChange={(e) => onSelect(print.id, e.target.checked)}
        />
        {details}
      </label>
    );
  return (
    <button
      type="button"
      className="card"
      disabled={disabled}
      data-print={print.id}
      aria-haspopup={popup}
      onClick={(e) => onOpen(print, e.currentTarget)}
    >
      {details}
    </button>
  );
});

// Lists call this to put focus and scroll back on the print that was open, or
// at the top with the heading. Opening the app leaves the focus alone.
let started = false;
export function useReturn(last, heading) {
  const arrival = useRef(last);
  useLayoutEffect(() => {
    const id = arrival.current;
    const card = id && document.querySelector(`[data-print="${id}"]`);
    if (card) {
      card.focus({ preventScroll: true });
      card.scrollIntoView({ block: "center" });
    } else {
      window.scrollTo(0, 0);
      if (started) heading.current?.focus({ preventScroll: true });
    }
    started = true;
  }, [heading]);
}
