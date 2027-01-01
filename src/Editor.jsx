import React, { useState, useEffect, useLayoutEffect, useRef } from "react";
import {
  Trash2,
  RotateCw,
  Copy,
  ArrowLeft,
  Download,
  ScanLine,
  ImagePlus,
  SquarePen,
  Undo2,
} from "lucide-react";
import {
  developScan,
  renderScan,
  toJpeg,
  fullFrame,
  canAutoCrop,
  hasCrop,
} from "./imaging.js";
import { CropEditor } from "./CropEditor.jsx";
import { DateField } from "./DateField.jsx";
import { DeleteDialog, DiscardDialog, NamesDialog } from "./EditorDialogs.jsx";
import { Enhance } from "./Enhance.jsx";
import { hasAdjustments } from "./adjustments.js";
import { useAsyncAction } from "./useAsyncAction.js";
import { preparePrint, openImage, api, photoPath, saveFile } from "./client.js";
import { useLeaveGuard } from "./navigation.js";
import { facesAfterEdit, findEdit, sameFrame } from "./reedit.js";
import { extension } from "./pc-folder.js";
import { withDetails } from "./photo-details.js";
import { turnUpright } from "./upright.js";
import { Pager } from "./Pager.jsx";
import { People } from "./People.jsx";
import { Picker } from "./Picker.jsx";
import { PrintPreview } from "./PrintPreview.jsx";
import { Restoration } from "./Restoration.jsx";
import { Writing } from "./Writing.jsx";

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

async function readPhoto(print, kind) {
  const response = await fetch(photoPath(print, kind));
  if (!response.ok)
    throw new Error("Could not open the " + kind + ". Try again.");
  return response.blob();
}

