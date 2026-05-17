import { createServer } from "node:http";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createHash, randomUUID } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_FILE = path.join(__dirname, "data.json");
const PORT = Number(process.env.PORT ?? 8787);
const tokenStore = new Map();

const emptyDb = {
  users: [],
  texts: [],
  sessions: [],
};

function hashPassword(password) {
  return createHash("sha256").update(password).digest("hex");
}

function createToken(userId) {
  const token = Buffer.from(`${userId}:${Date.now()}:${Math.random()}`).toString("base64url");
  tokenStore.set(token, userId);
  return token;
}

async function loadDb() {
  try {
    return JSON.parse(await readFile(DATA_FILE, "utf8"));
  } catch {
    await mkdir(__dirname, { recursive: true });
    await saveDb(emptyDb);
    return structuredClone(emptyDb);
  }
}

async function saveDb(db) {
  await writeFile(DATA_FILE, JSON.stringify(db, null, 2));
}

async function readJson(req) {
  const chunks = [];

  for await (const chunk of req) {
    chunks.push(chunk);
  }

  const raw = Buffer.concat(chunks).toString("utf8");
  return raw ? JSON.parse(raw) : {};
}

function send(res, status, payload) {
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "access-control-allow-origin": "*",
    "access-control-allow-methods": "GET,POST,PUT,OPTIONS",
    "access-control-allow-headers": "content-type,authorization",
  });
  res.end(JSON.stringify(payload));
}

function getUserId(req) {
  const header = req.headers.authorization ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  return tokenStore.get(token);
}

function latestParagraphScores(db, userId) {
  const latest = db.sessions
    .filter((session) => session.userId === userId)
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())[0];

  return latest?.paragraphScores ?? [];
}

const server = createServer(async (req, res) => {
  if (req.method === "OPTIONS") {
    send(res, 204, {});
    return;
  }

  const db = await loadDb();
  const url = new URL(req.url ?? "/", `http://${req.headers.host}`);

  try {
    if (req.method === "POST" && url.pathname === "/auth/register") {
      const body = await readJson(req);
      const email = String(body.email ?? "").trim().toLowerCase();
      const fullName = String(body.fullName ?? "").trim();
      const password = String(body.password ?? "");

      if (!email || !fullName || password.length < 8) {
        send(res, 400, { error: "email, fullName and password with 8 characters are required" });
        return;
      }

      if (db.users.some((user) => user.email === email)) {
        send(res, 409, { error: "email already exists" });
        return;
      }

      const user = { id: randomUUID(), email, fullName, passwordHash: hashPassword(password), createdAt: new Date().toISOString() };
      db.users.push(user);
      await saveDb(db);
      send(res, 201, { user: { id: user.id, email, fullName }, token: createToken(user.id) });
      return;
    }

    if (req.method === "POST" && url.pathname === "/auth/login") {
      const body = await readJson(req);
      const email = String(body.email ?? "").trim().toLowerCase();
      const passwordHash = hashPassword(String(body.password ?? ""));
      const user = db.users.find((candidate) => candidate.email === email && candidate.passwordHash === passwordHash);

      if (!user) {
        send(res, 401, { error: "invalid credentials" });
        return;
      }

      send(res, 200, { user: { id: user.id, email: user.email, fullName: user.fullName }, token: createToken(user.id) });
      return;
    }

    const userId = getUserId(req);
    if (!userId) {
      send(res, 401, { error: "missing bearer token" });
      return;
    }

    if (req.method === "GET" && url.pathname === "/texts/current") {
      const text = db.texts.find((candidate) => candidate.userId === userId) ?? null;
      send(res, 200, { text });
      return;
    }

    if (req.method === "PUT" && url.pathname === "/texts/current") {
      const body = await readJson(req);
      const content = String(body.body ?? "");
      const wordCount = content.trim() ? content.trim().split(/\s+/).length : 0;
      let text = db.texts.find((candidate) => candidate.userId === userId);

      if (!text) {
        text = { id: randomUUID(), userId, title: body.title ?? "Presentation VAE", body: content, wordCount, updatedAt: new Date().toISOString() };
        db.texts.push(text);
      } else {
        text.body = content;
        text.wordCount = wordCount;
        text.updatedAt = new Date().toISOString();
      }

      await saveDb(db);
      send(res, 200, { text });
      return;
    }

    if (req.method === "POST" && url.pathname === "/sessions") {
      const body = await readJson(req);
      const session = {
        id: randomUUID(),
        userId,
        textId: body.textId ?? null,
        type: body.type ?? "test",
        transcript: body.transcript ?? "",
        score: Number(body.score ?? 0),
        fidelity: Number(body.fidelity ?? body.score ?? 0),
        readiness: body.readiness ?? "A retravailler",
        durationSec: Number(body.durationSec ?? 0),
        paragraphScores: Array.isArray(body.paragraphScores) ? body.paragraphScores : [],
        createdAt: new Date().toISOString(),
      };
      db.sessions.push(session);
      await saveDb(db);
      send(res, 201, { session });
      return;
    }

    if (req.method === "GET" && url.pathname === "/sessions") {
      const sessions = db.sessions
        .filter((session) => session.userId === userId)
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      send(res, 200, { sessions });
      return;
    }

    if (req.method === "GET" && url.pathname === "/recommendations") {
      const recommendations = latestParagraphScores(db, userId)
        .filter((score) => Number(score.score) < 82)
        .sort((a, b) => Number(a.score) - Number(b.score));
      send(res, 200, { recommendations });
      return;
    }

    send(res, 404, { error: "not found" });
  } catch (error) {
    send(res, 500, { error: error instanceof Error ? error.message : "internal error" });
  }
});

server.listen(PORT, () => {
  console.log(`MemoVAE backend listening on http://localhost:${PORT}`);
});