// Opening, checking and copying a large archive can take many minutes. It runs
// in this thread while the server keeps answering. See inWorker in storage.js.
import { parentPort, workerData } from "node:worker_threads";
import { build, inspect } from "./backup-service.js";
import { imageType, namedFaces } from "./server.js";
import { clearSnapshots, connect, openStorage } from "./storage.js";

const validators = { imageType, namedFaces };
const jobs = {
  // The first read also repairs a save that was cut off, which SQLite does in
  // one step. Starting over after a kill is safe.
  open({ directory, stop }) {
    clearSnapshots(directory);
    let storage = openStorage(directory);
    const { upgrade } = storage;
    let told = 0;
    while (!storage.db) {
      if (Atomics.load(stop, 0)) return upgrade.cancel();
      if (Date.now() > told + 200) {
        told = Date.now();
        const { done, total } = upgrade;
        parentPort.postMessage({ progress: { done, total } });
      }
      storage = upgrade.step() ?? storage;
    }
    storage.db.close();
    return { recovery: storage.recovery };
  },
  inspect: ({ file }) => inspect(file, validators),
  build: (options) => build(options, validators),
  check({ file }) {
    const copy = connect(file, { readOnly: true });
    try {
      copy.prepare("SELECT id FROM prints LIMIT 1").get();
      if (copy.prepare("PRAGMA integrity_check").get().integrity_check !== "ok")
        throw new Error("The backup failed the SQLite integrity check.");
    } finally {
      copy.close();
    }
  },
};

try {
  const result = jobs[workerData.job](workerData.options);
  parentPort.postMessage({ result });
} catch ({ message, code, errcode, status }) {
  // Cloning an error would drop these fields.
  parentPort.postMessage({ error: { message, code, errcode, status } });
}
