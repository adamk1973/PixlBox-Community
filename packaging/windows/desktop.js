import { archive } from "./server.js";

const server = archive({
  directory: process.env.PIXLBOX_DESKTOP_DATA,
  key: process.env.PIXLBOX_OPENAI_API_KEY,
  model: process.env.PIXLBOX_OLLAMA_MODEL,
});
server.listen(Number(process.env.PIXLBOX_DESKTOP_PORT), "127.0.0.1", () => console.log("ready"));
process.stdin.on("end", () => server.close());
process.stdin.resume();
