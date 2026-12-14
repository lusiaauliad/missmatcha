// Dedicated Server-Side Admin Authentication Endpoint
const db = require("./_lib/db");
const auth = require("./_lib/auth");

function getEnvAdminConfig() {
  const email = (process.env.ADMIN_EMAIL || "").trim().toLowerCase();
  const hash = (process.env.ADMIN_PASSWORD_HASH || "").trim();
  if (email && hash) {
    return {
      id: "env-admin",
      email,
      name: process.env.ADMIN_NAME || "Miss Matcha Admin",
      password_hash: hash,
      role: "superadmin"
    };
  }
  return null;
}

module.exports = async function handler(req, res) {
  try {
    const envAdmin = getEnvAdminConfig();

    if (req.method === "GET") {
      const sessionAdmin = auth.getAuthenticatedAdmin(req);
      const dbAdminCount = envAdmin ? 1 : await db.countAdmins();
      return res.status(200).json({
        authenticated: Boolean(sessionAdmin),
        admin: sessionAdmin ? {
          id: sessionAdmin.id,
          email: sessionAdmin.email,
          name: sessionAdmin.name,
          role: sessionAdmin.role
        } : null,
        needsSetup: !envAdmin && dbAdminCount === 0,
        envAuthActive: Boolean(envAdmin),
        storage: db.getStorageInfo()
      });
    }

    if (req.method !== "POST") {
      return res.status(405).json({ error: "Method not allowed" });
    }

    const body = req.body || {};
    const action = body.action || "login";

    if (action === "logout") {
      auth.clearSessionCookie(req, res);
      return res.status(200).json({ ok: true });
    }

    if (action === "setup") {
      if (envAdmin) {
        return res.status(403).json({ error: "Admin account is managed by environment variables." });
      }
      const existingCount = await db.countAdmins();
      if (existingCount > 0) {
        return res.status(403).json({ error: "Admin account already exists. Please log in." });
      }
      const email = String(body.email || "").trim().toLowerCase();
      const name = String(body.name || "Miss Matcha Admin").trim();
      const password = String(body.password || "");
      if (!email || !email.includes("@")) {
        return res.status(400).json({ error: "Valid admin email is required." });
      }
      if (password.length < 8) {
        return res.status(400).json({ error: "Password must be at least 8 characters." });
      }
      const created = await db.createAdminUser({
        email,
        name,
        password_hash: auth.hashPassword(password),
        role: "superadmin"
      });
      const token = auth.createSessionToken(created);
      auth.setSessionCookie(req, res, token);
      return res.status(201).json({
        authenticated: true,
        admin: { id: created.id, email: created.email, name: created.name, role: created.role }
      });
    }

    if (action === "login") {
      const email = String(body.email || "").trim().toLowerCase();
      const password = String(body.password || "");
      if (!email || !password) {
        return res.status(400).json({ error: "Email and password are required." });
      }

      let candidate = null;
      if (envAdmin && envAdmin.email === email) {
        candidate = envAdmin;
      } else {
        candidate = await db.findAdminByEmail(email);
      }

      if (!candidate || !auth.verifyPassword(password, candidate.password_hash)) {
        return res.status(401).json({ error: "Invalid email or password." });
      }

      const token = auth.createSessionToken(candidate);
      auth.setSessionCookie(req, res, token);
      return res.status(200).json({
        authenticated: true,
        admin: { id: candidate.id, email: candidate.email, name: candidate.name, role: candidate.role }
      });
    }

    if (action === "update_account") {
      const sessionAdmin = auth.requireAdmin(req, res);
      if (!sessionAdmin) return;
      if (sessionAdmin.id === "env-admin") {
        return res.status(400).json({
          error: "Env-configured admin account must be updated via ADMIN_EMAIL and ADMIN_PASSWORD_HASH in Vercel settings."
        });
      }

      const existing = await db.findAdminByEmail(sessionAdmin.email);
      if (!existing) {
        return res.status(404).json({ error: "Admin account not found." });
      }

      const patch = {
        name: body.name ? String(body.name).trim() : existing.name,
        email: body.email ? String(body.email).trim().toLowerCase() : existing.email
      };

      if (body.new_password) {
        if (!body.current_password || !auth.verifyPassword(body.current_password, existing.password_hash)) {
          return res.status(401).json({ error: "Current password is incorrect." });
        }
        if (String(body.new_password).length < 8) {
          return res.status(400).json({ error: "New password must be at least 8 characters." });
        }
        patch.password_hash = auth.hashPassword(body.new_password);
      }

      const updated = await db.updateAdminAccount(existing.id, patch);
      const token = auth.createSessionToken(updated);
      auth.setSessionCookie(req, res, token);
      return res.status(200).json({
        admin: { id: updated.id, email: updated.email, name: updated.name, role: updated.role }
      });
    }

    return res.status(400).json({ error: "Unsupported auth action." });
  } catch (err) {
    return res.status(500).json({ error: err.message || "Authentication error" });
  }
};
