import { useEffect, useLayoutEffect, useRef, useState } from "react";

// Every view is a history entry, so Back, Forward and reload work. Prints, the
// timeline, Trash and the import page can be reopened from their address. An
// unsaved draft ("add") and a scan session ("scan") only hold a place in the
// history. They live in memory and go back to the archive after a reload.
const views = ["timeline", "trash", "import", "add", "scan"];

export function parseRoute(hash) {
  const [view, id = ""] = hash.replace(/^#\/?/, "").split("/");
  if (view === "print" && /^[0-9a-f-]{36}$/.test(id)) return { view, id };
  return { view: views.includes(view) ? view : "archive", id: "" };
}
export const routeHash = (view, id) =>
  "#/" + (view === "archive" ? "" : view + (id ? "/" + id : ""));

const listeners = new Set();
const guards = new Set();
// Each entry stores its position, so a Back press can be undone exactly, and
// the address before it, so closing a view can step back instead of forward.
let current = { view: "archive", id: "", index: 0, previous: null, from: "" };
let allowed = false;
let arrival = null;

function show(next) {
  current = next;
  for (const listener of listeners) listener(current);
}
const entry = ({ index, previous, from }) => ({ index, previous, from });

function arrived(event) {
  const saved = event.state;
  const index = saved?.index ?? current.index + 1;
  const next = {
    ...parseRoute(location.hash),
    index,
    previous: saved ? saved.previous : routeHash(current.view, current.id),
    from: saved?.from || "",
  };
  // An address typed by hand arrives without a position.
  if (!saved) history.replaceState(entry(next), "");
  const steps = index - current.index;
  // This is our own undo of a guarded step.
  if (!steps) return;
  if (!allowed) {
    const proceed = () => {
      allowed = true;
      history.go(steps);
    };
    if ([...guards].some((guard) => guard(proceed))) {
      history.go(-steps);
      return;
    }
  }
  allowed = false;
  show(next);
  arrival?.();
  arrival = null;
}

if (typeof window !== "undefined") {
  const saved = history.state;
  current = {
    ...parseRoute(location.hash),
    index: saved?.index || 0,
    previous: saved?.previous ?? null,
    from: saved?.from || "",
  };
  history.replaceState(entry(current), "");
  // The views put focus and scroll back on the print that was open.
  history.scrollRestoration = "manual";
  window.addEventListener("popstate", arrived);
}

export function open(view, { id = "", from = "" } = {}) {
  const next = {
    view,
    id,
    from,
    index: current.index + 1,
    previous: routeHash(current.view, current.id),
  };
  history.pushState(entry(next), "", routeHash(view, id));
  show(next);
}
export function replace(view, { id = "", from = "" } = {}) {
  const next = { ...current, view, id, from };
  history.replaceState(entry(next), "", routeHash(view, id));
  show(next);
}
// Return to a parent view. Resolves once it is on screen.
export function close(parent = "archive") {
  if (current.previous !== routeHash(parent)) {
    replace(parent);
    return Promise.resolve();
  }
  allowed = true;
  return new Promise((resolve) => {
    arrival = resolve;
    history.back();
  });
}

export function useRoute() {
  const [route, setRoute] = useState(current);
  useEffect(() => {
    listeners.add(setRoute);
    setRoute(current);
    return () => listeners.delete(setRoute);
  }, []);
  return route;
}

// The guard runs when Back, Forward or an edited address would leave the view.
// Returning true keeps the view open. Call proceed() to go ahead later.
export function useLeaveGuard(guard) {
  const latest = useRef(guard);
  useLayoutEffect(() => {
    latest.current = guard;
  });
  useLayoutEffect(() => {
    const ask = (proceed) => !!latest.current?.(proceed);
    guards.add(ask);
    return () => guards.delete(ask);
  }, []);
}
