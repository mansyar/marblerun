import type { GameMode } from "./modes";

export type LeaderboardEntry = {
  id: string;
  name: string;
  skin: string;
  value: number;
  stars: number;
  falls: number;
  ghostId: string | null;
  createdAt: number;
};

export type RemoteGhost = {
  id: string;
  courseId: string;
  mode: GameMode;
  name: string;
  skin: string;
  value: number;
  stars: number;
  frames: number[];
  splits: number[];
};

const NAME_KEY = "skyrail.name.v1";

export function getPlayerName(): string {
  try {
    const raw = localStorage.getItem(NAME_KEY);
    if (raw && raw.trim().length > 0) return raw.trim().slice(0, 16);
  } catch {
    /* ignore */
  }
  return "";
}

export function setPlayerName(name: string): string {
  const cleaned = name.replace(/[\u0000-\u001F\u007F<>]/g, "").replace(/\s+/g, " ").trim().slice(0, 16);
  try {
    if (cleaned) localStorage.setItem(NAME_KEY, cleaned);
  } catch {
    /* ignore */
  }
  return cleaned;
}

export async function fetchLeaderboard(courseId: string, mode: GameMode): Promise<LeaderboardEntry[]> {
  try {
    const qc = mode === "endless" ? "endless" : courseId;
    const res = await fetch(`/api/leaderboard?course=${encodeURIComponent(qc)}&mode=${encodeURIComponent(mode)}&limit=20`);
    if (!res.ok) return [];
    const data = (await res.json()) as { runs?: LeaderboardEntry[] };
    return Array.isArray(data.runs) ? data.runs : [];
  } catch {
    return [];
  }
}

export async function submitRun(payload: {
  courseId: string;
  mode: GameMode;
  name: string;
  skin: string;
  value: number;
  stars: number;
  falls: number;
  ghost?: { frames: number[]; splits: number[] };
}): Promise<{ id: string; ghostId: string | null; rank: number; keptBest?: boolean } | null> {
  try {
    const res = await fetch("/api/runs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (!res.ok) return null;
    return (await res.json()) as { id: string; ghostId: string | null; rank: number; keptBest?: boolean };
  } catch {
    return null;
  }
}

export type SwarmGhost = {
  id: string;
  name: string;
  skin: string;
  value: number;
  frames: number[];
};

export async function fetchSwarm(courseId: string, mode: GameMode): Promise<SwarmGhost[]> {
  if (mode === "endless") return [];
  try {
    const res = await fetch(`/api/swarm?course=${encodeURIComponent(courseId)}&mode=${encodeURIComponent(mode)}&limit=12`);
    if (!res.ok) return [];
    const data = (await res.json()) as { swarm?: SwarmGhost[] };
    return Array.isArray(data.swarm) ? data.swarm : [];
  } catch {
    return [];
  }
}

export async function fetchGhost(id: string): Promise<RemoteGhost | null> {
  try {
    const res = await fetch(`/api/ghost/${encodeURIComponent(id)}`);
    if (!res.ok) return null;
    const data = (await res.json()) as RemoteGhost;
    if (!Array.isArray(data.frames) || data.frames.length < 14) return null;
    return data;
  } catch {
    return null;
  }
}

export function buildShareUrl(courseId: string, mode: GameMode, ghostId: string): string {
  const u = new URL(window.location.href);
  u.search = "";
  u.searchParams.set("course", courseId);
  u.searchParams.set("mode", mode);
  u.searchParams.set("ghost", ghostId);
  return u.toString();
}

export function parseShareParams(): { course?: string; mode?: GameMode; ghost?: string } {
  try {
    const sp = new URLSearchParams(window.location.search);
    const course = sp.get("course") ?? undefined;
    const m = sp.get("mode");
    const mode = m === "classic" || m === "stars" || m === "mirror" || m === "daily" ? m : undefined;
    const ghost = sp.get("ghost") ?? undefined;
    return { course, mode, ghost };
  } catch {
    return {};
  }
}
