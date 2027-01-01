import React, { useLayoutEffect, useRef, useState } from "react";
import { CalendarDays, NotebookPen, Trash2, X } from "lucide-react";
import { changePrints, reviewFailures } from "./bulk.js";
import { api } from "./client.js";
import { DateField } from "./DateField.jsx";
import { useLeaveGuard } from "./navigation.js";
import { useAsyncAction } from "./useAsyncAction.js";
import "./selection.css";

const amount = (n) => (n === 1 ? "1 print" : n + " prints");

export function SelectionBar({ chosen, visible, setSelected, merge, done }) {
  const first = useRef(null);
  const [task, setTask] = useState(null);
  const shown = new Set(visible.map((p) => p.id));
  const hidden = chosen.filter((p) => !shown.has(p.id)).length;
  const all = chosen.length > 0 && chosen.length - hidden === visible.length;
  useLayoutEffect(() => first.current.focus({ preventScroll: true }), []);
  const action = (name, icon, label, extra) => (
    <button
      type="button"
      className={extra}
      disabled={!chosen.length}
      aria-haspopup="dialog"
      onClick={(e) => setTask({ name, trigger: e.currentTarget })}
    >
      {icon}
      {label}
    </button>
  );
  return (
    <section className="select-bar" aria-label="Selected prints">
      <p role="status">
        <strong>{chosen.length} selected</strong>
        {hidden > 0 && <small>{hidden} not shown</small>}
      </p>
      <div className="select-range">
        <button
          ref={first}
          type="button"
          disabled={!visible.length && !chosen.length}
          onClick={() =>
            setSelected((current) =>
              all
                ? new Set()
                : new Set([...current, ...visible.map((print) => print.id)]),
            )
          }
        >
          {all ? "Clear selection" : "Select all shown"}
        </button>
        <button type="button" onClick={() => done()}>
          <X /> Done
        </button>
      </div>
      <div className="select-actions">
        {action("date", <CalendarDays />, "Set date")}
        {action("notes", <NotebookPen />, "Add note")}
        {action("trash", <Trash2 />, "Move to Trash", "delete-print")}
      </div>
      {!!task && (
        <BulkDialog
          task={task.name}
          prints={chosen}
          merge={merge}
          close={(failed) => {
            setTask(null);
            // Keep only what still needs attention.
            if (failed) setSelected(new Set(failed.map((p) => p.id)));
            task.trigger.focus({ preventScroll: true });
          }}
          done={done}
        />
      )}
    </section>
  );
}

const words = {
  date: {
    title: "Set date",
    confirm: "Set date",
    done: (n) => "Date set on " + amount(n) + ".",
    gone: "left the archive meanwhile.",
  },
  notes: {
    title: "Add a note",
    confirm: "Add note",
    done: (n) => "Note added to " + amount(n) + ".",
    gone: "left the archive meanwhile.",
  },
  trash: {
    title: "Move to Trash?",
    confirm: "Move to Trash",
    done: (n) => amount(n) + " moved to Trash.",
    gone: "left the archive meanwhile.",
  },
  restore: {
    title: "Restore prints?",
    confirm: "Restore",
    done: (n) => amount(n) + " restored.",
    gone: "deleted meanwhile.",
  },
};

export function BulkDialog({ task, prints, merge, close, done }) {
  const dialog = useRef(null);
  const [value, setValue] = useState("");
  const [progress, setProgress] = useState(0);
  const [total, setTotal] = useState(prints.length);
  const [report, setReport] = useState(null);
  const { busy, error, run } = useAsyncAction();
  const text = words[task];
  const needsText = task === "date" || task === "notes";
  const dated = prints.filter((p) => p.taken?.trim()).length;
  useLayoutEffect(() => dialog.current.showModal(), []);
  // Half a selection would be changed without a word about the rest.
  useLeaveGuard(() => busy);

  function apply(event) {
    event.preventDefault();
    run(async () => {
      let batch = prints,
        count = report?.count || 0,
        gone = report?.gone || 0;
      if (report) {
        // Use the versions in the archive now. The list shows what failed.
        const { prints: latest } = await api("prints");
        const review = reviewFailures(report.failed, latest, task);
        merge(latest);
        batch = review.ready;
        count += review.saved.length;
        gone += review.gone.length;
      }
      setProgress(0);
      setTotal(batch.length);
      const { changed, failed } = await changePrints(
        batch,
        task,
        value.trim(),
        api,
        setProgress,
      );
      merge(changed);
      count += changed.length;
      if (!failed.length) {
        // Leaving select mode removes this dialog.
        done(
          (count ? text.done(count) : "") +
            (gone ? " " + amount(gone) + " " + text.gone : ""),
        );
        return;
      }
      setReport({ count, gone, failed });
    });
  }

  return (
    <dialog
      ref={dialog}
      className="discard bulk-dialog"
      aria-labelledby="bulk-title"
      onCancel={(e) => {
        if (busy) e.preventDefault();
      }}
      onClose={() => close(report?.failed.map(({ print }) => print))}
    >
      <form onSubmit={apply}>
        <h2 id="bulk-title">{text.title}</h2>
        {report ? (
          <>
            <p role="alert">
              {report.count > 0 && text.done(report.count) + " "}
              {amount(report.failed.length)} could not be changed.
            </p>
            <ul className="bulk-failures" tabIndex={0} aria-label="Not changed">
              {report.failed.map(({ print, message }) => (
                <li key={print.id}>
                  <strong>{print.title}</strong> {message}
                </li>
              ))}
            </ul>
            <p>Try again uses the latest saved details of these prints.</p>
          </>
        ) : task === "trash" ? (
          <p>
            Move {amount(prints.length)} to Trash? You can restore them from
            Trash.
          </p>
        ) : task === "restore" ? (
          <p>
            Return {amount(prints.length)} to your archive? Each comes back with
            its details as they were.
          </p>
        ) : task === "date" ? (
          <>
            <DateField value={value} onChange={setValue} required autoFocus />
            <p>
              Applies to {amount(prints.length)}.
              {dated > 0 &&
                (dated === 1
                  ? " 1 already has a date, which will be replaced."
                  : " " +
                    dated +
                    " already have a date, which will be replaced.")}
            </p>
          </>
        ) : (
          <>
            <label>
              Text to add
              <textarea
                rows={3}
                maxLength={4000}
                required
                autoFocus
                value={value}
                onChange={(e) => setValue(e.target.value)}
              />
            </label>
            <p>
              Goes below the notes already on {amount(prints.length)}. Nothing
              is replaced.
            </p>
          </>
        )}
        {!!busy && (
          <p role="status">
            Saving {progress} of {total}
          </p>
        )}
        {!!error && <p role="alert">{error}</p>}
        <div className="controls">
          <button
            type="button"
            disabled={busy}
            onClick={() => dialog.current.close()}
          >
            {report ? "Close" : task === "trash" ? "Keep prints" : "Cancel"}
          </button>
          <button
            type="submit"
            className={task === "trash" ? "delete-print" : "primary"}
            disabled={busy || (needsText && !value.trim())}
          >
            {busy
              ? "Saving…"
              : report
                ? "Retry " + amount(report.failed.length)
                : text.confirm}
          </button>
        </div>
      </form>
    </dialog>
  );
}
