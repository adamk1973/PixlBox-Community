import React, { useRef } from "react";
import { FolderInput, ImagePlus, Plus, Smartphone, X } from "lucide-react";
import { Picker } from "./Picker.jsx";

// One Add button for every way in. A native dialog keeps the choices readable
// on a phone and gives Escape and focus return for free.
export function AddPrints({ disabled, choose, scan, importFolder }) {
  const dialog = useRef(null);
  const pick = (action) => (value) => {
    dialog.current.close();
    action(value);
  };
  return (
    <>
      <button
        type="button"
        className="primary"
        disabled={disabled}
        aria-haspopup="dialog"
        onClick={() => dialog.current.showModal()}
      >
        <Plus /> Add prints
      </button>
      <dialog ref={dialog} className="add-dialog" aria-labelledby="add-title">
        <div className="pc-heading">
          <h2 id="add-title">Add prints</h2>
          <button
            type="button"
            aria-label="Close add prints"
            onClick={() => dialog.current.close()}
          >
            <X />
          </button>
        </div>
        <div className="add-choices">
          <button
            type="button"
            aria-describedby="add-scan"
            onClick={() => pick(scan)()}
          >
            <Smartphone />
            <strong>Scan with phone</strong>
          </button>
          <small id="add-scan">
            Shows a QR code. Photograph a stack and review it here.
          </small>
          <Picker multiple describedBy="add-files" onFiles={pick(choose)}>
            <ImagePlus />
            <strong>Choose photos</strong>
          </Picker>
          <small id="add-files">
            Pick photos or scans on this computer and review each one.
          </small>
          <button
            type="button"
            aria-describedby="add-folder"
            onClick={() => pick(importFolder)()}
          >
            <FolderInput />
            <strong>Import a folder</strong>
          </button>
          <small id="add-folder">
            Bring in many scans at once and pair fronts with backs.
          </small>
        </div>
      </dialog>
    </>
  );
}
