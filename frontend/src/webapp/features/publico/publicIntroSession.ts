export const PUBLIC_INTRO_STORAGE_KEY = "tessar-sports:public-intro:v1";
export const PUBLIC_INTRO_VIDEO_SRC = "/media/tessar-sports-intro-silent.mp4";
const LEGAL_INTRO_PARAM = "intro";
const LEGAL_INTRO_SEEN = "vista";
export const PUBLIC_INTRO_LEGAL_QUERY = `${LEGAL_INTRO_PARAM}=${LEGAL_INTRO_SEEN}`;

export type PublicIntroEligibility =
  | "pending"
  | "play"
  | "already-consumed"
  | "skip-reduced-motion"
  | "skip-save-data";

interface NetworkInformationLike {
  saveData?: boolean;
}

interface NavigatorWithConnection extends Navigator {
  connection?: NetworkInformationLike;
}

const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

let memoryConsumed = false;
const listeners = new Set<() => void>();

function notifyListeners(): void {
  for (const listener of listeners) {
    listener();
  }
}

function safeReadSessionConsumed(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.sessionStorage.getItem(PUBLIC_INTRO_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

export function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  try {
    return window.matchMedia(REDUCED_MOTION_QUERY).matches;
  } catch {
    return false;
  }
}

export function isSaveDataEnabled(): boolean {
  if (typeof navigator === "undefined") return false;
  try {
    const connection = (navigator as NavigatorWithConnection).connection;
    return connection?.saveData === true;
  } catch {
    return false;
  }
}

export function getPublicIntroServerSnapshot(): PublicIntroEligibility {
  return "pending";
}

export function getPublicIntroClientSnapshot(): PublicIntroEligibility {
  if (memoryConsumed || safeReadSessionConsumed()) {
    return "already-consumed";
  }
  if (prefersReducedMotion()) {
    return "skip-reduced-motion";
  }
  if (isSaveDataEnabled()) {
    return "skip-save-data";
  }
  return "play";
}

export function subscribePublicIntroSession(
  listener: () => void
): () => void {
  listeners.add(listener);

  let mediaQuery: MediaQueryList | null = null;
  if (typeof window !== "undefined" && typeof window.matchMedia === "function") {
    try {
      mediaQuery = window.matchMedia(REDUCED_MOTION_QUERY);
      mediaQuery.addEventListener("change", listener);
    } catch {
      mediaQuery = null;
    }
  }

  return () => {
    listeners.delete(listener);
    if (mediaQuery) {
      try {
        mediaQuery.removeEventListener("change", listener);
      } catch {
        // Ignore teardown issues in constrained environments.
      }
    }
  };
}

export function persistPublicIntroConsumed(notify = true): void {
  memoryConsumed = true;
  if (typeof window !== "undefined") {
    try {
      window.sessionStorage.setItem(PUBLIC_INTRO_STORAGE_KEY, "1");
    } catch {
      // Storage unavailable (private/sandboxed contexts): memoryConsumed keeps
      // internal navigation free of repeats within this tab runtime.
    }
  }
  if (notify) {
    notifyListeners();
  }
}

/**
 * Tiny pre-hydration script executed synchronously during HTML parsing so hard
 * entries on a fresh tab paint a pure white canvas immediately without flashing
 * the catalog underneath, while remaining completely invisible on refreshes,
 * reduced motion, or Save-Data mode.
 */
export const PUBLIC_INTRO_PREHYDRATION_SCRIPT = `(() => {
  try {
    if (window.matchMedia && window.matchMedia("${REDUCED_MOTION_QUERY}").matches) return;
    var c = navigator.connection;
    if (c && c.saveData) return;
  } catch (e) {}
  try {
    if (window.sessionStorage.getItem("${PUBLIC_INTRO_STORAGE_KEY}") === "1") return;
  } catch (e) {}
  if (document.currentScript) document.currentScript.dataset.cover = "true";
})();`;

// Legal links can open with noopener and start with an empty sessionStorage.
// Apply the source tab's intro state before the legal page can link back to the app.
export const PUBLIC_INTRO_LEGAL_ENTRY_SCRIPT = `(() => {
  try {
    if (new URL(document.referrer).origin !== window.location.origin) return;
    var entry = new URLSearchParams(window.location.search);
    if (entry.get("${LEGAL_INTRO_PARAM}") === "${LEGAL_INTRO_SEEN}") {
      window.sessionStorage.setItem("${PUBLIC_INTRO_STORAGE_KEY}", "1");
    }
  } catch (e) {}
})();`;
