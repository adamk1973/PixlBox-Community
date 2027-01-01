import React, { useState, useEffect, useLayoutEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import {
  Plus,
  Smartphone,
  CalendarDays,
  FolderInput,
  Trash2,
  HardDrive,
  RotateCw,
  Copy,
  ArrowLeft,
  Download,
  ScanLine,
  Search,
  ArrowRight,
  Layers,
  ImagePlus,
  Check,
} from "lucide-react";
import "@fontsource-variable/dm-sans/wght.css";
import "@fontsource/dm-serif-text/latin-400.css";
import {
  developScan,
  renderScan,
  scaled,
  toJpeg,
  fullFrame,
  canAutoCrop,
  hasCrop,
} from "./imaging.js";
import { CropEditor } from "./CropEditor.jsx";
import { Enhance } from "./Enhance.jsx";
import { hasAdjustments } from "./adjustments.js";
import { useAsyncAction } from "./useAsyncAction.js";
import { preparePrint, openImage, api } from "./client.js";
import { turnUpright } from "./upright.js";
import { Import, Export } from "./Transfer.jsx";
import { People } from "./People.jsx";
import { PrintPreview } from "./PrintPreview.jsx";
import { TrashDialog } from "./TrashDialog.jsx";
import "./style.css";
import { ScanSession } from "./ScanSession.jsx";
import { Timeline } from "./Timeline.jsx";
import { Restoration } from "./Restoration.jsx";
import { Backup } from "./Backup.jsx";

const filePath = (p, kind) => "/api/prints/" + p.id + "/" + kind;
function usePreview(blob) {
  const [url, set] = useState("");
  useEffect(() => {
    if (!blob) {
      set("");
      return;
    }
    const next = URL.createObjectURL(blob);
    set(next);
    return () => URL.revokeObjectURL(next);
  }, [blob]);
  return url;
}
function Picker({ children, onFile, primary = false, disabled }) {
  const input = useRef();
  return (
    <>
      <input
        ref={input}
        type="file"
        hidden
        accept="image/jpeg,image/png,image/webp"
        onChange={(e) => {
          const file = e.target.files[0];
          e.target.value = "";
          if (file) onFile(file);
        }}
      />
      <button
        type="button"
        className={primary ? "primary" : ""}
        disabled={disabled}
        onClick={() => input.current.click()}
      >
        {children}
      </button>
    </>
  );
}

function Editor({ print, ai, ollama, close, saved, moved, session, editCopy }) {
  const [faces, setFaces] = useState(null);
  const [namesEdited, setNamesEdited] = useState(false);
  const [title, setTitle] = useState(print.title);
  const [taken, setTaken] = useState(print.taken || "");
  const [notes, setNotes] = useState(print.notes || "");
  const [back, setBack] = useState(print.receivedBack || null);
  const [carry, setCarry] = useState(!!session?.sharedDate);
  const [side, setSide] = useState("front");
  const detected = hasCrop(print.corners);
  const automatic = !!(session?.phone || print.copy);
  const [crop, setCrop] = useState(() =>
    automatic && canAutoCrop(print.corners) ? print.corners : fullFrame,
  );
  const [triedCrop, setTriedCrop] = useState(automatic);
  const [turns, setTurns] = useState(print.turns || 0);
  const [enhance, setEnhance] = useState(automatic ? "light" : "natural");
  const [adjustments, setAdjustments] = useState({});
  const [alternate, setAlternate] = useState(false);
  const [preview, setPreview] = useState(null);
  const [fault, setFault] = useState("");
  const [suggestion, setSuggestion] = useState("");
  const [working, setWorking] = useState("");
  const { busy, error, run } = useAsyncAction();
  const isNew = !!print.file;
  const scanPreview = usePreview(preview),
    reverse = usePreview(back);
  const hasBack = !!(back || print.hasBack);
  const edit = { corners: crop, turns, enhance, adjustments };
  const h = useRef();
  const discard = useRef();
  const remove = useRef();
  const deleteTrigger = useRef();
  const deletion = useAsyncAction();
  function deletePrint() {
    deletion.run(async () => {
      if (session) return close();
      moved(await api("prints/" + print.id + "/trash", String(print.version)));
    });
  }
  const cropped = hasCrop(crop);
  const custom = hasAdjustments(adjustments);
  const saveLabel = session
    ? alternate
      ? "Save & finish"
      : "Save & next"
    : alternate
      ? "Save & next"
      : print.copy
        ? "Save copy"
        : isNew
          ? "Save print"
          : "Save changes";
  const adjusted = cropped || turns !== 0 || enhance !== "natural" || custom;
  const dirty = !!(
    back ||
    adjusted ||
    suggestion ||
    namesEdited ||
    title !== print.title ||
    taken !== (print.taken || "") ||
    notes !== (print.notes || "")
  );
  function leave() {
    if (dirty) discard.current.showModal();
    else close();
  }
  useEffect(() => {
    if (!dirty && !busy) return;
    const warn = (event) => {
      event.preventDefault();
      event.returnValue = true;
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty, busy]);
  // Set initial focus before the first paint so it cannot interrupt typing.
  useLayoutEffect(() => {
    window.scrollTo(0, 0);
    h.current.focus({ preventScroll: true });
  }, []);
  useEffect(() => {
    if (!isNew) return;
    let current = true;
    setPreview(null);
    setFault("");
    // Archive thumbnails and duplicate detection are only needed on save.
    async function preparePreview() {
      const { output } = await developScan(print.small, edit);
      if (current) return toJpeg(output);
    }
    preparePreview().then(
      (result) => {
        if (current) setPreview(result);
      },
      (e) => {
        if (current) setFault(e.message);
      },
    );
    return () => {
      current = false;
    };
  }, [turns, enhance, crop, adjustments]);
  const src =
    side === "back"
      ? back
        ? reverse
        : filePath(print, "back")
      : isNew
        ? scanPreview
        : filePath(print, "scan");
  function save(e) {
    e.preventDefault();
    if ((isNew && !preview) || e.currentTarget.querySelector("dialog[open]"))
      return;
    setWorking("save");
    run(async () => {
      if (!title.trim()) throw new Error("Give the print a title.");
      const data = new FormData();
      for (const [k, v] of Object.entries({
        id: print.id,
        title,
        taken,
        notes,
      }))
        data.set(k, v);
      if (isNew) {
        const bitmap = await openImage(print.file);
        try {
          const { scan, thumb } = await renderScan(bitmap, edit);
          data.set("original", print.file);
          data.set("scan", scan);
          data.set("thumb", thumb);
        } finally {
          bitmap.close();
        }
      } else data.set("version", print.version);
      if (faces)
        data.set(
          "faces",
          JSON.stringify(
            faces
              .filter((f) => f.person.trim())
              .map(({ person, descriptor, box }) => ({
                person,
                descriptor,
                box,
              })),
          ),
        );
      if (back) data.set("back", back);
      if (print.transfer) data.set("phoneTransfer", print.transfer);
      saved(await api("prints", data), alternate, carry, turns);
    });
  }
  function copyOriginal() {
    setWorking("copy");
    run(async () => {
      async function read(kind) {
        const response = await fetch(filePath(print, kind));
        if (!response.ok)
          throw new Error("Could not open the " + kind + ". Try again.");
        return response.blob();
      }
      const front = await read("original");
      const copy = await turnUpright(
        await preparePrint(front, title.slice(0, 153) + " (copy)", taken),
      );
      const receivedBack = print.hasBack ? await read("back") : null;
      if (receivedBack) (await openImage(receivedBack)).close();
      editCopy({ ...copy, copy: true, receivedBack, notes });
    });
  }
  function readWriting(provider) {
    setWorking(provider);
    setSuggestion("");
    run(async () => {
      const blob =
        back || (await (await fetch(filePath(print, "back"))).blob());
      const bitmap = await openImage(blob);
      try {
        const result = await api(
          provider,
          await toJpeg(scaled(bitmap, 1200), 0.85),
        );
        setSuggestion(result.text);
      } finally {
        bitmap.close();
      }
    });
  }
  return (
    <form className="editor" onSubmit={save}>
      <div className="editor-top">
        <div className={"editor-row" + (isNew ? " edit-draft" : "")}>
          {!session && (
            <button
              className="plain"
              type="button"
              disabled={busy}
              onClick={leave}
            >
              <ArrowLeft /> Archive
            </button>
          )}
          {(session || !isNew) && (
            <button
              className="delete-print"
              ref={deleteTrigger}
              type="button"
              disabled={busy}
              onClick={() => {
                deletion.setError("");
                remove.current.showModal();
              }}
            >
              <Trash2 />
              Delete
            </button>
          )}
          <h1 ref={h} tabIndex="-1">
            {session
              ? "Review print"
              : print.copy
                ? "Edit a copy"
                : isNew
                  ? "Add a print"
                  : "Print details"}
          </h1>
          {isNew && (
            <Enhance
              image={print.small}
              edit={edit}
              disabled={busy}
              frontOnly={side === "back"}
              onApply={(preset, values) => {
                setSide("front");
                setEnhance(preset);
                setAdjustments(values);
              }}
            />
          )}
          <button
            type="submit"
            className="primary"
            disabled={busy || notes.length > 8000 || (isNew && !preview)}
          >
            {busy && working === "save" ? "Saving…" : saveLabel}
          </button>
        </div>
        {error && <p role="alert">{error}</p>}
      </div>
      <dialog className="discard" ref={discard} aria-labelledby="discard-title">
        <h2 id="discard-title">Discard your changes?</h2>
        <p>
          {isNew
            ? "This print has not been saved."
            : "Your last saved version will stay in the archive."}
        </p>
        <div className="controls">
          <button
            className="primary"
            type="button"
            onClick={() => discard.current.close()}
          >
            Keep editing
          </button>
          <button type="button" onClick={close}>
            Discard changes
          </button>
        </div>
      </dialog>
      {(session || !isNew) && (
        <dialog
          className="discard delete-dialog"
          ref={remove}
          aria-labelledby="remove-title"
          onCancel={(e) => {
            if (deletion.busy) e.preventDefault();
          }}
          onClose={() => deleteTrigger.current?.focus({ preventScroll: true })}
        >
          <h2 id="remove-title">
            {session ? "Delete this scan?" : "Move print to Trash?"}
          </h2>
          <p>
            {session ? (
              <>
                This removes {hasBack ? "both sides" : "the unsaved scan"} and
                any edits from this session.
                {session.phone
                  ? " Your camera roll stays unchanged."
                  : " Your source files stay on your computer."}
              </>
            ) : (
              <>
                Move “{print.title}”{print.hasBack ? " and its back" : ""} to
                Trash? You can restore it from Trash.
                {dirty && " Unsaved changes will be lost."}
              </>
            )}
          </p>
          {deletion.error && <p role="alert">{deletion.error}</p>}
          <div className="controls">
            <button
              type="button"
              disabled={deletion.busy}
              onClick={() => remove.current.close()}
            >
              {session ? "Keep editing" : "Keep print"}
            </button>
            <button
              className="delete-print"
              type="button"
              disabled={deletion.busy}
              onClick={deletePrint}
            >
              <Trash2 />
              {deletion.busy
                ? "Removing…"
                : session
                  ? "Delete scan"
                  : "Move to Trash"}
            </button>
          </div>
        </dialog>
      )}
      {session && (
        <p className="session-progress" role="status">
          {session.count} saved locally ·{" "}
          {session.phone
            ? session.waiting
              ? session.waiting + " more waiting from your phone"
              : "From your phone"
            : session.remaining + " left to review"}
          {session.phone && (
            <button
              className="plain"
              type="button"
              disabled={busy}
              onClick={session.finish}
            >
              Finish session
            </button>
          )}
        </p>
      )}
      <div className="workspace">
        <section className="viewer" aria-label="Photo preview">
          <fieldset
            className="sides"
            aria-label="Sides of print"
            disabled={busy}
          >
            {!hasBack && <span>Front of print</span>}
            {hasBack &&
              ["front", "back"].map((s) => (
                <button
                  key={s}
                  type="button"
                  aria-pressed={side === s}
                  onClick={() => setSide(s)}
                >
                  {s === "front" ? "Front" : "Back"}
                </button>
              ))}
            <Picker
              onFile={(file) => {
                setWorking("back");
                run(async () => {
                  (await openImage(file)).close();
                  setBack(file);
                  setSide("back");
                  setSuggestion("");
                });
              }}
            >
              <ImagePlus />
              {hasBack ? "Replace back" : "Add back of print"}
            </Picker>
          </fieldset>
          <PrintPreview src={src} side={side} fault={fault} />
          {side === "back" && !!(back && print.hasBack) && (
            <p className="crop-result" role="status">
              Saving replaces the back already in your archive. To keep the old
              one, download Original below first.
            </p>
          )}
          {isNew && side === "front" && preview && (triedCrop || adjusted) && (
            <p className="crop-result" role="status">
              {cropped
                ? crop === print.corners
                  ? "Auto crop applied"
                  : "Custom crop applied"
                : "Full photo"}
              {!!turns &&
                turns === print.turns &&
                (print.turnedBy === "last"
                  ? " · Turned like your last print"
                  : " · Turned upright")}
              {enhance === "light" && " · Light enhancement applied"}
              {enhance === "restore" && " · Colors restored"}
              {enhance === "color-negative" && " · Color negative"}
              {enhance === "bw-negative" && " · B&W negative"}
              {custom && " · Custom adjustments"}
              {triedCrop && !cropped && !detected && (
                <span>
                  {" "}
                  No clear edges found. Use Adjust crop to mark the corners.
                </span>
              )}
            </p>
          )}
          <div className="controls">
            {isNew && side === "front" && (
              <>
                {(detected || cropped || !triedCrop) && (
                  <button
                    disabled={busy}
                    type="button"
                    onClick={() => {
                      setTriedCrop(true);
                      setCrop(cropped || !detected ? fullFrame : print.corners);
                    }}
                  >
                    <ScanLine /> {cropped ? "Full photo" : "Auto crop"}
                  </button>
                )}
                <CropEditor
                  image={print.small}
                  corners={crop}
                  turns={turns}
                  disabled={busy}
                  onApply={(next) => {
                    setTriedCrop(true);
                    setCrop(next);
                  }}
                />
                <button
                  disabled={busy}
                  type="button"
                  onClick={() => setTurns((turns + 1) % 4)}
                >
                  <RotateCw /> Rotate
                </button>
              </>
            )}
            {!isNew && (
              <>
                <a
                  href={filePath(print, side === "front" ? "original" : "back")}
                  download={title + "-" + side}
                >
                  <Download /> Original
                </a>
                {side === "front" && (
                  <a
                    href={filePath(print, "scan")}
                    download={title + "-scan.jpg"}
                  >
                    <Download /> Scan
                  </a>
                )}
                {side === "front" && !dirty && (
                  <button type="button" onClick={copyOriginal} disabled={busy}>
                    <Copy />{" "}
                    {busy && working === "copy"
                      ? "Opening original…"
                      : "Edit a copy"}
                  </button>
                )}
              </>
            )}
          </div>
          {!isNew && side === "front" && (
            <Restoration print={print} disabled={busy} />
          )}
        </section>
        <fieldset disabled={busy}>
          <label>
            Title
            <input
              required
              maxLength={160}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </label>
          <label>
            Date or year
            <input
              maxLength={60}
              placeholder="Summer 1978"
              value={taken}
              onChange={(e) => setTaken(e.target.value)}
            />
          </label>
          {session && (
            <label className="carry">
              <input
                type="checkbox"
                checked={carry}
                onChange={(e) => setCarry(e.target.checked)}
              />
              Use this date for the next print
            </label>
          )}
          <label>
            Notes
            <textarea
              rows={3}
              maxLength={8000}
              placeholder="Names, places and the story behind this print"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </label>
          {!isNew && (
            <People
              print={print}
              faces={faces}
              setFaces={setFaces}
              onRename={() => setNamesEdited(true)}
              run={run}
              busy={busy}
            />
          )}
          {hasBack && (ai || ollama) && (
            <section className="ai">
              {ollama && (
                <>
                  <p>
                    Read a preview of the back using your Ollama model ({ollama}
                    ).
                  </p>
                  <button type="button" onClick={() => readWriting("ollama")}>
                    {busy && working === "ollama"
                      ? "Reading…"
                      : "Read with Ollama"}
                  </button>
                </>
              )}
              {ai && (
                <>
                  <p>
                    Transcription sends a preview of the back to OpenAI using
                    your key. API charges may apply.
                  </p>
                  <button
                    type="button"
                    onClick={() => readWriting("transcribe")}
                  >
                    {busy && working === "transcribe"
                      ? "Reading…"
                      : "Send preview to OpenAI"}
                  </button>
                </>
              )}
              {suggestion && (
                <>
                  <p className="suggestion">{suggestion}</p>
                  <button
                    type="button"
                    onClick={() => {
                      setNotes([notes, suggestion].filter(Boolean).join("\n"));
                      setSuggestion("");
                    }}
                  >
                    Append to notes
                  </button>
                </>
              )}
            </section>
          )}
          {notes.length > 8000 && (
            <p role="alert">Shorten your notes to 8,000 characters.</p>
          )}
          {isNew && !session?.phone && !print.copy && (
            <label className="carry">
              <input
                type="checkbox"
                checked={alternate}
                onChange={(e) => setAlternate(e.target.checked)}
              />
              {session ? "Finish after this print" : "Add another after saving"}
            </label>
          )}
          {isNew && !session && (
            <button className="plain cancel" type="button" onClick={leave}>
              Cancel
            </button>
          )}
          {isNew && (
            <small>
              {print.copy
                ? "This copy starts from the original photo. Saving creates a separate print. Face labels stay with the first print."
                : "PixlBox keeps your original alongside the edited scan."}
            </small>
          )}
        </fieldset>
      </div>
    </form>
  );
}

function App() {
  const [session, setSession] = useState(null);
  const [timeline, setTimeline] = useState(null);
  const [importing, setImporting] = useState(false),
    [trash, setTrash] = useState(false);
  const [trashAction, setTrashAction] = useState(null);
  const listHeading = useRef(null);
  const moved = (p) => {
    setCatalog((c) => ({
      ...c,
      prints: c.prints.map((x) => (x.id === p.id ? p : x)),
    }));
    exit();
    clearFilters();
    setMessage(p.removed ? "Moved to Trash." : "Print restored.");
    setTrashAction(null);
    if (!p.removed) listHeading.current?.focus();
    setTimeline(null);
  };
  const [filter, setFilter] = useState("all");
  const [sort, setSort] = useState("recent");
  const [catalog, setCatalog] = useState(null),
    [print, setPrint] = useState(null);
  const [query, setQuery] = useState(""),
    [message, setMessage] = useState("");
  const { busy, error, run } = useAsyncAction();
  const [upgrading, setUpgrading] = useState(null);
  const load = () =>
    run(async () => {
      for (;;) {
        try {
          const next = await api("prints");
          setCatalog(next);
          return next;
        } catch (e) {
          // Archives from earlier versions are copied once into a faster file.
          if (!e.upgrading) throw e;
          setUpgrading(e.upgrading);
          await new Promise((resolve) => setTimeout(resolve, 1000));
        }
      }
    });
  function showTrash(open) {
    clearFilters();
    setMessage("");
    setTrash(open);
    load();
    listHeading.current?.focus();
  }
  function emptied({ deleted }) {
    setCatalog((c) => ({ ...c, prints: c.prints.filter((p) => !p.removed) }));
    setTrashAction(null);
    clearFilters();
    setMessage(
      (deleted === 1 ? "1 print" : deleted + " prints") +
        " permanently deleted.",
    );
    window.scrollTo(0, 0);
    listHeading.current?.focus();
  }
  useEffect(() => {
    load();
  }, []);
  function add(getFile, name, date) {
    run(async () => setPrint(await preparePrint(await getFile(), name, date)));
  }
  function record(p) {
    setCatalog((current) => ({ ...current, prints: [p, ...current.prints] }));
  }
  function start(mode, count = 0) {
    clearFilters();
    setMessage("");
    setSession({ mode, count });
  }
  const active = catalog?.prints.filter((p) => !p.removed) || [];
  const removed = catalog?.prints.filter((p) => p.removed) || [];
  const visible = (trash ? removed : active).filter(
    (p) =>
      (trash ||
        filter === "all" ||
        (filter === "paired" && p.hasBack) ||
        (filter === "front" && !p.hasBack) ||
        (filter === "undated" && !p.taken?.trim())) &&
      query
        .toLowerCase()
        .trim()
        .split(/\s+/)
        .every((word) =>
          [p.title, p.taken, p.notes, p.people || ""]
            .join(" ")
            .toLowerCase()
            .includes(word),
        ),
  );
  if (sort === "title")
    visible.sort((a, b) =>
      a.title.localeCompare(b.title, undefined, { numeric: true }),
    );
  const clearFilters = () => {
    setQuery("");
    setFilter("all");
  };
  const exit = () => {
    setPrint(null);
    setMessage("");
    window.scrollTo(0, 0);
  };
  return (
    <>
      <header>
        <div className="wrap bar">
          <img src="/pixlbox-wordmark.webp" alt="PixlBox" />
          <span>Community</span>
          <small>
            <HardDrive /> Local archive
          </small>
          {catalog && !session && !print && !importing && !timeline && (
            <Backup disabled={busy} />
          )}
        </div>
      </header>
      <main className="wrap">
        {session ? (
          <ScanSession
            initial={session}
            Editor={Editor}
            catalog={catalog}
            saved={record}
            close={(count) => {
              setSession(null);
              setMessage(count ? count + " saved locally." : "");
              window.scrollTo(0, 0);
            }}
          />
        ) : importing ? (
          <Import
            startBatch={() => {
              setImporting(false);
              start("files");
            }}
            close={() => {
              setImporting(false);
              setCatalog(null);
              clearFilters();
              setMessage("");
              load();
            }}
          />
        ) : print ? (
          <Editor
            key={print.id}
            editCopy={setPrint}
            print={print}
            ai={catalog.ai}
            ollama={catalog.ollama}
            moved={moved}
            close={exit}
            saved={(p, next) => {
              setCatalog({
                ...catalog,
                prints: print.file
                  ? [p, ...catalog.prints]
                  : catalog.prints.map((x) => (x.id === p.id ? p : x)),
              });
              exit();
              if (print.file) clearFilters();
              if (next) start("files", 1);
              else setMessage("Saved “" + p.title + "” locally.");
            }}
          />
        ) : timeline ? (
          <Timeline
            prints={active}
            filters={timeline}
            onChange={setTimeline}
            message={message}
            open={(p) => {
              setPrint(p);
              setMessage("");
            }}
            close={() => {
              setTimeline(null);
              setMessage("");
              window.scrollTo(0, 0);
            }}
          />
        ) : (
          <>
            {error && (
              <p role="alert">
                {error}{" "}
                {(!catalog || trash) && <button onClick={load}>Retry</button>}
              </p>
            )}
            {!catalog && busy && !upgrading && (
              <p role="status">Opening your archive…</p>
            )}
            {!catalog && busy && upgrading && (
              <section className="upgrading">
                <h1>Updating your archive</h1>
                <p>
                  This happens once and makes large archives open quickly. Your
                  current archive file is kept as a separate copy.
                </p>
                <progress
                  aria-label="Archive update"
                  value={upgrading.done}
                  max={upgrading.total}
                />
                <p role="status">
                  {upgrading.done} of {upgrading.total} prints
                </p>
              </section>
            )}
            {catalog && (
              <>
                <div className="heading">
                  <h1 ref={listHeading} tabIndex={-1}>
                    {trash ? "Trash" : "Print archive"}
                  </h1>
                  <div className="controls">
                    {!trash && !!active.length && (
                      <button
                        disabled={busy}
                        onClick={() => {
                          setMessage("");
                          setTimeline({});
                        }}
                      >
                        <CalendarDays />
                        Timeline
                      </button>
                    )}
                    <button disabled={busy} onClick={() => showTrash(!trash)}>
                      {trash ? (
                        <>
                          <ArrowLeft />
                          Archive
                        </>
                      ) : (
                        <>
                          <Trash2 />
                          Trash ({removed.length})
                        </>
                      )}
                    </button>
                    {trash && !!removed.length && (
                      <button
                        className="delete-print"
                        aria-haspopup="dialog"
                        disabled={
                          busy || !!error || visible.length !== removed.length
                        }
                        onClick={(e) =>
                          setTrashAction({ trigger: e.currentTarget })
                        }
                      >
                        <Trash2 /> Empty Trash
                      </button>
                    )}
                    {!trash && (
                      <button
                        disabled={busy}
                        onClick={() => setImporting(true)}
                      >
                        <FolderInput /> Import
                      </button>
                    )}
                    {!trash && (
                      <button disabled={busy} onClick={() => start("phone")}>
                        <Smartphone />
                        Scan with phone
                      </button>
                    )}
                    {!trash && !!active.length && (
                      <Picker
                        primary
                        disabled={busy}
                        onFile={(f) => add(() => f)}
                      >
                        <Plus /> Add print
                      </Picker>
                    )}
                  </div>
                </div>
                {catalog.recovery && !trash && (
                  <p className="trash-help" role="status">
                    Archive updated. Your previous archive file is in the data
                    folder under “{catalog.recovery}”. Once your photos look
                    right and you have a backup, you can delete it to free
                    space.
                  </p>
                )}
                {message && (
                  <p className="saved" role="status">
                    <Check />
                    {message}
                  </p>
                )}
                {trash && !!removed.length && (
                  <p className="trash-help">
                    Open a print to preview or restore it. Prints stay here
                    until you restore them or empty Trash.
                  </p>
                )}
                {trashAction && (
                  <TrashDialog
                    print={trashAction.print}
                    removed={removed}
                    close={(changed) => {
                      setTrashAction(null);
                      if (changed) showTrash(true);
                      else trashAction.trigger.focus({ preventScroll: true });
                    }}
                    restored={moved}
                    emptied={emptied}
                  />
                )}
                {trash && !removed.length ? (
                  !busy &&
                  !error && (
                    <section className="trash-empty">
                      <Trash2 />
                      <h2>Trash is empty</h2>
                      <p>
                        Prints you delete from your archive will appear here.
                      </p>
                    </section>
                  )
                ) : !trash && active.length === 0 ? (
                  <section className="empty">
                    <div className="stack" aria-hidden="true">
                      <img src="/cover.jpg" alt="" />
                      <img src="/outing.jpg" alt="" />
                      <img src="/place.jpg" alt="" />
                    </div>
                    <div className="intro">
                      <h2>Keep both sides of the story.</h2>
                      <p>
                        Start with a photo or scan of the front. Add the back if
                        you have it. Both sides stay on this computer.
                      </p>
                      <Picker
                        primary
                        disabled={busy}
                        onFile={(f) => add(() => f)}
                      >
                        <Plus /> Add your first print
                      </Picker>
                      <button
                        className="plain"
                        disabled={busy}
                        onClick={() =>
                          add(
                            async () =>
                              new File(
                                [await (await fetch("/place.jpg")).blob()],
                                "place.jpg",
                                { type: "image/jpeg" },
                              ),
                            "Mount Sneffels, Colorado",
                            "October 1940",
                          )
                        }
                      >
                        Try a sample print <ArrowRight />
                      </button>
                    </div>
                  </section>
                ) : (
                  <>
                    <div className="toolbar">
                      <label className="search">
                        <Search />
                        <input
                          type="search"
                          aria-label={trash ? "Search Trash" : "Search archive"}
                          value={query}
                          onChange={(e) => setQuery(e.target.value)}
                          placeholder="Search names, dates or notes"
                        />
                      </label>
                      {!trash && (
                        <>
                          <select
                            aria-label="Filter prints"
                            value={filter}
                            onChange={(e) => setFilter(e.target.value)}
                          >
                            <option value="all">All prints</option>
                            <option value="paired">Front and back</option>
                            <option value="front">Front only</option>
                            <option value="undated">Missing date</option>
                          </select>
                          <select
                            aria-label="Sort prints"
                            value={sort}
                            onChange={(e) => setSort(e.target.value)}
                          >
                            <option value="recent">Newest added</option>
                            <option value="title">Title A–Z</option>
                          </select>
                        </>
                      )}
                      <small role="status">
                        {visible.length}{" "}
                        {visible.length === 1 ? "print" : "prints"}
                      </small>
                    </div>
                    {!trash && visible.length > 0 && (
                      <Export prints={visible} total={active.length} />
                    )}
                    {trash && visible.length !== removed.length && (
                      <button className="plain" onClick={clearFilters}>
                        Clear search to see all of Trash
                      </button>
                    )}
                    <section className="grid" aria-label="Prints">
                      {visible.map((p) => (
                        <button
                          disabled={busy}
                          key={p.id}
                          aria-haspopup={trash ? "dialog" : undefined}
                          onClick={(e) =>
                            trash
                              ? setTrashAction({
                                  print: p,
                                  trigger: e.currentTarget,
                                })
                              : setPrint(p)
                          }
                        >
                          <img
                            src={filePath(p, "thumb")}
                            alt=""
                            loading="lazy"
                          />
                          <strong>{p.title}</strong>
                          <small>
                            {p.taken}{" "}
                            {!!p.hasBack && (
                              <span>
                                <Layers /> Both sides
                              </span>
                            )}
                          </small>
                        </button>
                      ))}
                    </section>
                    {!visible.length && (
                      <div className="no-results">
                        <p>No prints match your search.</p>
                        {!trash && (
                          <button onClick={clearFilters}>Clear filters</button>
                        )}
                      </div>
                    )}
                  </>
                )}
                {busy && (
                  <p role="status">
                    {trash ? "Checking Trash…" : "Preparing your print…"}
                  </p>
                )}
              </>
            )}
          </>
        )}
      </main>
    </>
  );
}
createRoot(document.querySelector("#root")).render(<App />);
