interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
  run(): Promise<{ success: boolean }>;
}

interface D1Database {
  prepare(query: string): D1PreparedStatement;
  batch(stmts: D1PreparedStatement[]): Promise<unknown[]>;
}

interface AssetsBinding {
  fetch(request: Request): Promise<Response>;
}

interface Env {
  DB: D1Database;
  ASSETS: AssetsBinding;
}

const VALID_COURSES = new Set([
  "skyrail",
  "sunspire",
  "cloudbreak",
  "frostpeak",
  "lantern",
  "stormfront",
  "windworks",
  "endless",
]);
const VALID_MODES = new Set(["classic", "stars", "mirror", "endless", "daily"]);
const VALID_SKINS = new Set(["cobalt", "ember", "jade", "opal", "obsidian", "solar", "aurora"]);
const DAILY_ID_RE = /^daily:\d{4}-\d{2}-\d{2}$/;

function isValidCourseForMode(course: string, mode: string): boolean {
  if (!VALID_MODES.has(mode)) return false;
  if (mode === "daily") return DAILY_ID_RE.test(course);
  if (mode === "endless") return course === "endless";
  return VALID_COURSES.has(course) && course !== "endless";
}

const MAX_BODY_BYTES = 65536;
const MAX_FRAMES = 900 * 7;

function json(data: unknown, status = 200, cacheControl = "no-store"): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": cacheControl,
      "X-Content-Type-Options": "nosniff",
    },
  });
}

function makeId(len = 10): string {
  const alphabet = "0123456789abcdefghjkmnpqrstuvwxyz";
  const bytes = new Uint8Array(len);
  crypto.getRandomValues(bytes);
  let out = "";
  for (let i = 0; i < len; i += 1) out += alphabet[bytes[i] % alphabet.length];
  return out;
}

function sanitizeName(raw: unknown): string {
  if (typeof raw !== "string") return "Roller";
  const cleaned = raw.replace(/[\u0000-\u001F\u007F<>]/g, "").replace(/\s+/g, " ").trim().slice(0, 16);
  return cleaned.length > 0 ? cleaned : "Roller";
}

function isValidNumberArray(val: unknown, maxLen: number, stride = 1): val is number[] {
  if (!Array.isArray(val) || val.length > maxLen || val.length % stride !== 0) return false;
  for (let i = 0; i < val.length; i += 1) {
    if (typeof val[i] !== "number" || !Number.isFinite(val[i])) return false;
  }
  return true;
}

async function handleLeaderboard(url: URL, env: Env): Promise<Response> {
  const course = url.searchParams.get("course") ?? "skyrail";
  const mode = url.searchParams.get("mode") ?? "classic";
  const limitRaw = Number(url.searchParams.get("limit") ?? 20);
  const limit = Math.max(1, Math.min(50, Number.isFinite(limitRaw) ? Math.floor(limitRaw) : 20));

  const queryCourse = mode === "endless" ? "endless" : course;
  if (!isValidCourseForMode(queryCourse, mode)) {
    return json({ error: "Invalid course or mode" }, 400);
  }

  const order = mode === "endless" ? "DESC" : "ASC";
  const stmt = env.DB.prepare(
    `SELECT id, name, skin, value, stars, falls, ghost_id AS ghostId, created_at AS createdAt
     FROM runs
     WHERE course_id = ? AND mode = ?
     ORDER BY value ${order}, created_at ASC
     LIMIT ?`,
  ).bind(queryCourse, mode, limit);

  const { results } = await stmt.all();
  return json({ course: queryCourse, mode, runs: results }, 200, "public, max-age=15");
}

