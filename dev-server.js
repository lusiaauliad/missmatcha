// Zero-dependency Local Full-Stack Dev Server (Static + Vercel API Functions)
const http = require("http");
const fs = require("fs");
const path = require("path");

const PORT = Number(process.env.PORT || 8088);
const ROOT = __dirname;

// Load local .env if present (without overriding existing process.env)
const envPath = path.join(ROOT, ".env");
if (fs.existsSync(envPath)) {
  const lines = fs.readFileSync(envPath, "utf8").split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq > 0) {
      const k = trimmed.slice(0, eq).trim();
      const v = trimmed.slice(eq + 1).trim();
      if (!(k in process.env)) process.env[k] = v;
    }
  }
}

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".jfif": "image/jpeg",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon"
};

function readBody(req) {
  return new Promise((resolve) => {
    const chunks = [];
    req.on("data", c => chunks.push(c));
    req.on("end", () => {
      const raw = Buffer.concat(chunks).toString("utf8");
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        resolve(raw);
      }
    });
  });
}

const server = http.createServer(async (req, res) => {
  const urlObj = new URL(req.url, `http://localhost:${PORT}`);
  let pathname = decodeURIComponent(urlObj.pathname);

  // Route /api/* to Vercel handler modules
  if (pathname.startsWith("/api/")) {
    const fnName = pathname.slice(5).replace(/\/+$/, "");
    if (!fnName || fnName.startsWith("_") || fnName.includes("..")) {
      res.writeHead(404, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({ error: "API route not found" }));
    }
    const handlerPath = path.join(ROOT, "api", `${fnName}.js`);
    if (!fs.existsSync(handlerPath)) {
      res.writeHead(404, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({ error: `API /api/${fnName} not found` }));
    }

    req.query = Object.fromEntries(urlObj.searchParams.entries());
    req.body = await readBody(req);

    // Attach Express/Vercel-style helpers onto res
    res.statusCode = 200;
    res.status = (code) => {
      res.statusCode = code;
      return res;
    };
    res.json = (data) => {
      if (!res.headersSent) {
        res.setHeader("Content-Type", "application/json; charset=utf-8");
      }
      res.end(JSON.stringify(data));
      return res;
    };

    try {
      const mod = require(handlerPath);
      await mod(req, res);
      if (!res.writableEnded) res.end();
    } catch (err) {
      console.error("API error:", err);
      if (!res.headersSent) {
        res.writeHead(500, { "Content-Type": "application/json" });
      }
      if (!res.writableEnded) {
        res.end(JSON.stringify({ error: err.message || "Internal server error" }));
      }
    }
    return;
  }

  // Clean rewrite for /admin -> /admin.html
  if (pathname === "/admin" || pathname === "/admin/") {
    pathname = "/admin.html";
  } else if (pathname === "/") {
    pathname = "/index.html";
  }

  // Guard sensitive folders & files
  if (
    pathname.startsWith("/.") ||
    pathname.startsWith("/api") ||
    pathname.startsWith("/supabase") ||
    pathname.endsWith("dev-server.js") ||
    pathname.endsWith("vercel.json")
  ) {
    res.writeHead(403, { "Content-Type": "text/plain" });
    return res.end("Forbidden");
  }

  const filePath = path.normalize(path.join(ROOT, pathname));
  if (!filePath.startsWith(ROOT) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    res.writeHead(404, { "Content-Type": "text/plain" });
    return res.end("Not Found");
  }

  const ext = path.extname(filePath).toLowerCase();
  res.writeHead(200, { "Content-Type": MIME_TYPES[ext] || "application/octet-stream" });
  fs.createReadStream(filePath).pipe(res);
});

server.listen(PORT, "127.0.0.1", () => {
  console.log(`Miss Matcha Full-Stack Dev Server running at http://localhost:${PORT}/`);
  console.log(`Admin Portal: http://localhost:${PORT}/admin`);
});
