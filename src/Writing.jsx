import React, { useState } from "react";
import { api, openImage } from "./client.js";
import { scaled, toJpeg } from "./imaging.js";

// Reads handwriting on the back. Nothing is sent before a click, and the
// result stays a suggestion until it is added to the notes.
export function Writing({
  ai,
  ollama,
  openBack,
  suggestion,
  setSuggestion,
  append,
  run,
  busy,
}) {
  const [reading, setReading] = useState("");
  function read(provider) {
    setReading(provider);
    setSuggestion("");
    run(async () => {
      try {
        const bitmap = await openImage(await openBack());
        try {
          const result = await api(
            provider,
            await toJpeg(scaled(bitmap, 1200), 0.85),
          );
          setSuggestion(result.text);
        } finally {
          bitmap.close();
        }
      } finally {
        setReading("");
      }
    });
  }
  const label = (provider, text) =>
    busy && reading === provider ? "Reading…" : text;
  return (
    <section className="ai">
      {!!ollama && (
        <>
          <p>Read a preview of the back using your Ollama model ({ollama}).</p>
          <button type="button" onClick={() => read("ollama")}>
            {label("ollama", "Read with Ollama")}
          </button>
        </>
      )}
      {!!ai && (
        <>
          <p>
            Transcription sends a preview of the back to OpenAI using your key.
            API charges may apply.
          </p>
          <button type="button" onClick={() => read("transcribe")}>
            {label("transcribe", "Send preview to OpenAI")}
          </button>
        </>
      )}
      {!!suggestion && (
        <>
          <p className="suggestion">{suggestion}</p>
          <button
            type="button"
            onClick={() => {
              append(suggestion);
              setSuggestion("");
            }}
          >
            Append to notes
          </button>
        </>
      )}
    </section>
  );
}
