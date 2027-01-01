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
async function request(path, id = "", body = "") {
  const response = await fetch("/" + path, {
    method: "POST",
    headers: {
      "X-Pair": pair.token,
      "X-Device": pair.device,
      "X-Transfer": id,
    },
    body,
    signal: AbortSignal.timeout(path === "send" ? 90000 : 12000),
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
      {!!url && <img src={url} alt={label + " preview"} />}
      {!!paired && (
        <button className="plain" onClick={edit}>
          Edit {label.toLowerCase()}
        </button>
      )}
    </div>
  );
}

function Capture({ label, choose, busy, quiet, cancel, remove }) {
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
      <button
        className={quiet ? "" : "primary"}
        onClick={() => camera.current.click()}
      >
        <Camera />
        Take photo
      </button>
      <button className="plain" onClick={() => library.current.click()}>
        <ImagePlus />
        Choose from photos
      </button>
      {!!remove && (
        <button className="plain" onClick={remove}>
          <Trash2 />
          Remove back
        </button>
      )}
      {!!cancel && <button onClick={cancel}>Cancel</button>}
    </fieldset>
  );
}
// The camera may not keep its own copy. If the PC goes away before a print is
// saved, offer the photos still held by this page.
function Unsaved({ prints }) {
  const [links, setLinks] = useState([]);
  useEffect(() => {
    const next = prints.flatMap((print, i) =>
      ["front", "back"]
        .filter((side) => print[side])
        .map((side) => ({
          url: URL.createObjectURL(print[side]),
          name:
            "Unsaved print " +
            (i + 1) +
            "_" +
            side +
            "." +
            print[side].type.split("/")[1].replace("jpeg", "jpg"),
        })),
    );
    setLinks(next);
    return () => next.forEach(({ url }) => URL.revokeObjectURL(url));
  }, [prints]);
  return (
    <details className="phone-unsaved">
      <summary>
        {prints.length === 1
          ? "1 sent print may not be saved yet"
          : prints.length + " sent prints may not be saved yet"}
      </summary>
      <p>
        Keep this page open and reconnect your PC. If the scan session has
        ended, download the photos here so you can import them later.
      </p>
      <ul>
        {links.map(({ url, name }) => (
          <li key={url}>
            <a href={url} download={name}>
              {name}
            </a>
          </li>
        ))}
      </ul>
    </details>
  );
}
function Scanner() {
  const [connected, setConnected] = useState(false);
  const [front, setFront] = useState(null),
    [back, setBack] = useState(null);
  const [id, setId] = useState("");
  // Prints on the PC that are not saved or removed there yet.
  const [sent, setSent] = useState([]);
  const held = useRef(sent);
  held.current = sent;
  const [{ waiting, saved }, setProgress] = useState({ waiting: 0, saved: 0 });
  const [problem, setProblem] = useState("");
  const [editing, setEditing] = useState("");
  const { busy, error, setError, run } = useAsyncAction();
  const review = front && !editing;
  // Nothing can be sent for now. Lead with that instead of the camera.
  const lost = connected && !!problem && !front && !editing;
  const title = !connected
    ? "Connecting to your PC…"
    : lost
      ? "Reconnect to your PC"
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
            : saved || waiting
              ? "Next print"
              : "Scan a print";
  const heading = useRef(null);
  const discard = useRef(null);
  const [removed, setRemoved] = useState(false);
  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }, [title]);

  const check = (path, transfer) =>
    request(path, transfer, held.current.map((print) => print.id).join(","));
  function update({ waiting, saved, states = {} }) {
    setConnected(true);
    setProblem("");
    setProgress({ waiting, saved });
    setSent((list) =>
      list.some((print) => ["saved", "skipped"].includes(states[print.id]))
        ? list.filter(
            (print) => !["saved", "skipped"].includes(states[print.id]),
          )
        : list,
    );
  }
  function delivered(transfer, result) {
    setSent((list) => [
      ...list.filter((print) => print.id !== transfer),
      { id: transfer, front, back },
    ]);
    update(result);
    setId("");
    setFront(null);
    setBack(null);
    setRemoved(false);
  }
  const keeping = !!(sent.length || front);
  useEffect(() => {
    if (!keeping) return;
    const warn = (event) => {
      event.preventDefault();
      event.returnValue = true;
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [keeping]);
  const stacked = !!waiting;
  useEffect(() => {
    if (!pair || busy) return;
    let timer,
      version = 0;
    async function poll() {
      clearTimeout(timer);
      const turn = ++version;
      if (document.hidden) return;
      try {
        const result = await check(connected ? "status" : "join", id);
        if (turn !== version) return;
        // A lost reply can hide a send that reached the PC.
        if (id && result.state !== "ready") delivered(id, result);
        else update(result);
      } catch (e) {
        if (turn === version)
          setProblem(
            e instanceof TypeError || e.name === "TimeoutError"
              ? "Can’t reach your PC. The session may have ended. Check Wi-Fi, or start a new session on your PC and scan the new code."
              : e.message,
          );
      }
      if (turn === version) timer = setTimeout(poll, stacked ? 2000 : 4000);
    }
    // The camera can suspend the tab. Discard old checks and reconnect on return.
    document.addEventListener("visibilitychange", poll);
    poll();
    return () => {
      version++;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", poll);
    };
    // The ID names exactly the front and back that delivered() files away.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [connected, id, stacked, busy]);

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
          const status = await check("status", transfer);
          if (status.state !== "ready") return delivered(transfer, status);
        }
        const data = await seal(front, back, transfer);
        delivered(transfer, await request("send", transfer, data));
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
            {!!connected && !!review && !id && (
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
          {!!(problem && (lost || !connected)) && <p role="alert">{problem}</p>}
          {!!problem && !!sent.length && <Unsaved prints={sent} />}
          {!!connected &&
            (review ? (
              <>
                <fieldset disabled={busy} className="phone-previews">
                  <Preview
                    label="Front"
                    file={front}
                    paired={!!back}
                    edit={() => edit("Front")}
                  />
                  {!!back && (
                    <Preview
                      label="Back"
                      file={back}
                      paired
                      edit={() => edit("Back")}
                    />
                  )}
                </fieldset>
                <fieldset className="phone-send" disabled={busy}>
                  {!!(error || problem) && !busy && (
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
                {!!removed && !editing && (
                  <p role="status">Scan removed. Ready for another photo.</p>
                )}
                {!editing && !problem && waiting > 0 && (
                  <p role="status" className="phone-waiting">
                    <Check />
                    {waiting === 1
                      ? "1 print waiting for review on your PC"
                      : waiting + " prints waiting for review on your PC"}
                  </p>
                )}
                {!lost && (
                  <p>
                    {editing === "Back"
                      ? "Photograph any handwriting on the back. Both sides will travel together."
                      : "Place the print on a plain surface. Leave a little space around all four edges for cropping."}
                  </p>
                )}
                {!!busy && <p role="status">Checking photo…</p>}
                {!!(error || (problem && !lost)) && !busy && (
                  <p role="alert">{error || problem}</p>
                )}
                <Capture
                  quiet={lost}
                  label={editing || "Front"}
                  choose={choose}
                  busy={busy}
                  cancel={front ? () => edit("") : undefined}
                  remove={
                    editing === "Back" && back
                      ? () => {
                          setId("");
                          setBack(null);
                          edit("");
                        }
                      : undefined
                  }
                />
                {!editing && (
                  <small>
                    Only photos you send go to the paired PC. Keep this page
                    open until they are all saved there.
                  </small>
                )}
              </>
            ))}
        </>
      )}
    </main>
  );
}
createRoot(document.getElementById("root")).render(<Scanner />);
