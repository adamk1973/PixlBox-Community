import React, { useMemo, useRef } from "react";
import { ArrowLeft, Check } from "lucide-react";
import { PrintCard, useReturn } from "./PrintCard.jsx";
import { buildTimeline } from "./timeline.js";
import "./timeline.css";

function Choice({ label, value, items, empty, onChange }) {
  return (
    <label>
      {label}
      <select
        value={value || ""}
        disabled={!items.length && !value}
        onChange={(e) => onChange(e.target.value)}
      >
        <option value="">{empty}</option>
        {/* Keep the active choice visible if an edit removed the last match. */}
        {!!value && !items.includes(value) && <option>{value}</option>}
        {items.map((item) => (
          <option key={item}>{item}</option>
        ))}
      </select>
    </label>
  );
}

function amount(count) {
  return count === 1 ? "1 print" : count + " prints";
}

export function Timeline({
  prints,
  filters,
  onChange,
  open,
  close,
  message,
  last,
}) {
  const { decade, year, person } = filters;
  const { decades, years, people, groups, count } = useMemo(
    () => buildTimeline(prints, filters),
    [prints, filters],
  );
  const heading = useRef(null);
  useReturn(last, heading);

  return (
    <section className="timeline" aria-labelledby="timeline-title">
      <button type="button" className="plain" onClick={close}>
        <ArrowLeft /> Archive
      </button>
      <h1 id="timeline-title" ref={heading} tabIndex={-1}>
        Family timeline
      </h1>
      {!!message && (
        <p className="saved" role="status">
          <Check />
          {message}
        </p>
      )}
      <div className="timeline-filters">
        <Choice
          label="Decade"
          value={decade}
          items={decades}
          empty="All dates"
          onChange={(decade) => onChange({ decade, person })}
        />
        <Choice
          label="Year"
          value={year}
          items={years}
          empty="All years"
          onChange={(year) => onChange({ decade, year, person })}
        />
        <Choice
          label="Person"
          value={person}
          items={people}
          empty="Everyone"
          onChange={(person) => onChange({ decade, year, person })}
        />
        <button
          type="button"
          className="plain"
          disabled={!decade && !year && !person}
          onClick={() => onChange({})}
        >
          Clear filters
        </button>
      </div>
      <p className="timeline-count" role="status">
        {count === 0 ? "No prints match these filters." : amount(count)}
      </p>
      {!people.length && prints.length > 0 && (
        <p className="timeline-help">
          To browse by person, open a print and save a name under People on this
          print.
        </p>
      )}
      {[...groups].map(([period, list]) => (
        <section className="timeline-period" aria-label={period} key={period}>
          <div className="timeline-label">
            <h2>{period}</h2>
            <small>{amount(list.length)}</small>
          </div>
          <div className="grid">
            {list.map(({ print, names }) => (
              <PrintCard
                key={print.id}
                print={print}
                names={names}
                noDate="Add a date"
                onOpen={open}
              />
            ))}
          </div>
        </section>
      ))}
    </section>
  );
}
