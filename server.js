const http = require("http");
const fs = require("fs");
const path = require("path");

const LABEL = "exotic-eats-dumas";
const PORT = process.env.PORT || 8080;
const PUBLIC = path.join(__dirname, "public");
const OWNER_EMAIL = "exotic_eats111@gmail.com";

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".svg": "image/svg+xml",
  ".xml": "application/xml; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".ico": "image/x-icon",
  ".webp": "image/webp",
};

const PAGES = {
  "/": "index.html",
  "/services": "services.html",
  "/catering": "catering.html",
  "/private-dining": "private-dining.html",
  "/contact": "contact.html",
  "/privacy": "privacy.html",
  "/thanks": "thanks.html",
  "/404": "404.html",
};

function esc(s) {
  return String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on("data", (c) => {
      size += c.length;
      if (size > 65536) {
        reject(new Error("body too large"));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

async function relayToOwner(f) {
  const apiKey = process.env.BREVO_API_KEY;
  if (!apiKey) throw new Error("no relay key");
  const purpose = (f.purpose || "Question").trim() || "Question";
  const pl = purpose.toLowerCase();
  let subjectBase;
  if (pl === "catering request") {
    subjectBase = "Catering request — Exotic Eats";
  } else if (pl === "private dining request") {
    subjectBase = "Private dining request — Exotic Eats";
  } else if (pl === "table request") {
    subjectBase = "Reservation request — Exotic Eats";
  } else {
    subjectBase = purpose + " — Exotic Eats website";
  }
  const lines = [
    "Name: " + f.name,
    "Email: " + f.email,
    f.phone ? "Phone: " + f.phone : null,
    f.date ? "Requested date: " + f.date : null,
    f.time ? "Requested time: " + f.time : null,
    f.party ? "Party size: " + f.party : null,
    f.message ? "Message: " + f.message : null,
    "Sent: " + new Date().toISOString(),
  ].filter(Boolean);
  const text = lines.join("\n");
  const res = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: {
      "api-key": apiKey,
      "content-type": "application/json",
      accept: "application/json",
    },
    body: JSON.stringify({
      sender: { name: "Exotic Eats site form", email: "jarvis+websites@onsmalltalk.com" },
      replyTo: { name: f.name, email: f.email },
      to: [{ name: "Exotic Eats", email: OWNER_EMAIL }],
      subject: subjectBase,
      textContent: text,
      htmlContent: "<p>" + lines.map(esc).join("<br>") + "</p>",
    }),
  });
  if (!(res.status === 200 || res.status === 201 || res.status === 202)) {
    const body = await res.text().catch(() => "");
    console.log("MAILERR " + res.status + " " + body.slice(0, 200));
    throw new Error("relay status " + res.status);
  }
}

const server = http.createServer(async (req, res) => {
  res.setHeader("x-robots-tag", "noindex, nofollow");
  const rawUrl = req.url || "/";
  const qIndex = rawUrl.indexOf("?");
  const query = qIndex >= 0 ? rawUrl.slice(qIndex + 1) : "";
  const qs = new URLSearchParams(query);
  let p;
  try {
    p = decodeURIComponent(qIndex >= 0 ? rawUrl.slice(0, qIndex) : rawUrl);
  } catch (e) {
    p = "/";
  }

  if (req.method === "GET" || req.method === "HEAD") {
    if ([...qs.keys()].some((k) => k.startsWith("utm_"))) {
      console.log(
        "CLICK " + LABEL + " " + JSON.stringify({
          c: qs.get("utm_content") || "", path: p, ua: (req.headers["user-agent"] || "").slice(0, 60), ts: new Date().toISOString()
        })
      );
    }
    if (p === "/healthz") {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ ok: true, label: LABEL }));
      return;
    }
    if (p === "/open") {
      const token = qs.get("t") || "none";
      console.log(
        "OPEN " + LABEL + " " + JSON.stringify({
          t: token, ua: (req.headers["user-agent"] || "").slice(0, 60), ts: new Date().toISOString()
        })
      );
      res.writeHead(200, { "content-type": "image/gif", "cache-control": "no-store" });
      res.end(fs.readFileSync(path.join(PUBLIC, "pixel.gif")));
      return;
    }
  }

  if (req.method === "POST" && p === "/contact") {
    try {
      const f = Object.fromEntries(new URLSearchParams(await readBody(req)));
      for (const k of ["name", "phone", "email", "message", "purpose", "date", "time", "party"]) {
        if (f[k]) f[k] = String(f[k]).trim().slice(0, 400);
      }
      if (!f.name || !f.email || !f.message) {
        res.writeHead(400, { "content-type": "text/html; charset=utf-8" });
        res.end("<!DOCTYPE html><meta charset=utf-8><title>Missing details</title><p>Name, email and a message, please. <a href=\"/contact\">Try again</a>.</p>");
        return;
      }
      console.log(
        "CONTACT " + LABEL + " " + JSON.stringify({
          name: f.name, email: f.email, phone: f.phone || "", message: f.message || "", t: qs.get("t") || "", ts: new Date().toISOString()
        })
      );
      await relayToOwner(f);
      res.writeHead(303, { location: "/thanks" });
      res.end();
    } catch (e) {
      console.log("MAILERR " + (e && e.message ? e.message : String(e)));
      res.writeHead(502, { "content-type": "text/html; charset=utf-8" });
      res.end("<!DOCTYPE html><meta charset=utf-8><title>Message not sent</title><p style=\"font-family:Georgia,serif;max-width:40em;margin:12vh auto;line-height:1.7\">The form hit a snag on the way to the inbox.<br>Email <a href=\"mailto:exotic_eats111@gmail.com\">exotic_eats111@gmail.com</a> and it will reach the same place. <a href=\"/contact\">Back to the form</a>.</p>");
    }
    return;
  }

  if (req.method !== "GET" && req.method !== "HEAD") {
    res.writeHead(405, { allow: "GET, HEAD, POST" });
    res.end();
    return;
  }

  if (p === "/index.html") {
    res.writeHead(301, { location: "/" });
    res.end();
    return;
  }
  if (p.endsWith(".html") && !PAGES[p]) {
    res.writeHead(301, { location: p.slice(-5) === ".html" ? p.slice(0, -".html".length) : p });
    res.end();
    return;
  }

  let file = PAGES[p];
  let ctype = ".html";
  if (!file) {
    const clean = path.normalize(p).replace(/^(\.\.[/\\])+/, "");
    file = clean.replace(/^[/\\]+/, "");
    ctype = path.extname(file).toLowerCase();
  }
  const full = path.join(PUBLIC, file);
  if (!full.startsWith(PUBLIC) || !MIME[ctype]) {
    res.writeHead(404, { "content-type": "text/html; charset=utf-8" });
    res.end(fs.readFileSync(path.join(PUBLIC, "404.html")));
    return;
  }
  fs.readFile(full, (err, data) => {
    if (err) {
      res.writeHead(404, { "content-type": "text/html; charset=utf-8" });
      res.end(fs.readFileSync(path.join(PUBLIC, "404.html")));
      return;
    }
    res.writeHead(200, { "content-type": MIME[ctype] });
    res.end(req.method === "HEAD" ? undefined : data);
  });
});

server.listen(PORT, () => console.log("listening " + PORT + " " + LABEL));
