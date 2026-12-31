import React, { useState, useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import {
  Plus,
  HardDrive,
  RotateCw,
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
  checkPhotoFile,
  decode,
  detectPrint,
  renderScan,
  scaled,
  toJpeg,
  fullFrame,
} from "./imaging.js";
import { useAsyncAction } from "./useAsyncAction.js";
import "./style.css";

const filePath = (p, kind) => "/api/prints/" + p.id + "/" + kind;
async function api(path, body) {
  const response = await fetch(
    "/api/" + path,
    body ? { method: "POST", headers: { "X-PixlBox": "1" }, body } : undefined,
  );
  const data = await response.json();
  if (!response.ok)
    throw new Error(data.error || "Could not reach the archive.");
  return data;
}
async function openImage(file) {
  checkPhotoFile(file);
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type))
    throw new Error("Choose a JPEG, PNG or WebP file.");
  const bitmap = await decode(file);
  if (
    Math.min(bitmap.width, bitmap.height) < 2 ||
    bitmap.width * bitmap.height > 64000000
  ) {
    bitmap.close();
    throw new Error("Choose a photograph up to 64 megapixels.");
  }
  return bitmap;
}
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

function Editor({ print, ai, close, saved }) {
  const [title, setTitle] = useState(print.title);
  const [taken, setTaken] = useState(print.taken || "");
  const [notes, setNotes] = useState(print.notes || "");
  const [back, setBack] = useState(null);
  const [side, setSide] = useState("front");
  const [crop, setCrop] = useState(false);
  const [turns, setTurns] = useState(0);
  const [enhance, setEnhance] = useState("natural");
  const [preview, setPreview] = useState(null);
  const [fault, setFault] = useState("");
  const [suggestion, setSuggestion] = useState("");
  const [working, setWorking] = useState("");
  const { busy, error, run } = useAsyncAction();
  const isNew = !!print.file;
  const thumb = usePreview(preview?.thumb),
    reverse = usePreview(back);
  const hasBack = !!back || print.hasBack;
  const edit = { corners: crop ? print.corners : fullFrame, turns, enhance };
  const h = useRef();
  useEffect(() => {
    h.current.focus();
  }, []);
  useEffect(() => {
    if (!isNew) return;
    let current = true;
    setPreview(null);
    setFault("");
    renderScan(print.small, edit).then(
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
  }, [turns, enhance, crop]);
  const src =
    side === "back"
      ? back
        ? reverse
        : filePath(print, "back")
      : isNew
        ? thumb
        : filePath(print, "scan");
  function save(e) {
    e.preventDefault();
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
      if (back) data.set("back", back);
      saved(await api("prints", data));
    });
  }
  function readWriting() {
    setWorking("read");
    run(async () => {
      const blob =
        back || (await (await fetch(filePath(print, "back"))).blob());
      const bitmap = await openImage(blob);
      try {
        const result = await api(
          "transcribe",
          await toJpeg(scaled(bitmap, 1200), 0.85),
        );
        setSuggestion(result.text);
      } finally {
        bitmap.close();
      }
    });
  }
  return (
    <form onSubmit={save}>
      <button className="plain" type="button" disabled={busy} onClick={close}>
        <ArrowLeft /> Archive
      </button>
      <h1 ref={h} tabIndex="-1">
        {isNew ? "Add a print" : "Print details"}
      </h1>
      <div className="workspace">
        <section className="viewer" aria-label="Photo preview">
          <div className="stage">
            {src ? (
              <img
                src={src}
                alt={side === "front" ? "Front of print" : "Back of print"}
              />
            ) : (
              <span role="status">{fault || "Preparing preview…"}</span>
            )}
          </div>
          <div className="controls">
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
            {isNew && side === "front" && (
              <>
                <button
                  disabled={busy}
                  type="button"
                  aria-pressed={crop}
                  onClick={() => setCrop(!crop)}
                >
                  <ScanLine /> Auto crop
                </button>
                <button
                  disabled={busy}
                  type="button"
                  onClick={() => setTurns((turns + 1) % 4)}
                >
                  <RotateCw /> Rotate
                </button>
                <select
                  aria-label="Color treatment"
                  value={enhance}
                  disabled={busy}
                  onChange={(e) => setEnhance(e.target.value)}
                >
                  <option value="natural">Natural</option>
                  <option value="light">Light enhance</option>
                  <option value="restore">Restore faded colors</option>
                  <option value="color-negative">Color negative</option>
                  <option value="bw-negative">B&amp;W negative</option>
                </select>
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
              </>
            )}
          </div>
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
          <label>
            Notes
            <textarea
              rows={4}
              maxLength={8000}
              placeholder="Names, places and the story behind this print"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </label>
          {!print.hasBack && (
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
              {back ? "Replace back" : "Add back of print"}
            </Picker>
          )}
          {hasBack && ai && (
            <section className="ai">
              <p>
                Transcription sends a preview of the back to OpenAI using your
                key. API charges may apply.
              </p>
              <button type="button" onClick={readWriting}>
                {busy && working === "read"
                  ? "Reading…"
                  : "Send preview to OpenAI"}
              </button>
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
          {error && <p role="alert">{error}</p>}
          <div className="actions">
            <button
              type="submit"
              className="primary"
              disabled={busy || notes.length > 8000 || (isNew && !preview)}
            >
              {busy && working === "save"
                ? "Saving…"
                : isNew
                  ? "Save print"
                  : "Save changes"}
            </button>
            <button type="button" onClick={close}>
              Cancel
            </button>
          </div>
          {isNew && (
            <small>
              PixlBox keeps your original file alongside the edited scan.
            </small>
          )}
        </fieldset>
      </div>
    </form>
  );
}

function App() {
  const [catalog, setCatalog] = useState(null),
    [print, setPrint] = useState(null);
  const [query, setQuery] = useState(""),
    [message, setMessage] = useState("");
  const { busy, error, run } = useAsyncAction();
  const load = () => run(async () => setCatalog(await api("prints")));
  useEffect(() => {
    load();
  }, []);
  function add(getFile, name, date) {
    run(async () => {
      const file = await getFile();
      const bitmap = await openImage(file);
      try {
        const small = scaled(bitmap, 1400);
        setPrint({
          id: crypto.randomUUID(),
          file,
          small,
          corners: detectPrint(small),
          title: name || file.name.replace(/\.[^.]+$/, "").slice(0, 160),
          taken: date,
        });
      } finally {
        bitmap.close();
      }
    });
  }
  const visible = catalog?.prints.filter((p) =>
    query
      .toLowerCase()
      .trim()
      .split(/\s+/)
      .every((word) =>
        [p.title, p.taken, p.notes].join(" ").toLowerCase().includes(word),
      ),
  );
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
        </div>
      </header>
      <main className="wrap">
        {print ? (
          <Editor
            print={print}
            ai={catalog.ai}
            close={exit}
            saved={(p) => {
              setCatalog({
                ...catalog,
                prints: print.file
                  ? [p, ...catalog.prints]
                  : catalog.prints.map((x) => (x.id === p.id ? p : x)),
              });
              exit();
              setQuery("");
              setMessage("Saved “" + p.title + "” locally.");
            }}
          />
        ) : (
          <>
            {error && (
              <p role="alert">
                {error} {!catalog && <button onClick={load}>Retry</button>}
              </p>
            )}
            {!catalog && busy && <p role="status">Opening your archive…</p>}
            {catalog && (
              <>
                <div className="heading">
                  <h1>Print archive</h1>
                  {!!catalog.prints.length && (
                    <Picker
                      primary
                      disabled={busy}
                      onFile={(f) => add(() => f)}
                    >
                      <Plus /> Add print
                    </Picker>
                  )}
                </div>
                {message && (
                  <p className="saved" role="status">
                    <Check />
                    {message}
                  </p>
                )}
                {catalog.prints.length === 0 ? (
                  <section className="empty">
                    <div className="stack" aria-hidden="true">
                      <img src="/cover.jpg" alt="" />
                      <img src="/outing.jpg" alt="" />
                      <img src="/place.jpg" alt="" />
                    </div>
                    <div className="intro">
                      <h2>Keep both sides of the story.</h2>
                      <p>
                        Choose a photo, add the handwriting on the back and save
                        both sides on this computer.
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
                          aria-label="Search archive"
                          value={query}
                          onChange={(e) => setQuery(e.target.value)}
                          placeholder="Search names, dates and notes"
                        />
                      </label>
                      <small>
                        {visible.length}{" "}
                        {visible.length === 1 ? "print" : "prints"}
                      </small>
                    </div>
                    <section className="grid" aria-label="Prints">
                      {visible.map((p) => (
                        <button key={p.id} onClick={() => setPrint(p)}>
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
                    {!visible.length && <p>No prints match your search.</p>}
                  </>
                )}
                {busy && <p role="status">Preparing your print…</p>}
              </>
            )}
          </>
        )}
      </main>
    </>
  );
}
createRoot(document.querySelector("#root")).render(<App />);
