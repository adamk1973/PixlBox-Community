import React, {
  useCallback,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  ArrowRight,
  CalendarDays,
  Check,
  ImagePlus,
  Search,
  Smartphone,
  SquareCheckBig,
} from "lucide-react";
import { AddPrints } from "./AddPrints.jsx";
import { Picker } from "./Picker.jsx";
import { PrintCard, useReturn } from "./PrintCard.jsx";
import { SelectionBar } from "./Selection.jsx";
import { Export } from "./Transfer.jsx";

const amount = (n) => (n === 1 ? "1 print" : n + " prints");

export function Archive({
  catalog,
  active,
  visible,
  search,
  setSearch,
  clearFilters,
  busy,
  error,
  message,
  setMessage,
  last,
  openPrint,
  openTimeline,
  openImport,
  scan,
  choose,
  sample,
  merge,
}) {
  const heading = useRef(null);
  const selectButton = useRef(null);
  const [selected, setSelected] = useState(null);
  useReturn(last, heading);
  const chosen = useMemo(
    () => (selected ? active.filter((p) => selected.has(p.id)) : []),
    [selected, active],
  );
  const select = useCallback(
    (id, on) =>
      setSelected((current) => {
        const next = new Set(current);
        if (on) next.add(id);
        else next.delete(id);
        return next;
      }),
    [],
  );
  const change = (e) => {
    const { name, value } = e.target;
    setSearch((current) => ({ ...current, [name]: value }));
  };
  function stopSelecting(note = "") {
    setSelected(null);
    setMessage(note);
  }
  const selecting = !!selected;
  const wasSelecting = useRef(false);
  useLayoutEffect(() => {
    // The Select button is back. An empty archive has none.
    if (wasSelecting.current && !selecting)
      (selectButton.current || heading.current).focus({ preventScroll: true });
    wasSelecting.current = selecting;
  }, [selecting]);
  return (
    <>
      {!!error && <p role="alert">{error}</p>}
      <div className="heading">
        <h1 ref={heading} tabIndex={-1}>
          Print archive
        </h1>
        {active.length > 0 && (
          <div className="controls">
            <button type="button" disabled={busy} onClick={openTimeline}>
              <CalendarDays />
              Timeline
            </button>
            {!selected && (
              <button
                ref={selectButton}
                type="button"
                disabled={busy}
                onClick={() => {
                  setMessage("");
                  setSelected(new Set());
                }}
              >
                <SquareCheckBig />
                Select
              </button>
            )}
            <AddPrints
              disabled={busy}
              choose={choose}
              scan={scan}
              importFolder={openImport}
            />
          </div>
        )}
      </div>
      {!!catalog.recovery && (
        <p className="trash-help" role="status">
          Archive updated. Your previous archive file is in the data folder
          under “{catalog.recovery}”. Once your photos look right and you have a
          backup, you can delete it to free space.
        </p>
      )}
      {!!message && (
        <p className="saved" role="status">
          <Check />
          {message}
        </p>
      )}
      {active.length === 0 ? (
        <section className="empty">
          <div className="stack" aria-hidden="true">
            <img src="/cover.jpg" alt="" />
            <img src="/outing.jpg" alt="" />
            <img src="/place.jpg" alt="" />
          </div>
          <div className="intro">
            <h2>Keep both sides of the story.</h2>
            <p>
              Start with the front of a print. Add the back if you have it. Both
              sides stay on this computer.
            </p>
            <div className="first-steps">
              <button
                type="button"
                className="primary"
                aria-describedby="scan-hint"
                disabled={busy}
                onClick={scan}
              >
                <Smartphone /> Scan with phone
              </button>
              <small id="scan-hint">
                Shows a QR code to open with your phone’s camera.
              </small>
              <Picker multiple disabled={busy} onFiles={choose}>
                <ImagePlus /> Choose photos
              </Picker>
            </div>
            <div className="first-links">
              <button
                type="button"
                className="plain"
                disabled={busy}
                onClick={openImport}
              >
                Import a folder
              </button>
              <button
                type="button"
                className="plain"
                disabled={busy}
                onClick={sample}
              >
                Try a sample print <ArrowRight />
              </button>
            </div>
          </div>
        </section>
      ) : (
        <>
          <div className="toolbar">
            <label className="search">
              <Search />
              <input
                type="search"
                name="query"
                aria-label="Search archive"
                value={search.query}
                onChange={change}
                placeholder="Search names, dates or notes"
              />
            </label>
            <select
              name="filter"
              aria-label="Filter prints"
              value={search.filter}
              onChange={change}
            >
              <option value="all">All prints</option>
              <option value="paired">Front and back</option>
              <option value="front">Front only</option>
              <option value="undated">Missing date</option>
            </select>
            <select
              name="sort"
              aria-label="Sort prints"
              value={search.sort}
              onChange={change}
            >
              <option value="recent">Newest added</option>
              <option value="title">Title A–Z</option>
            </select>
            <small role="status">{amount(visible.length)}</small>
          </div>
          {selected ? (
            <SelectionBar
              chosen={chosen}
              visible={visible}
              setSelected={setSelected}
              merge={merge}
              done={stopSelecting}
            />
          ) : (
            visible.length > 0 && (
              <Export prints={visible} total={active.length} />
            )
          )}
          <section className="grid" aria-label="Prints">
            {visible.map((p) => (
              <PrintCard
                key={p.id}
                print={p}
                disabled={busy}
                onOpen={openPrint}
                onSelect={selected ? select : undefined}
                selected={!!selected?.has(p.id)}
              />
            ))}
          </section>
          {!visible.length && (
            <div className="no-results">
              <p>No prints match your search.</p>
              <button type="button" onClick={clearFilters}>
                Clear filters
              </button>
            </div>
          )}
        </>
      )}
      {!!busy && <p role="status">Preparing your print…</p>}
    </>
  );
}
