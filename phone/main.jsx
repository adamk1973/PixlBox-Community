import React, { useEffect, useState, useRef } from "react";
import { createRoot } from "react-dom/client";
import { Camera, Check, Send, ImagePlus } from "lucide-react";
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
function Side({ label, file, select, disabled }) {
  const camera = useRef(),
    library = useRef();
  const [url, setUrl] = useState("");
  useEffect(() => {
    if (!file) {
      setUrl("");
      return;
    }
    const next = URL.createObjectURL(file);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [file]);
  function change(e) {
    const input = e.target,
      value = input.files[0];
    input.value = "";
    if (value) select(value);
  }
  return (
    <fieldset disabled={disabled} className="side">
      <legend>
        {label}
        {label === "Back" && " (optional)"}
      </legend>
      {url && <img src={url} alt={label + " preview"} />}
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
      <div className="phone-actions">
        <button
          className={file ? "" : "primary"}
          onClick={() => camera.current.click()}
        >
          <Camera />
          {file ? "Retake" : "Take photo"}
        </button>
        <button onClick={() => library.current.click()}>
          <ImagePlus />
          Choose
        </button>
      </div>
      {file && label === "Back" && (
        <button className="plain" onClick={() => select(null)}>
          Remove back
        </button>
      )}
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
  const { busy, error, setError, run } = useAsyncAction();
  useEffect(() => {
    if (!pair) return;
    let current = true,
      timer;
    async function poll() {
      try {
        const result = await request(connected ? "status" : "join", id);
        if (!current) return;
        setProblem("");
        setConnected(true);
        if (result.state === "waiting") {
          setId(result.pending || id);
          setWaiting(true);
        } else if (result.state === "saved" || result.state === "skipped") {
          setWaiting(false);
          setId("");
          if (result.state === "saved") {
            setSaved((n) => n + 1);
            setFront(null);
            setBack(null);
            setError("");
            window.scrollTo(0, 0);
          } else
            setError(
              "The PC skipped this print. Choose another photo or send it again.",
            );
        }
      } catch (e) {
        if (current)
          setProblem(
            e instanceof TypeError || e.name === "TimeoutError"
              ? "Session ended or connection lost. Check the PC and Wi-Fi before sending another print."
              : e.message,
          );
      }
      if (current) timer = setTimeout(poll, waiting ? 1200 : 4000);
    }
    poll();
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [connected, id, waiting]);
  function choose(set, file) {
    run(async () => {
      if (file) {
        if (
          !["image/png", "image/jpeg", "image/webp"].includes(file.type) ||
          file.size > 32 * 1024 * 1024
        )
          throw new Error(
            "Choose a JPEG, PNG or WebP up to 32 MiB. For HEIC, switch your camera to JPEG.",
          );
        const url = URL.createObjectURL(file);
        try {
          const photo = new Image();
          photo.src = url;
          await photo.decode();
          if (photo.naturalWidth * photo.naturalHeight > 64000000)
            throw new Error("Choose an image under 64 megapixels.");
        } finally {
          URL.revokeObjectURL(url);
        }
      }
      setId("");
      set(file);
    });
  }
  function send() {
    run(async () => {
      const transfer = id || random(12);
      setId(transfer);
      const data = await seal(front, back, transfer);
      await request("send", transfer, data);
      setWaiting(true);
      window.scrollTo(0, 0);
    });
  }
  return (
    <main className="handset">
      <div className="phone-brand">
        <img src={logo} alt="PixlBox" />
        <small>Phone scanner</small>
      </div>
      {!pair ? (
        <p>
          Start a scan session on your PC and scan its QR code with this phone.
        </p>
      ) : (
        <>
          {problem && <p role="alert">{problem}</p>}
          {!connected ? (
            <p role="status">Connecting to your PC…</p>
          ) : waiting ? (
            <section role="status">
              <h1>Check your PC</h1>
              <p>
                Review the print there and choose Save &amp; next. Keep this
                page open for your next photo.
              </p>
            </section>
          ) : (
            <>
              <h1>{saved ? "Next print" : "Scan a print"}</h1>
              {saved > 0 && (
                <p className="saved" role="status">
                  <Check />
                  {saved} saved on your PC
                </p>
              )}
              <p>
                Lay the print on a plain, contrasting surface. Leave a little
                space around all four edges so your PC can crop it.
              </p>
              <Side
                label="Front"
                file={front}
                select={(file) => choose(setFront, file)}
                disabled={busy}
              />
              {front && (
                <Side
                  label="Back"
                  file={back}
                  select={(file) => choose(setBack, file)}
                  disabled={busy}
                />
              )}
              <div className="send">
                {error && <p role="alert">{error}</p>}
                {front && (
                  <button
                    className="primary"
                    disabled={busy || !!problem}
                    onClick={send}
                  >
                    <Send />
                    {busy ? (id ? "Sending…" : "Checking…") : "Send to PC"}
                  </button>
                )}
              </div>
            </>
          )}
          <small>
            Only the photos you send go to the paired computer. Finish the
            session on your PC.
          </small>
        </>
      )}
    </main>
  );
}
createRoot(document.getElementById("root")).render(<Scanner />);
