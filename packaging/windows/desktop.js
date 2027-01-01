import { start } from "./server.js";

const { env } = process;
// The launcher reads the first line, either "ready" or what went wrong.
const server = start(
  {
    port: Number(env.PIXLBOX_DESKTOP_PORT),
    directory: env.PIXLBOX_DESKTOP_DATA,
    key: env.PIXLBOX_OPENAI_API_KEY,
    model: env.PIXLBOX_OLLAMA_MODEL,
    // An invalid key stops the start, so this app never runs unlocked.
    access: env.PIXLBOX_DESKTOP_ACCESS || "missing",
  },
  () => console.log("ready"),
  process.stdout,
);
process.stdin.on("end", () => {
  server?.close();
  // Let a save finish, then stop waiting for open browser connections.
  setTimeout(() => server?.closeAllConnections(), 3000).unref();
});
process.stdin.resume();
