type WakeLockSentinelLike = {
  release: () => Promise<void>;
  addEventListener?: (type: string, cb: () => void) => void;
};

let sentinel: WakeLockSentinelLike | null = null;
let wanted = false;

async function acquire(): Promise<void> {
  if (!wanted || sentinel || document.hidden) return;
  const nav = navigator as unknown as { wakeLock?: { request: (type: "screen") => Promise<WakeLockSentinelLike> } };
  if (!nav.wakeLock) return;
  try {
    const s = await nav.wakeLock.request("screen");
    if (!wanted) {
      await s.release().catch(() => {});
      return;
    }
    sentinel = s;
    s.addEventListener?.("release", () => {
      if (sentinel === s) sentinel = null;
    });
  } catch {
    /* ignore unsupported / battery-saver rejections */
  }
}

export function setWakeLockWanted(next: boolean): void {
  wanted = next;
  if (next) {
    void acquire();
  } else if (sentinel) {
    const s = sentinel;
    sentinel = null;
    s.release().catch(() => {});
  }
}

document.addEventListener("visibilitychange", () => {
  if (!document.hidden && wanted) {
    void acquire();
  }
});
