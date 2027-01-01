import React from "react";

const source = "https://github.com/adamk1973/PixlBox-Community";
const Away = ({ href, children }) => (
  <a href={href} target="_blank" rel="noopener noreferrer">
    {children}
  </a>
);

// Plain links only. The app never checks for updates or contacts these sites.
export function Footer({ version }) {
  return (
    <footer className="wrap about">
      {!!version && (
        <span>
          PixlBox Community {version} ·{" "}
          <Away href={source + "/releases"}>Releases</Away>
        </span>
      )}
      <Away href={source}>Free and open source</Away>
      <Away href="https://pixlbox.app">Prefer hosted? PixlBox Cloud</Away>
    </footer>
  );
}