async function handleSwarm(url: URL, env: Env): Promise<Response> {
  const course = url.searchParams.get("course") ?? "skyrail";
  const mode = url.searchParams.get("mode") ?? "classic";
  const limitRaw = Number(url.searchParams.get("limit") ?? 12);
  const limit = Math.max(1, Math.min(16, Number.isFinite(limitRaw) ? Math.floor(limitRaw) : 12));

  if (!isValidCourseForMode(course, mode) || mode === "endless") {
    return json({ course, mode, swarm: [] }, 200, "public, max-age=60");
  }

  const { results } = await env.DB.prepare(
    `SELECT r.id, r.name, r.skin, r.value, g.frames
     FROM runs r
     INNER JOIN ghosts g ON g.id = r.ghost_id
     WHERE r.course_id = ? AND r.mode = ?
     ORDER BY r.value ASC, r.created_at ASC
     LIMIT ?`,
  )
    .bind(course, mode, limit)
    .all<{ id: string; name: string; skin: string; value: number; frames: string }>();

  const swarm = results.map((row) => ({
    id: row.id,
    name: row.name,
    skin: row.skin,
    value: row.value,
    frames: JSON.parse(row.frames),
  }));

  return json({ course, mode, swarm }, 200, "public, max-age=60");
}

async function handleGetGhost(id: string, env: Env): Promise<Response> {
  if (!/^[a-z0-9]{6,20}$/.test(id)) {
    return json({ error: "Invalid ghost id" }, 400);
  }
  const row = await env.DB.prepare(
    `SELECT g.id, g.course_id AS courseId, g.mode, g.frames, g.splits,
            r.name, r.skin, r.value, r.stars
     FROM ghosts g
     LEFT JOIN runs r ON r.ghost_id = g.id
     WHERE g.id = ?
     LIMIT 1`,
  )
    .bind(id)
    .first<{
      id: string;
      courseId: string;
      mode: string;
      frames: string;
      splits: string;
      name: string | null;
      skin: string | null;
      value: number | null;
      stars: number | null;
    }>();

  if (!row) {
    return json({ error: "Ghost not found" }, 404);
  }
  return json(
    {
      id: row.id,
      courseId: row.courseId,
      mode: row.mode,
      name: row.name ?? "Friend",
      skin: row.skin ?? "cobalt",
      value: row.value ?? 0,
      stars: row.stars ?? 0,
      frames: JSON.parse(row.frames),
      splits: JSON.parse(row.splits),
    },
    200,
    "public, max-age=31536000, immutable",
  );
}

