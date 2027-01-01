import React, { useState, useEffect, useRef } from "react";
import { matchFaces } from "./match.js";
import { api, openImage, photoPath, request } from "./client.js";
import { scaled } from "./imaging.js";

function Portrait({ src, box }) {
  const ref = useRef();
  useEffect(() => {
    const photo = new Image();
    photo.onload = () => {
      const w = photo.naturalWidth,
        h = photo.naturalHeight;
      ref.current
        ?.getContext("2d")
        .drawImage(
          photo,
          box.x * w,
          box.y * h,
          box.width * w,
          box.height * h,
          0,
          0,
          96,
          96,
        );
    };
    photo.src = src;
    return () => {
      photo.onload = null;
    };
  }, [src, box]);
  return <canvas ref={ref} width="96" height="96" aria-hidden="true" />;
}

export function People({
  print,
  faces,
  setFaces,
  onRename,
  run,
  busy,
  editing,
}) {
  const [message, setMessage] = useState("");
  const src = photoPath(print, "thumb");
  function detect() {
    run(async () => {
      setMessage("Looking for faces…");
      try {
        const known = await api("people");
        const here = known.filter((f) => f.id === print.id);
        const path = "/models/faces.js";
        const { detectFaces } = await import(/* @vite-ignore */ path);
        const response = await request(src);
        if (!response.ok) throw new Error("Cannot open this print.");
        const bitmap = await openImage(await response.blob());
        let matches;
        try {
          matches = matchFaces(
            await detectFaces(scaled(bitmap, 1024)),
            known.filter((f) => f.id !== print.id),
          );
        } finally {
          bitmap.close();
        }
        const newFaces = matches
          .filter(
            (f) =>
              !here.some(
                (h) =>
                  Math.abs(h.box.x - f.box.x) < 0.03 &&
                  Math.abs(h.box.y - f.box.y) < 0.03,
              ),
          )
          .map((f) => ({
            box: f.box,
            descriptor: f.descriptor,
            person: "",
            hint: f.group || f.candidate,
          }));
        setFaces([...here, ...newFaces]);
        setMessage(
          newFaces.length || here.length
            ? "Save changes to keep named faces. Clear a name to remove it."
            : "No faces found in this scan. Type names in Notes and search will find them.",
        );
      } catch (e) {
        setMessage("");
        throw e;
      }
    });
  }
  return (
    <details className="people">
      <summary>People on this print</summary>
      <small>
        Face matching runs in this browser. Only named faces and their
        measurements are saved to your local archive. Suggestions need your
        review.
      </small>
      {!!print.people && !faces && <p>{print.people}</p>}
      {!faces?.length && (
        <button type="button" disabled={busy || editing} onClick={detect}>
          Find faces locally
        </button>
      )}
      <small role="status">
        {editing ? "Save the edited photo before finding faces." : message}
      </small>
      {faces?.map((face, i) => {
        const update = (person) => {
          onRename();
          setFaces(faces.map((f, j) => (i === j ? { ...f, person } : f)));
        };
        return (
          <div className="portrait" key={i}>
            <Portrait src={src} box={face.box} />
            <input
              value={face.person}
              maxLength={80}
              placeholder="Name"
              aria-label={"Name for face " + (i + 1)}
              onChange={(e) => update(e.target.value)}
            />
            {!!face.hint && !face.person && (
              <button type="button" onClick={() => update(face.hint)}>
                Use suggestion “{face.hint}”
              </button>
            )}
          </div>
        );
      })}
    </details>
  );
}
