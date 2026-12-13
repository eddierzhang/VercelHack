// Remembers, in this browser, the run that is still going, so the
// top bar and Home can point back to it.
export type ActiveRun = { sessionId: string; status: "running" };

const KEY = "runway-radar-active-run";
const EVENT = "runway-radar-active-run";

export function readActiveRun(): ActiveRun | null {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as ActiveRun) : null;
  } catch {
    return null;
  }
}

export function writeActiveRun(run: ActiveRun | null, onlyIfSession?: string): void {
  try {
    if (run === null) {
      if (onlyIfSession && readActiveRun()?.sessionId !== onlyIfSession) return;
      localStorage.removeItem(KEY);
    } else {
      localStorage.setItem(KEY, JSON.stringify(run));
    }
    window.dispatchEvent(new Event(EVENT));
  } catch {
    // Storage is blocked: the badge is a convenience, the run itself is unaffected.
  }
}

export function onActiveRunChange(listener: () => void): () => void {
  window.addEventListener(EVENT, listener);
  window.addEventListener("storage", listener);
  return () => {
    window.removeEventListener(EVENT, listener);
    window.removeEventListener("storage", listener);
  };
}

const LAST_KEY = "runway-radar-last-run";
export type LastRun = { sessionId: string; finishedAt: number };

/** The most recent run that finished in this browser, so Home can show it when nothing is stored. */
export function readLastRun(): LastRun | null {
  try {
    const raw = localStorage.getItem(LAST_KEY);
    return raw ? (JSON.parse(raw) as LastRun) : null;
  } catch {
    return null;
  }
}

/** Keeps the newest: reopening an older run does not replace a later one. */
export function writeLastRun(run: LastRun): void {
  try {
    const current = readLastRun();
    if (current && (current.sessionId === run.sessionId || current.finishedAt >= run.finishedAt)) return;
    localStorage.setItem(LAST_KEY, JSON.stringify(run));
    window.dispatchEvent(new Event(EVENT));
  } catch {
    // See writeActiveRun.
  }
}

const FAILED_KEY = "runway-radar-failed-run";

/** The most recent run that did not finish, so Home can link to it. Cleared by the next run that does. */
export function readFailedRun(): string | null {
  try {
    return localStorage.getItem(FAILED_KEY);
  } catch {
    return null;
  }
}

export function writeFailedRun(sessionId: string | null): void {
  try {
    if (sessionId === null) localStorage.removeItem(FAILED_KEY);
    else localStorage.setItem(FAILED_KEY, sessionId);
    window.dispatchEvent(new Event(EVENT));
  } catch {
    // See writeActiveRun.
  }
}
