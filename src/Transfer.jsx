import React, { useEffect, useState, useRef } from "react";
import {
  FolderInput,
  FolderOutput,
  X,
  Download,
  ArrowLeft,
  ArrowRight,
  Files,
} from "lucide-react";
import {
  canAutoCrop,
  detectPrint,
  fullFrame,
  renderScan,
  scaled,
} from "./imaging.js";
import { planImport, exportPrints } from "./transfer.js";
import { stampScan } from "./reedit.js";
import { useLeaveGuard } from "./navigation.js";
import { useAsyncAction } from "./useAsyncAction.js";
import { api, openImage, request, saveFile } from "./client.js";

export function Import({ close, startBatch, imported }) {
  const folder = useRef(),
    multiple = useRef(),
    stop = useRef(false);
  const { busy, error, run } = useAsyncAction();
  const [plan, setPlan] = useState(null),
    [index, setIndex] = useState(0),
    [report, setReport] = useState(null);
  const [useDates, setUseDates] = useState(true);
  const [autoCrop, setAutoCrop] = useState(false);
  const leaving = useRef(null);
  const leave = useRef(null);
  useLeaveGuard((proceed) => {
    if (!busy) return false;
    leave.current = proceed;
    if (!leaving.current.open) leaving.current.showModal();
    return true;
  });
  useEffect(() => {
    if (!busy) {
      // The import ran out while the question was open. Nothing is at risk now.
      leaving.current.close();
      return;
    }
    const warn = (event) => {
      event.preventDefault();
      event.returnValue = true;
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [busy]);
  function choose(e) {
    const input = e.target;
    if (input.files.length) {
      setPlan(planImport(input.files));
      setReport(null);
      setIndex(0);
    }
    input.value = "";
  }
  function start() {
    run(async () => {
      stop.current = false;
      const summary = {
        saved: 0,
        duplicate: 0,
        cropped: 0,
        failures: [],
        waiting: [],
      };
      setReport(null);
      let n = 0;
      for (const item of plan.items) {
        if (stop.current) {
          summary.waiting.push(item);
          continue;
        }
        setIndex(++n);
        // Name the side that failed, not always the front.
        let opened = item.file;
        const openSide = (side) => openImage((opened = side));
        try {
          const { file, back, enhanced, title, taken } = item;
          if (back) (await openSide(back)).close();
          if (enhanced) (await openSide(file)).close();
          // Keep the scanner's own correction as the edited scan.
          const bitmap = await openSide(enhanced || file);
          try {
            const outline = autoCrop
              ? detectPrint(scaled(bitmap, 1400))
              : fullFrame;
            const crop = canAutoCrop(outline);
            const edit = {
              corners: crop ? outline : fullFrame,
              turns: 0,
              enhance: "natural",
            };
            const { scan, thumb } = await renderScan(bitmap, edit);
            const form = new FormData();
            for (const [k, v] of Object.entries({
              bulk: "1",
              id: crypto.randomUUID(),
              title,
              taken: useDates ? taken : "",
              notes: "",
              original: file,
              // The original cannot give the scanner's correction again.
              scan: await stampScan(scan, enhanced ? null : edit),
              thumb,
            }))
              form.set(k, v);
            if (back) form.set("back", back);
            opened = file;
            const result = await api("prints", form);
            if (result.duplicate) summary.duplicate++;
            else {
              summary.saved++;
              if (crop) summary.cropped++;
            }
          } finally {
            bitmap.close();
          }
        } catch (err) {
          summary.waiting.push(item);
          if (err.offline) {
            // Every other file would fail the same way. Wait for a retry.
            stop.current = true;
            summary.offline = err.message;
          } else
            summary.failures.push(
              (opened.webkitRelativePath || opened.name) + " · " + err.message,
            );
        }
      }
      setReport(summary);
      setPlan({ ...plan, items: summary.waiting });
      setIndex(0);
      if (summary.saved || summary.duplicate) void imported();
    });
  }
  const dated = plan?.items.some((item) => item.taken);
  const nothing = !!plan && !report && !plan.items.length;
  return (
    <section className="importer">
      <dialog className="discard" ref={leaving} aria-labelledby="stop-title">
        <h2 id="stop-title">Stop importing?</h2>
        <p>
          Prints already saved stay in your archive. Import the same folder
          again later to add the rest.
        </p>
        <div className="controls">
          <button
            className="primary"
            type="button"
            onClick={() => leaving.current.close()}
          >
            Keep importing
          </button>
          <button
            type="button"
            onClick={() => {
              stop.current = true;
              leave.current();
            }}
          >
            Stop and leave
          </button>
        </div>
      </dialog>
      <button className="plain" disabled={busy} onClick={close}>
        <ArrowLeft /> Archive
      </button>
      <h1>Import prints</h1>
      <p>
        Select files or a folder from this computer or a mounted network drive.
        PixlBox copies the images into your archive and leaves the source
        untouched.
      </p>
      <div className="controls">
        <input
          ref={folder}
          type="file"
          hidden
          webkitdirectory=""
          multiple
          onChange={choose}
        />
        <input
          ref={multiple}
          type="file"
          hidden
          multiple
          accept="image/png,image/jpeg,image/webp"
          onChange={choose}
        />
        <button disabled={busy} onClick={() => folder.current.click()}>
          <FolderInput /> Choose folder
        </button>
        <button disabled={busy} onClick={() => multiple.current.click()}>
          <Files /> Choose files
        </button>
      </div>
      <small>JPEG, PNG or WebP · 32 MiB per side</small>
      {!plan && (
        <button disabled={busy} onClick={startBatch}>
          Review one at a time <ArrowRight />
        </button>
      )}
      <section className="transfer-box">
        {plan ? (
          <>
            {!!report && (
              <p role="status">
                {report.saved} saved · {report.duplicate} already imported ·{" "}
                {report.failures.length} failed ·{" "}
                {report.waiting.length - report.failures.length} paused
                {report.cropped > 0 &&
                  " · " + report.cropped + " cropped automatically"}
              </p>
            )}
            {!!report?.offline && <p role="alert">{report.offline}</p>}
            {!!report?.failures.length && (
              <ul role="alert">
                {report.failures.map((x, i) => (
                  <li key={i}>{x}</li>
                ))}
              </ul>
            )}
            {!!nothing && (
              <p role="alert">
                No photos PixlBox can import. Convert HEIC or TIFF files to JPEG
                first.
              </p>
            )}
            {!!plan.warnings.length && (
              <details open={nothing}>
                <summary>Skipped items ({plan.warnings.length})</summary>
                <ul>
                  {plan.warnings.map((x, i) => (
                    <li key={i}>{x}</li>
                  ))}
                </ul>
              </details>
            )}
            {!!plan.items.length && (
              <>
                <strong>
                  {plan.items.length}{" "}
                  {plan.items.length === 1 ? "print" : "prints"} ready ·{" "}
                  {plan.items.filter((x) => x.back).length} paired
                </strong>
                <fieldset className="import-options" disabled={busy}>
                  {!!dated && (
                    <label className="carry">
                      <input
                        type="checkbox"
                        checked={useDates}
                        onChange={(e) => setUseDates(e.target.checked)}
                      />
                      Use folder years as dates
                    </label>
                  )}
                  <label className="carry">
                    <input
                      type="checkbox"
                      aria-describedby="crop-note"
                      checked={autoCrop}
                      onChange={(e) => setAutoCrop(e.target.checked)}
                    />
                    Crop and straighten automatically
                  </label>
                  <small id="crop-note">
                    For prints photographed or scanned with a border around
                    them. Unclear edges stay uncropped. Originals are always
                    kept.
                  </small>
                </fieldset>
                <ul tabIndex={0} aria-label="Prints to import">
                  {plan.items
                    .slice(0, 100)
                    .map(({ file, back, enhanced, taken }, i) => (
                      <li key={i}>
                        {file.webkitRelativePath || file.name}
                        {!!enhanced && " + " + enhanced.name + " (enhanced)"}
                        {!!back && " + " + back.name}
                        {!!taken && !!useDates && <small>Date: {taken}</small>}
                      </li>
                    ))}
                </ul>
                {plan.items.length > 6 && (
                  <small>
                    Scroll the list to check it.
                    {plan.items.length > 100 && " It shows the first 100."}
                  </small>
                )}
                {busy ? (
                  <>
                    <progress
                      aria-label="Import progress"
                      value={Math.max(0, index - 1)}
                      max={plan.items.length}
                    />
                    <p role="status">
                      Processing {index} of {plan.items.length}
                    </p>
                    <button
                      onClick={(e) => {
                        stop.current = true;
                        e.currentTarget.disabled = true;
                      }}
                    >
                      Pause after this print
                    </button>
                  </>
                ) : (
                  <button className="primary" onClick={start}>
                    {report ? "Retry remaining" : "Import prints"}
                  </button>
                )}
              </>
            )}
            {!plan.items.length && !nothing && (
              <button className="primary" onClick={close}>
                View archive
              </button>
            )}
          </>
        ) : (
          <>
            <strong>Pair both sides automatically</strong>
            <p>
              Keep each pair in the same folder. Use matching names such as{" "}
              <b>Fair_front.jpg</b> and <b>Fair_back.jpg</b>, or{" "}
              <b>Fair_a.jpg</b> and <b>Fair_b.jpg</b>. A plain front like{" "}
              <b>Fair.jpg</b> also works. Epson FastFoto folders pair up too,
              with the original and its color-corrected copy kept together.
            </p>
            <small>
              Review pairs before importing. Ambiguous matches and lone backs
              are skipped.
            </small>
          </>
        )}
        {!!error && <p role="alert">{error}</p>}
      </section>
    </section>
  );
}

export function Export({ prints, total }) {
  const modal = useRef();
  const [progress, setProgress] = useState(0),
    [result, setResult] = useState(""),
    [task, setTask] = useState("");
  const { busy, error, setError, run } = useAsyncAction();
  const count =
    prints.length + " " + (prints.length === 1 ? "print" : "prints");
  const canChoose = !!window.showDirectoryPicker;
  function save(kind) {
    run(async () => {
      setProgress(0);
      setResult("");
      setTask(kind);
      const root =
        kind === "zip"
          ? null
          : await window.showDirectoryPicker({
              mode: "readwrite",
              id: "pixlbox-photos",
            });
      if (kind === "immich") {
        const name = await exportPrints(root, prints, setProgress, request);
        setResult(
          "Saved " +
            count +
            " in " +
            name +
            ". Add this folder as a read-only external library in Immich.",
        );
        return;
      }
      const { savePhotos } = await import("./save-photos.js");
      const output = await savePhotos(prints, root, setProgress, request);
      if (output.blob) {
        saveFile(output.blob, output.name);
        setResult(
          "Download started. Open " +
            output.name +
            " in Downloads and choose Extract All to see your photos.",
        );
      } else
        setResult(
          "Saved and verified " +
            count +
            " in " +
            root.name +
            " / " +
            output.name +
            ". Open Photos to view them.",
        );
    });
  }
  return (
    <>
      <button
        className="plain pc-export"
        type="button"
        aria-haspopup="dialog"
        onClick={() => {
          setError("");
          setResult("");
          modal.current.querySelector("details")?.removeAttribute("open");
          modal.current.showModal();
        }}
      >
        <FolderOutput /> Save to computer
      </button>
      <dialog
        className="pc-dialog"
        ref={modal}
        aria-labelledby="export-title"
        onCancel={(e) => {
          if (busy) e.preventDefault();
        }}
      >
        <div className="pc-heading">
          <h2 id="export-title">Save to computer</h2>
          <button
            aria-label="Close export"
            disabled={busy}
            onClick={() => modal.current.close()}
          >
            <X />
          </button>
        </div>
        <p>
          <strong>{count}</strong>
          {total > prints.length
            ? " matching your filters, out of " + total
            : " from your archive"}
        </p>
        <p>
          Open <b>Photos</b> to see edited fronts and any backs. The folder also
          includes the original fronts and a text file with names, dates and
          notes.
        </p>
        <div className="pc-actions">
          {!!canChoose && (
            <button
              className="primary"
              disabled={busy}
              onClick={() => save("folder")}
            >
              <FolderOutput />
              Choose folder
            </button>
          )}
          <button
            className={canChoose ? "" : "primary"}
            disabled={busy}
            onClick={() => save("zip")}
          >
            <Download />
            Download ZIP
          </button>
        </div>
        <small>
          Choose a private location. Your PixlBox archive stays on this PC.
          Community has no cloud storage limit.
        </small>
        {!!canChoose && (
          <details className="export">
            <summary>Advanced options</summary>
            <b>Export for Immich</b>
            <p>
              For people who run their own Immich photo library. Save edited
              fronts, backs and XMP descriptions.
            </p>
            <button disabled={busy} onClick={() => save("immich")}>
              Choose destination
            </button>
          </details>
        )}
        {!!busy && (
          <p role="status">
            {task === "zip" ? "Preparing ZIP" : "Saving photos"} · {progress} of{" "}
            {prints.length}
          </p>
        )}
        {!!result && <p role="status">{result}</p>}
        {!!error && (
          <p role="alert">
            {error} Check for partial files before retrying. Your archive is
            unchanged.
          </p>
        )}
      </dialog>
    </>
  );
}
