// Server-side Authentication & Session Management (Zero Frontend Secrets)
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

const COOKIE_NAME = "mm_admin_session";
const SESSION_TTL_SEC = 60 * 60 * 24; // 24 hours

let cachedEphemeralSecret = null;

function getSessionSecret() {
  if (process.env.ADMIN_SESSION_SECRET && process.env.ADMIN_SESSION_SECRET.length >= 16) {
    return process.env.ADMIN_SESSION_SECRET;
  }
  const secretPath = path.join(process.cwd(), ".data", "session.secret");
  try {
    if (fs.existsSync(secretPath)) {
      const saved = fs.readFileSync(secretPath, "utf8").trim();
      if (saved.length >= 32) return saved;
    }
    const generated = crypto.randomBytes(32).toString("hex");
    fs.mkdirSync(path.dirname(secretPath), { recursive: true });
    fs.writeFileSync(secretPath, generated, "utf8");
    return generated;
  } catch (e) {
    if (!cachedEphemeralSecret) {
      cachedEphemeralSecret = crypto.randomBytes(32).toString("hex");
    }
    return cachedEphemeralSecret;
  }
}

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(String(password), salt, 64).toString("hex");
  return `scrypt:${salt}:${derived}`;
}

function verifyPassword(password, storedHash) {
  if (!password || !storedHash) return false;
  const str = String(storedHash);

  if (str.startsWith("scrypt:")) {
    const parts = str.split(":");
    if (parts.length !== 3) return false;
    const [, salt, hex] = parts;
    const derived = crypto.scryptSync(String(password), salt, 64);
    const storedBuf = Buffer.from(hex, "hex");
    if (derived.length !== storedBuf.length) return false;
    return crypto.timingSafeEqual(derived, storedBuf);
  }

  if (str.startsWith("sha256:")) {
    const expectedHex = str.slice(7).toLowerCase();
    const actualHex = crypto.createHash("sha256").update(String(password)).digest("hex").toLowerCase();
    if (expectedHex.length !== actualHex.length) return false;
    return crypto.timingSafeEqual(Buffer.from(actualHex), Buffer.from(expectedHex));
  }

  return false;
}

function base64UrlEncode(input) {
  return Buffer.from(input).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function base64UrlDecode(str) {
  const padded = str.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((str.length + 3) % 4);
  return Buffer.from(padded, "base64").toString("utf8");
}

function createSessionToken(adminUser) {
  const payload = {
    id: adminUser.id,
    email: adminUser.email,
    name: adminUser.name,
    role: adminUser.role || "admin",
    exp: Math.floor(Date.now() / 1000) + SESSION_TTL_SEC
  };
  const payloadB64 = base64UrlEncode(JSON.stringify(payload));
  const sig = crypto
    .createHmac("sha256", getSessionSecret())
    .update(payloadB64)
    .digest("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
  return `${payloadB64}.${sig}`;
}

function verifySessionToken(token) {
  if (!token || typeof token !== "string" || !token.includes(".")) return null;
  const [payloadB64, sigB64] = token.split(".");
  if (!payloadB64 || !sigB64) return null;

  const expectedSig = crypto
    .createHmac("sha256", getSessionSecret())
    .update(payloadB64)
    .digest("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");

  const bufA = Buffer.from(sigB64);
  const bufB = Buffer.from(expectedSig);
  if (bufA.length !== bufB.length || !crypto.timingSafeEqual(bufA, bufB)) {
    return null;
  }

  try {
    const payload = JSON.parse(base64UrlDecode(payloadB64));
    if (!payload || !payload.exp || payload.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return payload;
  } catch (e) {
    return null;
  }
}

function parseCookies(req) {
  const header = (req.headers && req.headers.cookie) || "";
  const cookies = {};
  header.split(";").forEach(pair => {
    const idx = pair.indexOf("=");
    if (idx > -1) {
      const k = pair.slice(0, idx).trim();
      const v = pair.slice(idx + 1).trim();
      try {
        cookies[k] = decodeURIComponent(v);
      } catch (e) {
        cookies[k] = v;
      }
    }
  });
  return cookies;
}

function getAuthenticatedAdmin(req) {
  const cookies = parseCookies(req);
  const token = cookies[COOKIE_NAME];
  if (!token) return null;
  return verifySessionToken(token);
}

function setSessionCookie(req, res, token) {
  const isHttps = (req.headers && (req.headers["x-forwarded-proto"] === "https" || req.headers["x-forwarded-ssl"] === "on"));
  const parts = [
    `${COOKIE_NAME}=${encodeURIComponent(token)}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${SESSION_TTL_SEC}`
  ];
  if (isHttps) parts.push("Secure");
  res.setHeader("Set-Cookie", parts.join("; "));
}

function clearSessionCookie(req, res) {
  const isHttps = (req.headers && (req.headers["x-forwarded-proto"] === "https" || req.headers["x-forwarded-ssl"] === "on"));
  const parts = [
    `${COOKIE_NAME}=`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    "Max-Age=0"
  ];
  if (isHttps) parts.push("Secure");
  res.setHeader("Set-Cookie", parts.join("; "));
}

function requireAdmin(req, res) {
  const admin = getAuthenticatedAdmin(req);
  if (!admin) {
    res.status(401).json({ error: "Unauthorized. Admin login required." });
    return null;
  }
  return admin;
}

module.exports = {
  hashPassword,
  verifyPassword,
  createSessionToken,
  verifySessionToken,
  getAuthenticatedAdmin,
  setSessionCookie,
  clearSessionCookie,
  requireAdmin
};
