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
import { api, openImage, preparePrint, request } from "./client.js";
import { looksPaired } from "./transfer.js";
import { layoutOf, turnUpright, warmUpright } from "./upright.js";
import { useLeaveGuard } from "./navigation.js";
import { useAsyncAction } from "./useAsyncAction.js";
import "./session.css";

function captured(bytes, type) {
  return new File([bytes], "print." + type.split("/")[1], { type });
}
function connectionName(name) {
  if (/^wi[- ]?fi( \d+)?$|^wlan\d+$|^wlp\w+/i.test(name)) return "Wi-Fi";
  if (/^ethernet( \d+)?$|^eth\d+$/i.test(name)) return "Ethernet";
  return name;
}
async function receive(owner, id) {
  const res = await request("/api/phone/receive/" + id, {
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
  const [queue, setQueue] = useState(initial.files || []);
  const [count, setCount] = useState(initial.count || 0);
  const [draft, setDraft] = useState(null);
  const [sharedDate, setSharedDate] = useState("");
  const [link, setLink] = useState(null);
  const [status, setStatus] = useState(null);
  const [paired, setPaired] = useState(() => looksPaired(queue));
  const [issue, setIssue] = useState(null);
  const [failed, setFailed] = useState(false);
  const [net, setNet] = useState(null);
  const [address, setAddress] = useState("");
  const fileInput = useRef();
  const { busy, run, error, setError } = useAsyncAction();
  const phone = mode === "phone";
  const pending = status?.pending;
  const waiting = status?.waiting || 0;
  const leaving = useRef();
  const lastTurn = useRef(null);
  const selected = net?.networks.find((n) => n.address === address);
  useEffect(() => {
    window.scrollTo(0, 0);
    if (!phone) return;
    let current = true;
    setNet(null);
    setIssue(null);
    api("phone/networks")
      .then((data) => {
        if (!current) return;
        setNet(data);
        setAddress(data.networks[0]?.address || "");
      })
      .catch((e) => {
        if (!current) return;
        setIssue(
          e.offline ? e : new Error("Could not check this computer’s network."),
        );
      });
    return () => {
      current = false;
    };
  }, [phone]);
  const reviewing = !!draft;
  useEffect(() => {
    if (!link) return;
    let timer,
      active = true;
    async function poll() {
      try {
        const s = await api("phone/state", link.owner);
        if (active) {
          setStatus(s);
          setIssue(null);
        }
      } catch (e) {
        if (active) setIssue(e);
      }
      if (active) timer = setTimeout(poll, reviewing ? 4000 : 1200);
    }
    poll();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [link, reviewing]);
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
    if (link) void warmUpright();
  }, [link]);
  // Sleep would close the receiver while someone is away scanning a stack.
  useEffect(() => {
    if (!link || !navigator.wakeLock) return;
    let lock,
      active = true;
    async function stayAwake() {
      if (document.hidden) return;
      try {
        const next = await navigator.wakeLock.request("screen");
        if (active) lock = next;
        else void next.release();
      } catch {
        /* Low battery or a browser setting can refuse this. */
      }
    }
    stayAwake();
    document.addEventListener("visibilitychange", stayAwake);
    return () => {
      active = false;
      document.removeEventListener("visibilitychange", stayAwake);
      void lock?.release();
    };
  }, [link]);
  const stacked = waiting > 0;
  useEffect(() => {
    if (!link || !stacked) return;
    const warn = (event) => {
      event.preventDefault();
      event.returnValue = true;
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [link, stacked]);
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
        let print = await preparePrint(front, name, sharedDate);
        if (phone) print = await turnUpright(print, lastTurn.current);
        setDraft({ ...print, receivedBack: back, transfer: pending });
      } catch (e) {
        setFailed(true);
        throw phone ? e : new Error(queue[0].name + " · " + e.message);
      }
    });
    // Only a new print to open should start this, not a changed date or count.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queue, pending, failed, busy, draft]);
  function advance() {
    setDraft(null);
    setFailed(false);
    setError("");
    setStatus((current) =>
      current?.paired
        ? {
            ...current,
            pending: undefined,
            waiting: Math.max(0, (current.waiting || 0) - 1),
          }
        : null,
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
  const unsaved = phone ? Math.max(waiting, draft ? 1 : 0) : queue.length;
  function finish() {
    if (unsaved) leaving.current.showModal();
    else close(count);
  }
  // Back would stop the phone or drop the stack, so it always asks first.
  useLeaveGuard(() => {
    if (!link && !unsaved) return false;
    if (!leaving.current.open) leaving.current.showModal();
    return true;
  });
  const finishDialog = (
    <dialog className="discard" ref={leaving} aria-labelledby="finish-title">
      <h2 id="finish-title">
        {unsaved
          ? "Finish with prints left to review?"
          : "Finish this phone session?"}
      </h2>
      <p>
        {!unsaved
          ? "Your phone will disconnect. Prints you saved stay in your archive."
          : (unsaved === 1 ? "1 print" : unsaved + " prints") +
            (phone ? " from your phone" : "") +
            (unsaved === 1 ? " has" : " have") +
            " not been saved. " +
            (phone
              ? "Finishing removes " +
                (unsaved === 1 ? "it" : "them") +
                " from this PC."
              : "Your source files stay on your computer.")}
        {!!unsaved &&
          !!phone &&
          " Your phone still holds " +
            (unsaved === 1 ? "it" : "them") +
            ". Keep its page open to download " +
            (unsaved === 1 ? "it" : "them") +
            " there."}
      </p>
      <div className="controls">
        <button
          className="primary"
          type="button"
          onClick={() => leaving.current.close()}
        >
          {unsaved ? "Keep reviewing" : "Keep scanning"}
        </button>
        <button type="button" onClick={() => close(count)}>
          {unsaved ? "Finish anyway" : "Finish session"}
        </button>
      </div>
    </dialog>
  );
  const pairHint = !phone && !!queue.length && paired && (
    <p className="trash-help">
      Some of these files look like two sides of one print. Here each file
      becomes its own print. To keep sides together, use Import a folder.
    </p>
  );
  if (draft)
    return (
      <>
        {finishDialog}
        <Editor
          key={draft.id}
          print={draft}
          ai={catalog.ai}
          ollama={catalog.ollama}
          close={skip}
          session={{
            count,
            remaining: queue.length,
            waiting: Math.max(0, waiting - 1),
            sharedDate,
            phone,
            finish,
            notices: (
              <>
                {!!issue && (
                  <p role="alert">
                    {issue.message}
                    {issue.status === 410 && " You can still save this print."}
                  </p>
                )}
                {pairHint}
              </>
            ),
          }}
          saved={(p, finish, carry, turns) => {
            lastTurn.current = { layout: layoutOf(draft), turns };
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
      {finishDialog}
      <div className="session-nav">
        <button className="plain" disabled={busy} onClick={finish}>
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
      {!!issue && !!phone && <p role="alert">{issue.message}</p>}
      {pairHint}
      {!!error && <p role="alert">{error}</p>}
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
            {net?.container ? (
              <p>
                The phone receiver is available in the Windows and local Node
                versions. Choose This PC to review files here.
              </p>
            ) : !net ? (
              !issue && <p role="status">Checking your connection…</p>
            ) : !selected ? (
              <p>
                Connect this computer to a private Wi-Fi or Ethernet network and
                reopen this screen. You can also choose This PC.
              </p>
            ) : (
              <>
                <p>
                  Use your home Wi‑Fi on your phone. Your PC can connect to the
                  same router by Wi‑Fi or Ethernet.
                </p>
                <div className="scan-network">
                  <strong>
                    Using{" "}
                    {selected === net.networks[0]
                      ? connectionName(selected.name)
                      : selected.name}
                  </strong>
                  {net.networks.length > 1 && (
                    <details>
                      <summary>Change network</summary>
                      <label>
                        PC connection
                        <select
                          value={address}
                          onChange={(e) => {
                            setAddress(e.target.value);
                            setError("");
                          }}
                          disabled={busy}
                        >
                          {net.networks.map((n, i) => (
                            <option key={n.address} value={n.address}>
                              {n.name} · {n.address}
                              {i === 0 ? " (Suggested)" : ""}
                            </option>
                          ))}
                        </select>
                      </label>
                    </details>
                  )}
                </div>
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
                  setIssue(null);
                }}
              >
                Restart pairing
              </button>
            ) : status?.paired ? (
              <>
                <h2>{pending ? "Opening print…" : "Phone connected"}</h2>
                <p role="status">
                  Photograph a print, tap Send to PC and carry on with the next
                  one. They line up here for you to review in order.
                </p>
                <small>
                  Keep both pages open. Without new activity the session ends at{" "}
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
              if (!files.length) return;
              setQueue(files);
              setPaired(looksPaired(files));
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
          {!!sharedDate && (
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