// A new draft has a file. A saved print opens its original as the source when
// someone chooses to edit the photo again.
export function Editor({
  print,
  ai,
  ollama,
  close,
  saved,
  moved,
  session,
  editCopy,
  pager,
}) {
  const isNew = !!print.file;
  const [faces, setFaces] = useState(null);
  const [namesEdited, setNamesEdited] = useState(false);
  const [title, setTitle] = useState(print.title);
  const [taken, setTaken] = useState(print.taken || "");
  const [notes, setNotes] = useState(print.notes || "");
  const [back, setBack] = useState(print.receivedBack || null);
  const [carry, setCarry] = useState(!!session?.sharedDate);
  const [side, setSide] = useState("front");
  const [reopened, setReopened] = useState(null);
  const source = isNew ? print : reopened;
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
  const scanPreview = usePreview(preview),
    reverse = usePreview(back);
  const heading = useRef(null);
  const discard = useRef(null);
  const remove = useRef(null);
  const names = useRef(null);
  const leaveBy = useRef(close);
  const tools = useRef(null);

  const hasBack = !!(back || print.hasBack);
  const detected = hasCrop(source?.corners);
  const edit = { corners: crop, turns, enhance, adjustments };
  const cropped = hasCrop(crop);
  const custom = hasAdjustments(adjustments);
  const adjusted = cropped || turns !== 0 || enhance !== "natural" || custom;
  // What the saved scan looks like, as far as it could be recognized.
  const before = reopened?.edit;
  const photoChanged =
    !!reopened &&
    (!before ||
      !sameFrame(before, edit) ||
      enhance !== before.enhance ||
      custom);
  const dirty = !!(
    back ||
    (isNew ? adjusted : photoChanged) ||
    suggestion ||
    namesEdited ||
    title !== print.title ||
    taken !== (print.taken || "") ||
    notes !== (print.notes || "")
  );
  const named = faces?.filter((f) => f.person.trim()) ?? reopened?.faces ?? [];
  const movedFaces = photoChanged
    ? facesAfterEdit(named, before, edit)
    : { kept: named, lost: [] };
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

  // Every way out asks first. Back uses the same dialog as the buttons.
  function leave(action = close) {
    leaveBy.current = action;
    if (dirty) discard.current.open();
    else action();
  }
  useLeaveGuard((proceed) => {
    // A scan session asks about all of its prints at once.
    if (session) return false;
    // Same as the disabled Archive button while something is being saved.
    if (busy) return true;
    if (dirty) leave(proceed);
    return dirty;
  });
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
    // Repeated presses of Next keep their focus. The pager restores it.
    if (!pager?.[pager.turned]) heading.current.focus({ preventScroll: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only on arrival
  }, []);
  // Opening or closing the photo edit replaces these buttons.
  const toolsShown = useRef(reopened);
  useLayoutEffect(() => {
    if (toolsShown.current === reopened) return;
    toolsShown.current = reopened;
    tools.current.querySelector("button")?.focus({ preventScroll: true });
  }, [reopened]);
  useEffect(() => {
    if (!source) return;
    let current = true;
    setPreview(null);
    setFault("");
    // Archive thumbnails and duplicate detection are only needed on save.
    async function preparePreview() {
      const { output } = await developScan(source.small, edit);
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
    // edit is rebuilt on every render from the four values listed here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [source, turns, enhance, crop, adjustments]);
  const src =
    side === "back"
      ? back
        ? reverse
        : photoPath(print, "back")
      : source
        ? scanPreview
        : photoPath(print, "scan");

  function submit(e) {
    e.preventDefault();
    if ((source && !preview) || e.currentTarget.querySelector("dialog[open]"))
      return;
    if (movedFaces.lost.length) names.current.open();
    else save();
  }
  function save() {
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
      if (isNew || photoChanged) {
        const bitmap = await openImage(source.file);
        try {
          const { scan, thumb } = await renderScan(bitmap, edit);
          data.set("scan", scan);
          data.set("thumb", thumb);
        } finally {
          bitmap.close();
        }
      }
      if (isNew) data.set("original", print.file);
      else data.set("version", print.version);
      if (faces || (photoChanged && named.length))
        data.set(
          "faces",
          JSON.stringify(
            movedFaces.kept.map(({ person, descriptor, box }) => ({
              person,
              descriptor,
              box,
            })),
          ),
        );
      if (back) data.set("back", back);
      if (print.transfer) data.set("phoneTransfer", print.transfer);
      await saved(await api("prints", data), alternate, carry, turns);
    });
  }
  function editPhoto() {
    setWorking("photo");
    run(async () => {
      const [original, scan, people] = await Promise.all([
        readPhoto(print, "original"),
        readPhoto(print, "scan"),
        print.people ? api("people") : [],
      ]);
      const photo = await preparePrint(original, title, taken);
      const bitmap = await openImage(scan);
      try {
        const found = await findEdit(photo, bitmap);
        setCrop(found?.corners ?? fullFrame);
        setTurns(found?.turns ?? 0);
        setEnhance(found?.enhance ?? "natural");
        setAdjustments({});
        setTriedCrop(false);
        setSide("front");
        setReopened({
          ...photo,
          edit: found,
          faces: people.filter((face) => face.id === print.id),
        });
      } finally {
        bitmap.close();
      }
    });
  }
  function copyOriginal() {
    setWorking("copy");
    run(async () => {
      const front = await readPhoto(print, "original");
      const copy = await turnUpright(
        await preparePrint(front, title.slice(0, 153) + " (copy)", taken),
      );
      const receivedBack = print.hasBack
        ? await readPhoto(print, "back")
        : null;
      if (receivedBack) (await openImage(receivedBack)).close();
      editCopy({ ...copy, copy: true, receivedBack, notes });
    });
  }
  function downloadScan() {
    setWorking("scan");
    run(async () => {
      const file = await withDetails(await readPhoto(print, "scan"), print);
      saveFile(file, print.title + "-scan.jpg");
    });
  }
  function downloadStored(event) {
    event.preventDefault();
    if (busy) return;
    setWorking("original");
    run(async () => {
      const file = await readPhoto(
        print,
        side === "front" ? "original" : "back",
      );
      // "Mr. Smith-front" would otherwise be saved without a file type.
      saveFile(file, title + "-" + side + "." + extension(file));
    });
  }

  const enhanceButton = (
    <Enhance
      image={source?.small}
      edit={edit}
      disabled={busy}
      frontOnly={side === "back"}
      onApply={(preset, values) => {
        setSide("front");
        setEnhance(preset);
        setAdjustments(values);
      }}
    />
  );
  return (
    <form className="editor" onSubmit={submit}>
      <div className="editor-top">
        <div className={"editor-row" + (isNew ? " edit-draft" : "")}>
          {!session && (
            <button
              className="plain"
              type="button"
              disabled={busy}
              onClick={() => leave()}
            >
              <ArrowLeft /> Archive
            </button>
          )}
          {!!(session || !isNew) && (
            <button
              className="delete-print"
              type="button"
              disabled={busy}
              onClick={(e) => remove.current.open(e.currentTarget)}
            >
              <Trash2 />
              Delete
            </button>
          )}
          <h1 ref={heading} tabIndex="-1">
            {session
              ? "Review print"
              : print.copy
                ? "Edit a copy"
                : isNew
                  ? "Add a print"
                  : "Print details"}
          </h1>
          {!!isNew && enhanceButton}
          <button
            type="submit"
            className="primary"
            disabled={busy || notes.length > 8000 || !!(source && !preview)}
          >
            {busy && working === "save" ? "Saving…" : saveLabel}
          </button>
        </div>
        {!!error && <p role="alert">{error}</p>}
      </div>
      <DiscardDialog
        ref={discard}
        isNew={isNew}
        discard={() => leaveBy.current()}
      />
      {!!(session || !isNew) && (
        <DeleteDialog
          ref={remove}
          print={print}
          session={session}
          hasBack={hasBack}
          dirty={dirty}
          remove={async () => {
            if (session) return close();
            await moved(
              await api("prints/" + print.id + "/trash", String(print.version)),
            );
          }}
        />
      )}
      {!isNew && (
        <NamesDialog
          ref={names}
          lost={movedFaces.lost}
          known={!!before}
          save={save}
        />
      )}
      {!!session && (
        <p className="session-progress" role="status">
          {session.count} saved locally ·{" "}
          {session.phone
            ? session.waiting
              ? session.waiting + " more waiting from your phone"
              : "From your phone"
            : session.remaining + " left to review"}
          {!!session.phone && (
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
            {!!hasBack &&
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
              onFiles={([file]) => {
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
          <div className="photo">
            <PrintPreview src={src} side={side} fault={fault} />
            {!!pager && (
              <Pager
                pager={pager}
                turned={pager.turned}
                disabled={busy}
                leave={leave}
              />
            )}
          </div>
          {side === "back" && !!(back && print.hasBack) && (
            <p className="crop-result" role="status">
              Saving replaces the back already in your archive. To keep the old
              one, download Original below first.
            </p>
          )}
          {!!source &&
            side === "front" &&
            !!preview &&
            !!(triedCrop || adjusted || reopened) && (
              <p className="crop-result" role="status">
                {cropped
                  ? crop === source.corners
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
                {!!custom && " · Custom adjustments"}
                {!!triedCrop && !cropped && !detected && (
                  <span>
                    {" "}
                    No clear edges found. Use Adjust crop to mark the corners.
                  </span>
                )}
                {!!reopened && (
                  <span>
                    {" "}
                    {!before
                      ? "The earlier crop and colors are not stored, so this starts again from your original photo."
                      : !before.enhance
                        ? "The earlier colors are not stored, so they start again from your original photo."
                        : "You are editing from your original photo, which never changes."}
                  </span>
                )}
              </p>
            )}
          <div className="controls" ref={tools}>
            {!!source && side === "front" && (
              <>
                {!!(detected || cropped || !triedCrop) && (
                  <button
                    disabled={busy}
                    type="button"
                    onClick={() => {
                      setTriedCrop(true);
                      setCrop(
                        cropped || !detected ? fullFrame : source.corners,
                      );
                    }}
                  >
                    <ScanLine /> {cropped ? "Full photo" : "Auto crop"}
                  </button>
                )}
                <CropEditor
                  image={source.small}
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
                {!!reopened && (
                  <>
                    {enhanceButton}
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => setReopened(null)}
                    >
                      <Undo2 /> Keep saved scan
                    </button>
                  </>
                )}
              </>
            )}
            {!source && (
              <>
                {side === "front" && (
                  <button type="button" onClick={editPhoto} disabled={busy}>
                    <SquarePen />{" "}
                    {busy && working === "photo"
                      ? "Opening original…"
                      : "Edit photo"}
                  </button>
                )}
                {side === "front" && !dirty && (
                  <button type="button" onClick={copyOriginal} disabled={busy}>
                    <Copy />{" "}
                    {busy && working === "copy"
                      ? "Opening original…"
                      : "Edit a copy"}
                  </button>
                )}
                <a
                  href={photoPath(
                    print,
                    side === "front" ? "original" : "back",
                  )}
                  download={title + "-" + side}
                  onClick={downloadStored}
                >
                  <Download /> Original
                </a>
                {side === "front" && (
                  <button type="button" onClick={downloadScan} disabled={busy}>
                    <Download /> Scan
                  </button>
                )}
              </>
            )}
          </div>
          {!source && side === "front" && (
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
          <DateField value={taken} onChange={setTaken} />
          {!!session && (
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
              editing={photoChanged}
            />
          )}
          {!!hasBack && !!(ai || ollama) && (
            <Writing
              ai={ai}
              ollama={ollama}
              openBack={() => back || readPhoto(print, "back")}
              suggestion={suggestion}
              setSuggestion={setSuggestion}
              append={(text) =>
                setNotes([notes, text].filter(Boolean).join("\n"))
              }
              run={run}
              busy={busy}
            />
          )}
          {notes.length > 8000 && (
            <p role="alert">Shorten your notes to 8,000 characters.</p>
          )}
          {!!isNew && !session?.phone && !print.copy && (
            <label className="carry">
              <input
                type="checkbox"
                checked={alternate}
                onChange={(e) => setAlternate(e.target.checked)}
              />
              {session ? "Finish after this print" : "Add another after saving"}
            </label>
          )}
          {!!isNew && !session && (
            <button
              className="plain cancel"
              type="button"
              onClick={() => leave()}
            >
              Cancel
            </button>
          )}
          {!!isNew && (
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
