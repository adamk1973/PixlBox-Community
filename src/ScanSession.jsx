import React, { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  Camera,
  Files,
  Check,
  Smartphone,
  Monitor,
} from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { api, openImage, preparePrint } from "./client.js";
import { useAsyncAction } from "./useAsyncAction.js";
import "./session.css";

function captured(bytes, type) {
  return new File([bytes], "print." + type.split("/")[1], { type });
}
async function receive(owner, id) {
  const res = await fetch("/api/phone/receive/" + id, {
    method: "POST",
    headers: { "X-PixlBox": "1" },
    body: owner,
  });
  if (!res.ok)
    throw new Error(
      "Could not receive that print. Check the connection and retry.",
    );
  const bytes = await res.arrayBuffer();
  const cut = 4 + new DataView(bytes).getUint32(0);
  const front = captured(bytes.slice(4, cut), res.headers.get("x-front-type"));
  const back =
    cut < bytes.byteLength
      ? captured(bytes.slice(cut), res.headers.get("x-back-type"))
      : null;
  if (back) (await openImage(back)).close();
  return { front, back };
}
export function ScanSession({ initial, close, saved, Editor, catalog }) {
  const [mode, setMode] = useState(initial.mode);
  const [queue, setQueue] = useState([]);
  const [count, setCount] = useState(initial.count || 0);
  const [draft, setDraft] = useState(null);
  const [sharedDate, setSharedDate] = useState("");
  const [link, setLink] = useState(null);
  const [status, setStatus] = useState(null);
  const [issue, setIssue] = useState("");
  const [failed, setFailed] = useState(false);
  const [net, setNet] = useState(null);
  const [address, setAddress] = useState("");
  const fileInput = useRef();
  const { busy, run, error, setError } = useAsyncAction();
  const phone = mode === "phone";
  const pending = status?.pending;
  useEffect(() => {
    window.scrollTo(0, 0);
    api("phone/networks")
      .then((data) => {
        setNet(data);
        setAddress(data.networks[0]?.address || "");
      })
      .catch(() => setIssue("Could not check this computer’s network."));
  }, []);
  useEffect(() => {
    if (!link) return;
    let timer,
      active = true;
    async function poll() {
      try {
        const s = await api("phone/state", link.owner);
        if (active) {
          setStatus(s);
          setIssue("");
        }
      } catch (e) {
        if (active) setIssue(e.message);
      }
      if (active) timer = setTimeout(poll, draft ? 12000 : 1200);
    }
    poll();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [link, !!draft]);
  useEffect(() => {
    if (!link) return;
    const stop = () => {
      void fetch("/api/phone/stop", {
        method: "POST",
        headers: { "X-PixlBox": "1" },
        body: link.owner,
        keepalive: true,
      }).catch(() => {});
    };
    window.addEventListener("pagehide", stop);
    return () => {
      window.removeEventListener("pagehide", stop);
      stop();
    };
  }, [link]);
  useEffect(() => {
    if (draft || failed || busy || (!pending && !queue.length)) return;
    run(async () => {
      try {
        const { front, back } = phone
          ? await receive(link.owner, pending)
          : { front: queue[0] };
        const name = phone
          ? "Print " + (count + 1) + " · " + new Date().toLocaleDateString()
          : undefined;
        const print = await preparePrint(front, name, sharedDate);
        setDraft({ ...print, receivedBack: back, transfer: pending });
      } catch (e) {
        setFailed(true);
        throw e;
      }
    });
  }, [queue, pending, failed, busy, draft]);
  function advance() {
    setDraft(null);
    setFailed(false);
    setError("");
    setStatus((current) =>
      current?.paired ? { ...current, pending: undefined } : null,
    );
    if (!phone) setQueue((list) => list.slice(1));
    window.scrollTo(0, 0);
  }
  async function skip() {
    // Bind removal to the transfer in review, even if a later poll arrives.
    const transfer = draft?.transfer || pending;
    if (phone && transfer) {
      try {
        await api("phone/skip/" + transfer, link.owner);
      } catch (e) {
        // A lost reply may mean the receiver already released this exact scan.
        // Never advance past an unconfirmed failure or discard another print.
        if (e.status !== 410) {
          const state = await api("phone/state", link.owner);
          if (state.pending === transfer)
            throw new Error(
              "Could not remove the scan. Your draft is still here. Try again.",
            );
        }
      }
    }
    advance();
  }
  if (draft)
    return (
      <>
        {issue && <p role="alert">{issue} You can still save this print.</p>}
        <Editor
          key={draft.id}
          print={draft}
          ai={catalog.ai}
          ollama={catalog.ollama}
          close={skip}
          session={{ count, remaining: queue.length, sharedDate, phone }}
          saved={(p, finish, carry) => {
            saved(p);
            setCount((n) => n + 1);
            setSharedDate(carry ? p.taken : "");
            if (finish) close(count + 1);
            else advance();
          }}
        />
      </>
    );
  return (
    <section className="scan-room">
      <div className="session-nav">
        <button className="plain" disabled={busy} onClick={() => close(count)}>
          <ArrowLeft />
          {count || link ? "Finish session" : "Archive"}
        </button>
        {count > 0 && (
          <span role="status" className="count-saved">
            <Check />
            {count} saved locally
          </span>
        )}
      </div>
      <h1>Scan a batch</h1>
      {!link && !queue.length && (
        <div className="scan-modes" role="group" aria-label="Photo source">
          <button
            aria-pressed={phone}
            onClick={() => {
              setMode("phone");
              setError("");
            }}
            disabled={busy}
          >
            <Smartphone />
            Phone
          </button>
          <button
            aria-pressed={!phone}
            onClick={() => {
              setMode("files");
              setError("");
            }}
            disabled={busy}
          >
            <Monitor />
            This PC
          </button>
        </div>
      )}
      {issue && phone && <p role="alert">{issue}</p>}
      {error && <p role="alert">{error}</p>}
      {failed ? (
        <div className="controls">
          <button disabled={busy} onClick={() => setFailed(false)}>
            Retry
          </button>
          <button disabled={busy} onClick={() => run(skip)}>
            Skip print
          </button>
        </div>
      ) : phone ? (
        !link ? (
          <div className="scan-instructions">
            <h2>Send photos from your phone</h2>
            <p>
              Connect both devices to the same trusted home network. Start
              pairing, then scan the code with your phone’s camera. No app or
              account needed.
            </p>
            {net?.container ? (
              <p>
                The phone receiver is available in the Windows and local Node
                versions. Choose This PC to review files here.
              </p>
            ) : !net ? (
              <p role="status">Checking available networks…</p>
            ) : !address ? (
              <p>
                Connect this computer to a private Wi-Fi or Ethernet network and
                reopen this screen. You can also choose This PC.
              </p>
            ) : (
              <>
                <label>
                  Home network
                  <select
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    disabled={busy}
                  >
                    {net.networks.map((n) => (
                      <option key={n.address} value={n.address}>
                        {n.name} · {n.address}
                      </option>
                    ))}
                  </select>
                </label>
                <button
                  className="primary"
                  disabled={busy}
                  onClick={() =>
                    run(async () => setLink(await api("phone/start", address)))
                  }
                >
                  <Camera />
                  {busy ? "Starting…" : "Show QR code"}
                </button>
                <small>
                  Opens a temporary receiver for one phone. Photos are encrypted
                  in transit, but the scanner page loads over local HTTP. Use
                  only trusted private Wi-Fi.
                </small>
              </>
            )}
          </div>
        ) : (
          <div className="scan-instructions">
            {issue ? (
              <button
                onClick={() => {
                  setLink(null);
                  setStatus(null);
                  setIssue("");
                }}
              >
                Restart pairing
              </button>
            ) : status?.paired ? (
              <>
                <h2>{pending ? "Opening print…" : "Phone connected"}</h2>
                <p role="status">
                  Photograph the front and optionally the back. Tap Send to PC
                  on your phone, then review each print here.
                </p>
                <small>
                  Keep both pages open. The session ends at{" "}
                  {new Date(status.expires).toLocaleTimeString([], {
                    hour: "numeric",
                    minute: "2-digit",
                  })}{" "}
                  or when you choose Finish session.
                </small>
              </>
            ) : (
              <>
                <h2>Scan with your phone’s camera</h2>
                <QRCodeSVG
                  className="pair-code"
                  value={link.url}
                  size={264}
                  marginSize={4}
                  level="M"
                  title="Private phone pairing code"
                />
                <p>
                  Open the camera link on your phone. This code expires in ten
                  minutes. Keep it private.
                </p>
                <small>
                  If it won’t connect, check that both devices use the same
                  private network and that your PC allows private connections.
                  You can use This PC instead.
                </small>
              </>
            )}
          </div>
        )
      ) : (
        <div className="scan-instructions">
          <h2>
            {busy
              ? "Opening print…"
              : count
                ? "Ready for the next print"
                : "Work through a stack"}
          </h2>
          <p>
            Choose one or more front images. Add each back as you go. Save &amp;
            next opens the next front for review.
          </p>
          <input
            ref={fileInput}
            type="file"
            multiple
            hidden
            accept="image/jpeg,image/png,image/webp"
            onChange={(e) => {
              const files = Array.from(e.target.files);
              e.target.value = "";
              if (files.length) setQueue(files);
            }}
          />
          <button
            disabled={busy}
            className="primary"
            onClick={() => fileInput.current.click()}
          >
            <Files />
            Choose front photos
          </button>
          {sharedDate && (
            <small>
              Next print will start with “{sharedDate}”. You can edit it before
              saving.
            </small>
          )}
        </div>
      )}
    </section>
  );
}
