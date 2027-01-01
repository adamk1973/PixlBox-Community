import { createHash, timingSafeEqual } from "node:crypto";

const sha = (text, as) => createHash("sha256").update(text).digest(as);
const style =
  "body{font:18px/1.5 system-ui,sans-serif;max-width:34em;margin:15vh auto;padding:0 1.5em;color:#2b2140;background:#faf8fc}h1{font-size:1.5em}";
const policy = `default-src 'none'; style-src 'sha256-${sha(style, "base64")}'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'`;

// A fixed page without scripts or archive data. Pass plain text only.
export function notice(res, status, title, text) {
  res.writeHead(status, {
    "Content-Type": "text/html; charset=utf-8",
    "Content-Security-Policy": policy,
    "Referrer-Policy": "no-referrer",
  });
  res.end(
    `<!doctype html><html lang="en"><meta name="viewport" content="width=device-width"><title>PixlBox</title><style>${style}</style><h1>${title}</h1><p>${text}</p></html>`,
  );
}

// Every account and program on a PC shares its loopback address. With a key,
// only a browser opened through the private link can reach the archive.
export function accessLock(access) {
  if (access && !/^[\w-]{32,200}$/.test(access))
    throw Object.assign(
      new Error(
        "The PixlBox access key needs 32 to 200 letters, digits, - or _.",
      ),
      { status: 400 },
    );
  const expected = access && sha(access);
  const valid = (text) => timingSafeEqual(sha(text), expected);
  // Answers the request and returns true unless it may continue.
  return ({ req, res, path, json }) => {
    if (!access) return false;
    // Browsers send 127.0.0.1 cookies to every port, so name the port.
    const name =
      "pixlbox-" + (req.headers.host.split(":")[1] || "80") + "-access";
    if (path === "/open" && req.method === "GET") {
      const key = new URLSearchParams(req.url.split("?")[1]).get("key");
      if (key && valid(key)) {
        res.writeHead(303, {
          Location: "/",
          "Referrer-Policy": "no-referrer",
          "Set-Cookie": `${name}=${access}; HttpOnly; SameSite=Strict; Path=/`,
        });
        res.end();
        return true;
      }
    } else if (
      // Another local site can add a cookie with the same name. Try them all.
      req.headers.cookie
        ?.split(/; */)
        .some(
          (pair) =>
            pair.startsWith(name + "=") && valid(pair.slice(name.length + 1)),
        )
    )
      return false;
    if (req.method === "GET" && !path.startsWith("/api/"))
      notice(
        res,
        401,
        "Open PixlBox again",
        "On Windows, use the PixlBox tray icon or Start menu. With Node or Docker, add /open?key= and your PIXLBOX_ACCESS value to this address. This keeps your archive private from other people and programs on this computer.",
      );
    else
      json(
        { error: "This page is locked. Open PixlBox again, then retry." },
        401,
      );
    return true;
  };
}
