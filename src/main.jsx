import React from "react";
import { createRoot } from "react-dom/client";
import "@fontsource-variable/dm-sans/wght.css";
import "@fontsource/dm-serif-text/latin-400.css";
// Shared styles follow these three so their overrides keep the same order.
import "./crop.css";
import "./enhance.css";
import "./trash.css";
import "./style.css";
import { App } from "./App.jsx";

createRoot(document.querySelector("#root")).render(<App />);
