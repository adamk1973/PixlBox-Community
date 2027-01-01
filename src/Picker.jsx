import React, { useRef } from "react";

export function Picker({ children, onFile, primary = false, disabled }) {
  const input = useRef();
  return (
    <>
      <input
        ref={input}
        type="file"
        hidden
        accept="image/jpeg,image/png,image/webp"
        onChange={(e) => {
          const file = e.target.files[0];
          e.target.value = "";
          if (file) onFile(file);
        }}
      />
      <button
        type="button"
        className={primary ? "primary" : ""}
        disabled={disabled}
        onClick={() => input.current.click()}
      >
        {children}
      </button>
    </>
  );
}
