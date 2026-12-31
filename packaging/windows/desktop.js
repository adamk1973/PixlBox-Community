import { archive } from "./server.js";
import { join } from "node:path";

const server = archive({
  directory: join(process.env.LOCALAPPDATA, "PixlBox Community", "Data"),
  key: process.env.PIXLBOX_OPENAI_API_KEY,
  model: process.env.PIXLBOX_OLLAMA_MODEL,
});
server.listen(4378, "127.0.0.1", () => console.log("ready"));
process.stdin.on("end", () => server.close());
process.stdin.resume();
