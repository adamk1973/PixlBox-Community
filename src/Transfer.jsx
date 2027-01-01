import React, { useState, useRef } from "react";
import {
  FolderInput,
  FolderOutput,
  ArrowLeft,
  ArrowRight,
  Files,
} from "lucide-react";
import { renderScan, fullFrame } from "./imaging.js";
import { planImport, exportPrints } from "./transfer.js";
import { useAsyncAction } from "./useAsyncAction.js";
import { api, openImage } from "./client.js";

export function Import({ close, startBatch }) {
  const folder = useRef(),
    multiple = useRef(),
    stop = useRef(false);
  const { busy, error, run } = useAsyncAction();
  const [plan, setPlan] = useState(null),
    [index, setIndex] = useState(0),
    [report, setReport] = useState(null);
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
      const summary = { saved: 0, duplicate: 0, failures: [], waiting: [] };
      setReport(null);
      let n = 0;
      for (const item of plan.items) {
        if (stop.current) {
          summary.waiting.push(item);
          continue;
        }
        setIndex(++n);
        try {
          const { file, back, title } = item;
          if (back) (await openImage(back)).close();
          const bitmap = await openImage(file);
          try {
            const { scan, thumb } = await renderScan(bitmap, {
              corners: fullFrame,
              turns: 0,
              enhance: "natural",
            });
            const form = new FormData();
            for (const [k, v] of Object.entries({
              bulk: "1",
              id: crypto.randomUUID(),
              title,
              taken: "",
              notes: "",
              original: file,
              scan,
              thumb,
            }))
              form.set(k, v);
            if (back) form.set("back", back);
            const result = await api("prints", form);
            if (result.duplicate) summary.duplicate++;
            else summary.saved++;
          } finally {
            bitmap.close();
          }
        } catch (err) {
          summary.failures.push(
            (item.file.webkitRelativePath || item.file.name) +
              " · " +
              err.message,
          );
          summary.waiting.push(item);
        }
      }
      setReport(summary);
      setPlan({ ...plan, items: summary.waiting });
      setIndex(0);
    });
  }
  return (
    <section className="importer">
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
            {report && (
              <p role="status">
                {report.saved} saved · {report.duplicate} already imported ·{" "}
                {report.failures.length} failed ·{" "}
                {report.waiting.length - report.failures.length} paused
              </p>
            )}
            {!!report?.failures.length && (
              <ul role="alert">
                {report.failures.map((x, i) => (
                  <li key={i}>{x}</li>
                ))}
              </ul>
            )}
            {!!plan.warnings.length && (
              <details>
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
                  {plan.items.length} prints ready ·{" "}
                  {plan.items.filter((x) => x.back).length} paired
                </strong>
                <ul>
                  {plan.items.slice(0, 100).map(({ file, back }, i) => (
                    <li key={i}>
                      {file.webkitRelativePath || file.name}
                      {back && " + " + back.name}
                    </li>
                  ))}
                </ul>
                {plan.items.length > 100 && (
                  <small>Showing the first 100 prints.</small>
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
            {!plan.items.length && (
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
              <b>Fair.jpg</b> also works.
            </p>
            <small>
              Review pairs before importing. Ambiguous matches and lone backs
              are skipped.
            </small>
          </>
        )}
        {error && <p role="alert">{error}</p>}
      </section>
    </section>
  );
}

export function Export({ prints }) {
  const [progress, setProgress] = useState(0),
    [result, setResult] = useState("");
  const { busy, error, run } = useAsyncAction();
  return (
    <details className="export">
      <summary>Export for Immich</summary>
      <p>
        Write the {prints.length} visible prints to a new folder, including
        edited fronts, original backs and XMP files with titles, dates, names
        and notes. The back may contain private details and embedded camera
        metadata.
      </p>
      {window.showDirectoryPicker ? (
        <button
          disabled={busy || !prints.length}
          onClick={() =>
            run(async () => {
              setResult("");
              setProgress(0);
              const root = await window.showDirectoryPicker({
                mode: "readwrite",
              });
              const name = await exportPrints(root, prints, setProgress);
              setResult(
                "Saved " +
                  prints.length +
                  " prints in " +
                  name +
                  ". Add this folder as a read-only external library in Immich.",
              );
            })
          }
        >
          <FolderOutput />
          {busy
            ? progress + " of " + prints.length + " saved"
            : "Choose destination"}
        </button>
      ) : (
        <p>Use desktop Edge or Chrome to save a folder.</p>
      )}
      {result && <p role="status">{result}</p>}
      {error && (
        <p role="alert">
          {error} Check the destination for partial files before retrying.
        </p>
      )}
    </details>
  );
}