async function handlePostRun(request: Request, env: Env): Promise<Response> {
  const lenHeader = Number(request.headers.get("content-length") ?? 0);
  if (lenHeader > MAX_BODY_BYTES) {
    return json({ error: "Payload too large" }, 413);
  }
  const rawText = await request.text();
  if (rawText.length > MAX_BODY_BYTES) {
    return json({ error: "Payload too large" }, 413);
  }

  let body: Record<string, unknown>;
  try {
    body = JSON.parse(rawText) as Record<string, unknown>;
  } catch {
    return json({ error: "Invalid JSON" }, 400);
  }

  const mode = typeof body.mode === "string" ? body.mode : "classic";
  const courseId = mode === "endless" ? "endless" : typeof body.courseId === "string" ? body.courseId : "";
  const skin = typeof body.skin === "string" && VALID_SKINS.has(body.skin) ? body.skin : "cobalt";
  const name = sanitizeName(body.name);
  const value = Number(body.value);
  const stars = Math.floor(Number(body.stars));
  const falls = Math.floor(Number(body.falls));

  if (!isValidCourseForMode(courseId, mode)) {
    return json({ error: "Invalid course or mode" }, 400);
  }
  if (!Number.isFinite(value) || !Number.isFinite(stars) || !Number.isFinite(falls)) {
    return json({ error: "Invalid numeric values" }, 400);
  }

  if (mode === "endless") {
    if (value < 1 || value > 50000 || stars < 0 || stars > 500 || falls < 0 || falls > 5) {
      return json({ error: "Out of bounds endless score" }, 400);
    }
  } else {
    if (value < 8.0 || value > 600.0 || stars < 0 || stars > 5 || falls < 0 || falls > 99) {
      return json({ error: "Out of bounds run score" }, 400);
    }
  }

  const now = Date.now();
  const roundedVal = mode === "endless" ? Math.floor(value) : Math.round(value * 1000) / 1000;
  const cmp = mode === "endless" ? ">" : "<";

  // Dedupe guard: keep one personal-best row per (course_id, mode, name) to prevent leaderboard spam & D1 bloat.
  const existing = await env.DB.prepare(
    `SELECT id, value, ghost_id AS ghostId
     FROM runs
     WHERE course_id = ? AND mode = ? AND name = ?
     ORDER BY value ${mode === "endless" ? "DESC" : "ASC"}, created_at ASC
     LIMIT 1`,
  )
    .bind(courseId, mode, name)
    .first<{ id: string; value: number; ghostId: string | null }>();

  const existingIsBetterOrEqual =
    existing !== null && (mode === "endless" ? roundedVal <= existing.value : roundedVal >= existing.value);

  if (existing && existingIsBetterOrEqual) {
    const rankRow = await env.DB.prepare(
      `SELECT COUNT(*) AS better FROM runs WHERE course_id = ? AND mode = ? AND value ${cmp} ?`,
    )
      .bind(courseId, mode, existing.value)
      .first<{ better: number }>();
    const rank = (Number(rankRow?.better) || 0) + 1;
    return json({ id: existing.id, ghostId: existing.ghostId, rank, value: existing.value, name, keptBest: true }, 200);
  }

  const runId = existing ? existing.id : makeId(10);
  let ghostId: string | null = null;
  const stmts: D1PreparedStatement[] = [];

  if (mode !== "endless" && body.ghost && typeof body.ghost === "object") {
    const g = body.ghost as { frames?: unknown; splits?: unknown };
    if (isValidNumberArray(g.frames, MAX_FRAMES, 7) && g.frames.length >= 14 && isValidNumberArray(g.splits ?? [], 12, 1)) {
      ghostId = makeId(10);
      const splitsArr = Array.isArray(g.splits) ? g.splits : [];
      stmts.push(
        env.DB.prepare(
          `INSERT INTO ghosts (id, course_id, mode, frames, splits, created_at)
           VALUES (?, ?, ?, ?, ?, ?)`,
        ).bind(ghostId, courseId, mode, JSON.stringify(g.frames), JSON.stringify(splitsArr), now),
      );
    }
  }

  if (existing) {
    const nextGhostId = ghostId ?? existing.ghostId;
    stmts.push(
      env.DB.prepare(
        `UPDATE runs
         SET skin = ?, value = ?, stars = ?, falls = ?, ghost_id = ?, created_at = ?
         WHERE id = ?`,
      ).bind(skin, roundedVal, stars, falls, nextGhostId, now, existing.id),
    );
    if (ghostId && existing.ghostId) {
      stmts.push(env.DB.prepare(`DELETE FROM ghosts WHERE id = ?`).bind(existing.ghostId));
    }
    ghostId = nextGhostId;
  } else {
    stmts.push(
      env.DB.prepare(
        `INSERT INTO runs (id, course_id, mode, name, skin, value, stars, falls, ghost_id, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).bind(runId, courseId, mode, name, skin, roundedVal, stars, falls, ghostId, now),
    );
  }

  await env.DB.batch(stmts);

  const rankRow = await env.DB.prepare(
    `SELECT COUNT(*) AS better FROM runs WHERE course_id = ? AND mode = ? AND value ${cmp} ?`,
  )
    .bind(courseId, mode, roundedVal)
    .first<{ better: number }>();

  const rank = (Number(rankRow?.better) || 0) + 1;
  return json({ id: runId, ghostId, rank, value: roundedVal, name, keptBest: false }, existing ? 200 : 201);
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/api/")) {
      try {
        if (url.pathname === "/api/leaderboard" && request.method === "GET") {
          return await handleLeaderboard(url, env);
        }
        if (url.pathname === "/api/swarm" && request.method === "GET") {
          return await handleSwarm(url, env);
        }
        if (url.pathname === "/api/runs" && request.method === "POST") {
          return await handlePostRun(request, env);
        }
        const ghostMatch = url.pathname.match(/^\/api\/ghost\/([a-z0-9]{6,20})$/);
        if (ghostMatch && request.method === "GET") {
          return await handleGetGhost(ghostMatch[1], env);
        }
        return json({ error: "Not found" }, 404);
      } catch (err) {
        console.error(err);
        return json({ error: "Server error" }, 500);
      }
    }
    return env.ASSETS.fetch(request);
  },
};
