import React, { useEffect, useState, useRef } from "react";
import { createRoot } from "react-dom/client";
import {
  Camera,
  Check,
  Send,
  ImagePlus,
  Plus,
  RotateCcw,
  Trash2,
} from "lucide-react";
import { chacha20poly1305 } from "@noble/ciphers/chacha.js";
import { bytesToHex, hexToBytes } from "@noble/ciphers/utils.js";
import { useAsyncAction } from "../src/useAsyncAction.js";
import "@fontsource-variable/dm-sans/wght.css";
import "@fontsource/dm-serif-text/latin-400.css";
import "../src/style.css";
import "./phone.css";
import logo from "../public/pixlbox-wordmark.webp";

const random = (size) =>
  bytesToHex(crypto.getRandomValues(new Uint8Array(size)));
function pairing() {
  try {
    const fragment = location.hash.slice(1);
    if (fragment) {
      history.replaceState(null, "", "/");
      if (!/^[a-f0-9]{48}\.[a-f0-9]{64}$/.test(fragment)) return null;
      const [token, key] = fragment.split(".");
      const session = { token, key, device: random(16) };
      sessionStorage.setItem("pair", JSON.stringify(session));
      return session;
    }
    return JSON.parse(sessionStorage.getItem("pair"));
  } catch {
    return null;
  }
}
const pair = pairing();
async function request(path, id = "", body) {
  const response = await fetch("/" + path, {
    method: "POST",
    headers: {
      "X-Pair": pair.token,
      "X-Device": pair.device,
      "X-Transfer": id,
    },
    body,
    signal: AbortSignal.timeout(body ? 90000 : 12000),
  });
  const result = await response.json();
  if (!response.ok)
    throw new Error(
      result.error || "Could not connect. Try scanning the code again.",
    );
  return result;
}
async function seal(front, back, id) {
  const bytes = new Uint8Array(4 + front.size + (back?.size || 0));
  new DataView(bytes.buffer).setUint32(0, front.size);
  bytes.set(new Uint8Array(await front.arrayBuffer()), 4);
  if (back) bytes.set(new Uint8Array(await back.arrayBuffer()), 4 + front.size);
  return chacha20poly1305(hexToBytes(pair.key), hexToBytes(id)).encrypt(bytes);
}
function Preview({ label, file, paired, edit }) {
  const [url, setUrl] = useState("");
  useEffect(() => {
    const next = URL.createObjectURL(file);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [file]);
  return (
    <div className="phone-side">
      {url && <img src={url} alt={label + " preview"} />}
      {paired && (
        <button className="plain" onClick={edit}>
          Edit {label.toLowerCase()}
        </button>
      )}
    </div>
  );
}

function Capture({ label, choose, busy, cancel, remove }) {
  const camera = useRef(),
    library = useRef();
  function change(e) {
    const file = e.target.files[0];
    e.target.value = "";
    if (file) choose(file);
  }
  return (
    <fieldset disabled={busy} className="phone-capture">
      <input
        hidden
        type="file"
        capture="environment"
        aria-label={label + " camera"}
        accept="image/*"
        ref={camera}
        onChange={change}
      />
      <input
        hidden
        type="file"
        aria-label={label + " library"}
        accept="image/jpeg,image/png,image/webp"
        ref={library}
        onChange={change}
      />
      <button className="primary" onClick={() => camera.current.click()}>
        <Camera />
        Take photo
      </button>
      <button className="plain" onClick={() => library.current.click()}>
        <ImagePlus />
        Choose from photos
      </button>
      {remove && (
        <button className="plain" onClick={remove}>
          <Trash2 />
          Remove back
        </button>
      )}
      {cancel && <button onClick={cancel}>Cancel</button>}
    </fieldset>
  );
}
function Scanner() {
  const [connected, setConnected] = useState(false);
  const [front, setFront] = useState(null),
    [back, setBack] = useState(null);
  const [id, setId] = useState(""),
    [waiting, setWaiting] = useState(false);
  const [saved, setSaved] = useState(0),
    [problem, setProblem] = useState("");
  const [editing, setEditing] = useState("");
  const { busy, error, setError, run } = useAsyncAction();
  const review = front && !editing;
  const title = !connected
    ? "Connecting to your PC…"
    : waiting
      ? "Check your PC"
      : editing === "Back"
        ? back
          ? "Edit the back"
          : "Add the back"
        : editing
          ? "Retake the front"
          : review
            ? back
              ? "Both sides"
              : "Check your photo"
            : saved
              ? "Next print"
              : "Scan a print";
  const heading = useRef(null);
  const discard = useRef(null);
  const [removed, setRemoved] = useState(false);
  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }, [title]);

  function update(result) {
    setConnected(true);
    setProblem("");
    if (result.state === "waiting") {
      if (result.pending) setId(result.pending);
      setEditing("");
      setWaiting(true);
      setError("");
    } else if (result.state === "saved" || result.state === "skipped") {
      setWaiting(false);
      setId("");
      setEditing("");
      if (result.state === "saved") setSaved((n) => n + 1);
      setRemoved(result.state === "skipped");
      setFront(null);
      setBack(null);
      setError("");
    }
  }
  useEffect(() => {
    if (!pair || busy) return;
    let timer,
      version = 0;
    async function poll() {
      clearTimeout(timer);
      const check = ++version;
      if (document.hidden) return;
      try {
        const result = await request(connected ? "status" : "join", id);
        if (check === version) update(result);
      } catch (e) {
        if (check === version)
          setProblem(
            e instanceof TypeError || e.name === "TimeoutError"
              ? "Can’t reach your PC. Check Wi-Fi and keep the scan session open."
              : e.message,
          );
      }
      if (check === version) timer = setTimeout(poll, waiting ? 1200 : 4000);
    }
    // The camera can suspend the tab. Discard old checks and reconnect on return.
    document.addEventListener("visibilitychange", poll);
    poll();
    return () => {
      version++;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", poll);
    };
  }, [connected, id, waiting, busy]);

  function edit(side) {
    setEditing(side);
    setError("");
  }
  function choose(file) {
    run(async () => {
      if (
        !["image/png", "image/jpeg", "image/webp"].includes(file.type) ||
        !file.size ||
        file.size > 32 * 1024 * 1024
      )
        throw new Error(
          "Choose a JPEG, PNG or WebP up to 32 MiB. For HEIC, switch your camera to JPEG.",
        );
      const url = URL.createObjectURL(file);
      try {
        const photo = new Image();
        photo.src = url;
        await photo.decode().catch(() => {
          throw new Error("Could not open this photo. Try another shot.");
        });
        if (photo.naturalWidth * photo.naturalHeight > 64000000)
          throw new Error("Choose an image under 64 megapixels.");
      } finally {
        URL.revokeObjectURL(url);
      }
      setId("");
      setRemoved(false);
      if (editing === "Back") setBack(file);
      else setFront(file);
      setEditing("");
    });
  }
  function send() {
    run(async () => {
      const transfer = id || random(12);
      setId(transfer);
      try {
        // A failed background check must not block Send. On retry, ask about
        // the same transfer first in case only the response was lost.
        if (problem || id) {
          const status = await request("status", transfer);
          if (status.state !== "ready") return update(status);
        }
        const data = await seal(front, back, transfer);
        update(await request("send", transfer, data));
      } catch (e) {
        if (e instanceof TypeError || e.name === "TimeoutError")
          throw new Error(
            "Send unconfirmed. Keep this page open, check your PC and Wi-Fi, then try again.",
          );
        throw e;
      }
    });
  }
  return (
    <main className="handset">
      <div className="phone-brand">
        <img src={logo} alt="PixlBox" />
        {saved > 0 ? (
          <small className="saved" role="status">
            <Check />
            {saved} saved on your PC
          </small>
        ) : (
          <small>Phone scanner</small>
        )}
      </div>
      {!pair ? (
        <p>
          Start a scan session on your PC and scan its QR code with this phone.
        </p>
      ) : (
        <>
          <div className="phone-title">
            <h1 ref={heading} tabIndex={-1}>
              {title}
            </h1>
            {connected && review && !waiting && !id && (
              <button
                className="delete-print"
                disabled={busy}
                aria-haspopup="dialog"
                onClick={() => discard.current.showModal()}
              >
                <Trash2 />
                Delete
              </button>
            )}
          </div>
          <dialog
            ref={discard}
            className="discard delete-dialog"
            aria-labelledby="discard-heading"
          >
            <h2 id="discard-heading">Delete this scan?</h2>
            <p>
              This clears {back ? "both sides" : "this photo"} from the scanner.
              Your camera roll stays unchanged.
            </p>
            <div className="controls">
              <button onClick={() => discard.current.close()}>
                Keep photo
              </button>
              <button
                className="delete-print"
                onClick={() => {
                  discard.current.close();
                  setFront(null);
                  setBack(null);
                  setRemoved(true);
                  setError("");
                }}
              >
                Delete scan
              </button>
            </div>
          </dialog>
          {(!connected || waiting) && problem && <p role="alert">{problem}</p>}
          {connected &&
            (waiting ? (
              <p role="status">
                Review the print on your PC and choose <b>Save &amp; next</b>.
                Keep this page open for your next photo.
              </p>
            ) : review ? (
              <>
                <fieldset disabled={busy} className="phone-previews">
                  <Preview
                    label="Front"
                    file={front}
                    paired={!!back}
                    edit={() => edit("Front")}
                  />
                  {back && (
                    <Preview
                      label="Back"
                      file={back}
                      paired
                      edit={() => edit("Back")}
                    />
                  )}
                </fieldset>
                <fieldset className="phone-send" disabled={busy}>
                  {(error || problem) && !busy && (
                    <p role="alert">{error || problem}</p>
                  )}
                  <button className="primary" onClick={send}>
                    <Send />
                    {busy ? "Sending…" : "Send to PC"}
                  </button>
                  {!back && (
                    <div className="phone-actions">
                      <button onClick={() => edit("Front")}>
                        <RotateCcw />
                        Retake
                      </button>
                      <button onClick={() => edit("Back")}>
                        <Plus />
                        Add back
                      </button>
                    </div>
                  )}
                </fieldset>
                <small>
                  Check the crop and colors on your PC before saving.
                </small>
              </>
            ) : (
              <>
                {removed && !editing && (
                  <p role="status">Scan removed. Ready for another photo.</p>
                )}
                <p>
                  {editing === "Back"
                    ? "Photograph any handwriting on the back. Both sides will travel together."
                    : "Place the print on a plain surface. Leave a little space around all four edges for cropping."}
                </p>
                {busy && <p role="status">Checking photo…</p>}
                {(error || problem) && !busy && (
                  <p role="alert">{error || problem}</p>
                )}
                <Capture
                  label={editing || "Front"}
                  choose={choose}
                  busy={busy}
                  cancel={front && (() => edit(""))}
                  remove={
                    editing === "Back" &&
                    back &&
                    (() => {
                      setId("");
                      setBack(null);
                      edit("");
                    })
                  }
                />
                {!editing && (
                  <small>Only photos you send go to the paired PC.</small>
                )}
              </>
            ))}
        </>
      )}
    </main>
  );
}
createRoot(document.getElementById("root")).render(<Scanner />);
