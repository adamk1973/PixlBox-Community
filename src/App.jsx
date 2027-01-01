import React, {
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useState,
} from "react";
import { HardDrive, Trash2 } from "lucide-react";
import { useAsyncAction } from "./useAsyncAction.js";
import { preparePrint, api, request } from "./client.js";
import { close, open, replace, useRoute } from "./navigation.js";
import { findPrints } from "./search.js";
import { buildTimeline } from "./timeline.js";
import { Archive } from "./Archive.jsx";
import { Backup } from "./Backup.jsx";
import { Editor } from "./Editor.jsx";
import { Footer } from "./Footer.jsx";
import { Import } from "./Transfer.jsx";
import { ScanSession } from "./ScanSession.jsx";
import { Timeline } from "./Timeline.jsx";
import { Trash } from "./Trash.jsx";

const everything = { query: "", filter: "all", sort: "recent" };
const titles = {
  archive: "Print archive",
  timeline: "Family timeline",
  trash: "Trash",
  import: "Import prints",
  add: "Add a print",
  scan: "Scan a batch",
  print: "Print details",
};

export function App() {
  const route = useRoute();
  const [session, setSession] = useState(null);
  const [draft, setDraft] = useState(null);
  const [timeline, setTimeline] = useState({});
  const [search, setSearch] = useState(everything);
  const [last, setLast] = useState("");
  const [turned, setTurned] = useState("");
  const [catalog, setCatalog] = useState(null);
  const [message, setMessage] = useState("");
  const { busy, error, run } = useAsyncAction();
  const [upgrading, setUpgrading] = useState(null);

  // A reload drops drafts and sessions. Their place in the history stays.
  const lost =
    (route.view === "add" && !draft) || (route.view === "scan" && !session);
  const view = lost ? "archive" : route.view;
  const active = useMemo(
    () => catalog?.prints.filter((p) => !p.removed) || [],
    [catalog],
  );
  const removed = useMemo(
    () => catalog?.prints.filter((p) => p.removed) || [],
    [catalog],
  );
  // Keep typing ahead of a large grid.
  const settled = useDeferredValue(search);
  const visible = useMemo(() => findPrints(active, settled), [active, settled]);
  const print = view === "print" && active.find((p) => p.id === route.id);

  const load = useCallback(
    () =>
      run(async () => {
        for (;;) {
          try {
            setCatalog(await api("prints"));
            return;
          } catch (e) {
            // Archives from earlier versions are copied once into a faster file.
            if (!e.upgrading) throw e;
            setUpgrading(e.upgrading);
            await new Promise((resolve) => setTimeout(resolve, 1000));
          }
        }
      }),
    [run],
  );
  useEffect(() => {
    load();
  }, [load]);
  useEffect(() => {
    if (lost) replace("archive");
  }, [lost]);
  useEffect(() => {
    // Also after a reload or an opened address, so the list can return to it.
    if (view === "print") setLast(route.id);
  }, [view, route.id]);
  useEffect(() => {
    if (view !== "add") setDraft(null);
    if (view !== "scan") setSession(null);
    // Trash can change in another tab. Review it as it is now.
    if (view === "trash") load();
  }, [view, load]);
  const name = print ? print.title : titles[view];
  useEffect(() => {
    document.title = name + " · PixlBox Community";
  }, [name]);

  const clearFilters = () => setSearch(({ sort }) => ({ ...everything, sort }));
  const merge = useCallback(
    (changed) =>
      setCatalog((c) => {
        const byId = new Map(changed.map((p) => [p.id, p]));
        return { ...c, prints: c.prints.map((p) => byId.get(p.id) || p) };
      }),
    [],
  );
  function record(p) {
    setCatalog((c) => ({ ...c, prints: [p, ...c.prints] }));
  }
  function go(next) {
    setMessage("");
    setLast("");
    open(next);
  }
  function start(mode, { count = 0, files = [], navigate = open } = {}) {
    clearFilters();
    setMessage("");
    setLast("");
    setSession({ mode, count, files });
    navigate("scan");
  }
  function add(getFile, title, date) {
    run(async () => {
      const prepared = await preparePrint(await getFile(), title, date);
      setMessage("");
      setDraft(prepared);
      open("add");
    });
  }
  function choose(files) {
    if (files.length > 1) start("files", { files });
    else add(() => files[0]);
  }
  const openPrint = useCallback((p) => {
    setMessage("");
    setTurned("");
    open("print", { id: p.id });
  }, []);

  // Next and Previous follow the list the print was opened from.
  const order = useMemo(() => {
    if (!print) return [];
    if (route.from !== "timeline") return visible;
    const { groups } = buildTimeline(active, timeline);
    return [...groups.values()].flat().map((entry) => entry.print);
  }, [print, route.from, visible, active, timeline]);
  const position = print ? order.indexOf(print) : -1;
  const pager = position >= 0 &&
    order.length > 1 && {
      position: position + 1,
      total: order.length,
      previous: order[position - 1],
      next: order[position + 1],
      turned,
      turn(direction, id) {
        setTurned(direction);
        // One entry for the whole run, so Back returns to the list.
        replace("print", { id, from: route.from });
      },
    };
  const leavePrint = () => close(route.from || "archive");

  const home = view === "archive" || view === "trash";
  return (
    <>
      <header>
        <div className="wrap bar">
          <img src="/pixlbox-wordmark.webp" alt="PixlBox" />
          <span>Community</span>
          <small>
            <HardDrive /> Local archive
          </small>
          {!!catalog && !!home && (
            <div className="bar-tools">
              {view === "archive" && (
                <button
                  type="button"
                  className="plain"
                  disabled={busy}
                  onClick={() => go("trash")}
                >
                  <Trash2 /> <b>Trash</b> ({removed.length})
                </button>
              )}
              <Backup disabled={busy} />
            </div>
          )}
        </div>
      </header>
      <main className="wrap">
        {view === "import" ? (
          <Import
            startBatch={() => start("files", { navigate: replace })}
            imported={load}
            close={() => close()}
          />
        ) : !catalog ? (
          <Opening
            busy={busy}
            error={error}
            upgrading={upgrading}
            retry={load}
          />
        ) : view === "scan" ? (
          <ScanSession
            initial={session}
            Editor={Editor}
            catalog={catalog}
            saved={record}
            close={(count) => {
              setMessage(count ? count + " saved locally." : "");
              close();
            }}
          />
        ) : view === "add" || print ? (
          <Editor
            key={draft && view === "add" ? draft.id : print.id}
            print={view === "add" ? draft : print}
            pager={view === "print" && pager}
            parent={view === "print" && route.from ? "Timeline" : "Archive"}
            editCopy={(copy) => {
              setDraft(copy);
              replace("add");
            }}
            ai={catalog.ai}
            ollama={catalog.ollama}
            close={view === "add" ? () => close() : leavePrint}
            moved={async (p) => {
              // Land beside the gap the print leaves behind.
              setLast((pager.next || pager.previous)?.id || "");
              await leavePrint();
              merge([p]);
              setMessage("Moved to Trash.");
            }}
            saved={async (p, next) => {
              if (view === "print") {
                await leavePrint();
                merge([p]);
              } else {
                record(p);
                clearFilters();
                setLast("");
                if (next)
                  return start("files", { count: 1, navigate: replace });
                await close();
              }
              setMessage("Saved “" + p.title + "” locally.");
            }}
          />
        ) : view === "print" ? (
          <section className="missing">
            <h1>This print isn’t in your archive</h1>
            <p>
              {removed.some((p) => p.id === route.id)
                ? "It is in Trash. Open Trash to see or restore it."
                : "It may have been deleted, or this link is from another archive."}
            </p>
            <div className="controls">
              <button type="button" className="primary" onClick={() => close()}>
                Go to your archive
              </button>
            </div>
          </section>
        ) : view === "timeline" ? (
          <Timeline
            prints={active}
            filters={timeline}
            onChange={setTimeline}
            message={message}
            last={last}
            open={(p) => {
              setMessage("");
              setTurned("");
              open("print", { id: p.id, from: "timeline" });
            }}
            close={() => close()}
          />
        ) : view === "trash" ? (
          <Trash
            removed={removed}
            busy={busy}
            error={error}
            message={message}
            setMessage={setMessage}
            reload={load}
            merge={merge}
            emptied={() =>
              setCatalog((c) => ({
                ...c,
                prints: c.prints.filter((p) => !p.removed),
              }))
            }
            close={() => {
              setMessage("");
              close();
            }}
          />
        ) : (
          <Archive
            catalog={catalog}
            active={active}
            visible={visible}
            search={search}
            setSearch={setSearch}
            clearFilters={clearFilters}
            busy={busy}
            error={error}
            message={message}
            setMessage={setMessage}
            last={last}
            openPrint={openPrint}
            openTimeline={() => {
              setTimeline({});
              go("timeline");
            }}
            openImport={() => {
              clearFilters();
              go("import");
            }}
            scan={() => start("phone")}
            choose={choose}
            sample={() =>
              add(
                async () =>
                  new File(
                    [await (await request("/place.jpg")).blob()],
                    "place.jpg",
                    { type: "image/jpeg" },
                  ),
                "Mount Sneffels, Colorado",
                "October 1940",
              )
            }
            merge={merge}
          />
        )}
      </main>
      {!!catalog && !!(home || view === "timeline") && (
        <Footer version={catalog.app?.version} />
      )}
    </>
  );
}

function Opening({ busy, error, upgrading, retry }) {
  if (error)
    return (
      <p role="alert">
        {error} <button onClick={retry}>Retry</button>
      </p>
    );
  if (!busy) return null;
  if (!upgrading?.total)
    return (
      <p role="status">
        Opening your archive…
        {!!upgrading &&
          " After an unexpected stop, a large archive can take several minutes. Leave this computer on."}
      </p>
    );
  return (
    <section className="upgrading">
      <h1>Updating your archive</h1>
      <p>
        This happens once and makes large archives open quickly. Your current
        archive file is kept as a separate copy.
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
  );
}
