import React, { useEffect, useState } from "react";
import { fullYearChoices } from "./timeline.js";

// Offers a full year for a short date. The written text only changes on a click.
export function DateField({ value, onChange, ...input }) {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    // Wait for a pause, or "7/4/19" would ask about 1919 on the way to 1978.
    const timer = setTimeout(() => setSettled(value), 700);
    return () => clearTimeout(timer);
  }, [value]);
  const choices = settled === value ? fullYearChoices(value) : [];
  return (
    <div className="date-field">
      <label>
        Date or year
        <input
          {...input}
          maxLength={60}
          placeholder="Summer 1978"
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
      </label>
      {choices.length > 0 && (
        <p className="date-hint">
          <span role="status">
            {choices.length === 1
              ? "Timeline reads this as " + choices[0].text + "."
              : "This could be either century."}
          </span>
          {choices
            .filter(({ text }) => text.length <= 60)
            .map(({ year, text }) => (
              <button key={year} type="button" onClick={() => onChange(text)}>
                Use “{text}”
              </button>
            ))}
        </p>
      )}
    </div>
  );
}
