import React, { useEffect, useLayoutEffect, useRef } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

const typing =
  "input, textarea, select, [contenteditable], [role=slider], audio, video";

// Previous and Next sit on the photo, in the order of the list it came from.
export function Pager({ pager, disabled, leave, turned }) {
  const buttons = { previous: useRef(null), next: useRef(null) };
  const { previous, next, position, total } = pager;
  function turn(direction, byButton) {
    const print = pager[direction];
    if (print && !disabled)
      leave(() => pager.turn(byButton ? direction : "", print.id));
  }
  const latest = useRef(turn);
  useLayoutEffect(() => {
    latest.current = turn;
  });
  useLayoutEffect(() => {
    // Repeated presses of one button should not lose it between prints.
    buttons[turned]?.current?.focus({ preventScroll: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only on arrival
  }, []);
  useEffect(() => {
    function press(event) {
      const direction = { ArrowLeft: "previous", ArrowRight: "next" }[
        event.key
      ];
      if (
        !direction ||
        event.defaultPrevented ||
        event.repeat ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        event.shiftKey ||
        event.target.closest?.(typing) ||
        document.querySelector("dialog[open]")
      )
        return;
      event.preventDefault();
      latest.current(direction);
    }
    window.addEventListener("keydown", press);
    return () => window.removeEventListener("keydown", press);
  }, []);
  return (
    <>
      <button
        ref={buttons.previous}
        type="button"
        className="turn previous"
        aria-label="Previous print"
        title="Previous print (left arrow key)"
        disabled={disabled || !previous}
        onClick={() => turn("previous", true)}
      >
        <ChevronLeft />
      </button>
      <button
        ref={buttons.next}
        type="button"
        className="turn next"
        aria-label="Next print"
        title="Next print (right arrow key)"
        disabled={disabled || !next}
        onClick={() => turn("next", true)}
      >
        <ChevronRight />
      </button>
      <small className="place">
        {position} of {total}
      </small>
    </>
  );
}
