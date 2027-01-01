import React, { useRef } from "react";

export function Picker({
  children,
  onFiles,
  multiple = false,
  primary = false,
  disabled,
  describedBy,
}) {
  const input = useRef();
  return (
    <>
      <input
        ref={input}
        type="file"
        hidden
        multiple={multiple}
        accept="image/jpeg,image/png,image/webp"
        onChange={(e) => {
          const files = Array.from(e.target.files);
          e.target.value = "";
          if (files.length) onFiles(files);
        }}
      />
      <button
        type="button"
        className={primary ? "primary" : ""}
        disabled={disabled}
        aria-describedby={describedBy}
        onClick={() => input.current.click()}
      >
        {children}
      </button>
    </>
  );
}
