import { useCallback, useEffect, useRef, useState } from "react";

// Adapted from Interior's MIT-licensed useAsyncAction.
export function useAsyncAction() {
  const pending = useRef(false),
    alive = useRef(true);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  const run = useCallback(async (action) => {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (e) {
      if (alive.current && e.name !== "AbortError")
        setError(e.message || "The operation could not finish. Please retry.");
    } finally {
      pending.current = false;
      if (alive.current) setBusy(false);
    }
  }, []);
  return { busy, error, setError, run };
}
