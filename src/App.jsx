import React, { useState, useEffect, useRef } from "react";
import {
  Plus,
  Smartphone,
  CalendarDays,
  FolderInput,
  Trash2,
  HardDrive,
  ArrowLeft,
  Search,
  ArrowRight,
  Layers,
  Check,
} from "lucide-react";
import { useAsyncAction } from "./useAsyncAction.js";
import { preparePrint, api, photoPath } from "./client.js";
import { Import, Export } from "./Transfer.jsx";
import { Editor } from "./Editor.jsx";
import { Picker } from "./Picker.jsx";
import { TrashDialog } from "./TrashDialog.jsx";
import { ScanSession } from "./ScanSession.jsx";
import { Timeline } from "./Timeline.jsx";
import { Backup } from "./Backup.jsx";

export function App() {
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
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, on opening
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
          {!!catalog && !session && !print && !importing && !timeline && (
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
            {!!error && (
              <p role="alert">
                {error}{" "}
                {!!(!catalog || trash) && <button onClick={load}>Retry</button>}
              </p>
            )}
            {!catalog && !!busy && !upgrading && (
              <p role="status">Opening your archive…</p>
            )}
            {!catalog && !!busy && !!upgrading && (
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
            {!!catalog && (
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
                    {!!trash && !!removed.length && (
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
                {!!catalog.recovery && !trash && (
                  <p className="trash-help" role="status">
                    Archive updated. Your previous archive file is in the data
                    folder under “{catalog.recovery}”. Once your photos look
                    right and you have a backup, you can delete it to free
                    space.
                  </p>
                )}
                {!!message && (
                  <p className="saved" role="status">
                    <Check />
                    {message}
                  </p>
                )}
                {!!trash && !!removed.length && (
                  <p className="trash-help">
                    Open a print to preview or restore it. Prints stay here
                    until you restore them or empty Trash.
                  </p>
                )}
                {!!trashAction && (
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
                    {!!trash && visible.length !== removed.length && (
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
                            src={photoPath(p, "thumb")}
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
                {!!busy && (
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
