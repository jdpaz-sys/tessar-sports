"use client";

import { usePathname } from "next/navigation";
import {
  type CSSProperties,
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  getPublicIntroClientSnapshot,
  getPublicIntroServerSnapshot,
  persistPublicIntroConsumed,
  PUBLIC_INTRO_PREHYDRATION_SCRIPT,
  PUBLIC_INTRO_VIDEO_SRC,
  subscribePublicIntroSession,
} from "./publicIntroSession";

type ExitMode = "natural" | "fast";

const STARTUP_TIMEOUT_MS = 2800;
const MAX_INTRO_DURATION_MS = 8500;
const NATURAL_EXIT_MS = 480;
const FAST_EXIT_MS = 200;

// Neutralize the studio vignette to pure #FFFFFF in real time on GPU without
// re-encoding the H.264 stream, paired with a minimal outer-edge feather so
// there is zero gray halo or contour at any frame.
const VIDEO_STAGE_MASK_STYLE: CSSProperties = {
  maskImage:
    "linear-gradient(to right, transparent 0%, black 7%, black 93%, transparent 100%), linear-gradient(to bottom, transparent 0%, black 7%, black 93%, transparent 100%)",
  WebkitMaskImage:
    "linear-gradient(to right, transparent 0%, black 7%, black 93%, transparent 100%), linear-gradient(to bottom, transparent 0%, black 7%, black 93%, transparent 100%)",
  maskComposite: "intersect",
  WebkitMaskComposite: "source-in",
};

function enforceSilence(video: HTMLVideoElement): void {
  video.defaultMuted = true;
  video.muted = true;
  if (video.volume !== 0) {
    video.volume = 0;
  }
}

export function PublicAppIntro() {
  const pathname = usePathname();
  const eligibility = useSyncExternalStore(
    subscribePublicIntroSession,
    getPublicIntroClientSnapshot,
    getPublicIntroServerSnapshot
  );

  const [exitingMode, setExitingMode] = useState<ExitMode | null>(null);
  const [videoReady, setVideoReady] = useState(false);

  const overlayRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const skipButtonRef = useRef<HTMLButtonElement>(null);
  const closingRef = useRef(false);
  const hasStartedPlaybackRef = useRef(false);
  const entryPathnameRef = useRef<string | null>(null);
  const startupTimerRef = useRef<number | undefined>(undefined);
  const maxTimerRef = useRef<number | undefined>(undefined);
  const exitTimerRef = useRef<number | undefined>(undefined);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  const isPlaying = eligibility === "play" && exitingMode === null;
  const isExiting = exitingMode !== null;
  const isVisible = isPlaying || isExiting;

  const clearPlaybackTimers = useCallback(() => {
    window.clearTimeout(startupTimerRef.current);
    startupTimerRef.current = undefined;
    window.clearTimeout(maxTimerRef.current);
    maxTimerRef.current = undefined;
  }, []);

  const dismissImmediately = useCallback(() => {
    if (closingRef.current) return;
    closingRef.current = true;
    clearPlaybackTimers();
    window.clearTimeout(exitTimerRef.current);
    exitTimerRef.current = undefined;
    videoRef.current?.pause();
    persistPublicIntroConsumed(true);
  }, [clearPlaybackTimers]);

  const finishIntro = useCallback(
    (mode: ExitMode) => {
      if (closingRef.current) return;
      closingRef.current = true;
      clearPlaybackTimers();
      videoRef.current?.pause();

      setExitingMode(mode);
      persistPublicIntroConsumed(true);

      const duration = mode === "natural" ? NATURAL_EXIT_MS : FAST_EXIT_MS;
      window.clearTimeout(exitTimerRef.current);
      exitTimerRef.current = window.setTimeout(() => {
        exitTimerRef.current = undefined;
        setExitingMode(null);
      }, duration);
    },
    [clearPlaybackTimers]
  );

  // Mark as consumed when skipped automatically for reduced motion or Save-Data.
  useEffect(() => {
    if (
      eligibility === "skip-reduced-motion" ||
      eligibility === "skip-save-data"
    ) {
      persistPublicIntroConsumed(false);
    }
  }, [eligibility]);

  // Dismiss cleanly if route changes mid-intro (e.g., browser navigation).
  useEffect(() => {
    if (!isPlaying) return;
    if (entryPathnameRef.current === null) {
      entryPathnameRef.current = pathname;
      return;
    }
    if (entryPathnameRef.current !== pathname) {
      dismissImmediately();
    }
  }, [isPlaying, pathname, dismissImmediately]);

  // Lock background scroll and manage dialog keyboard accessibility while active.
  useEffect(() => {
    if (!isPlaying) return;

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    previousFocusRef.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    overlayRef.current?.focus({ preventScroll: true });

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        finishIntro("fast");
        return;
      }
      if (event.key === "Tab") {
        event.preventDefault();
        skipButtonRef.current?.focus();
      }
    };

    window.addEventListener("keydown", handleKeyDown);

    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = prevOverflow;
      const previous = previousFocusRef.current;
      if (previous && previous.isConnected && previous !== document.body) {
        previous.focus({ preventScroll: true });
      }
    };
  }, [isPlaying, finishIntro]);

  // Drive strictly muted playback with independent startup and ceiling safeguards.
  useEffect(() => {
    if (!isPlaying) return;

    let cancelled = false;
    const video = videoRef.current;

    startupTimerRef.current = window.setTimeout(() => {
      if (!cancelled && !hasStartedPlaybackRef.current) {
        finishIntro("fast");
      }
    }, STARTUP_TIMEOUT_MS);

    maxTimerRef.current = window.setTimeout(() => {
      if (!cancelled) {
        finishIntro("natural");
      }
    }, MAX_INTRO_DURATION_MS);

    if (video) {
      enforceSilence(video);

      if (video.ended) {
        const endTimer = window.setTimeout(() => {
          if (!cancelled) finishIntro("natural");
        }, 0);
        return () => {
          cancelled = true;
          window.clearTimeout(endTimer);
          clearPlaybackTimers();
        };
      }

      const playPromise = video.play();
      if (playPromise !== undefined) {
        playPromise.then(
          () => {
            if (cancelled) return;
            hasStartedPlaybackRef.current = true;
            window.clearTimeout(startupTimerRef.current);
            startupTimerRef.current = undefined;
            if (video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
              setVideoReady(true);
            }
          },
          (err: unknown) => {
            if (cancelled) return;
            if (
              err instanceof DOMException &&
              err.name === "AbortError" &&
              closingRef.current
            ) {
              return;
            }
            finishIntro("fast");
          }
        );
      }
    } else {
      const missingTimer = window.setTimeout(() => {
        if (!cancelled) finishIntro("fast");
      }, 0);
      return () => {
        cancelled = true;
        window.clearTimeout(missingTimer);
        clearPlaybackTimers();
      };
    }

    return () => {
      cancelled = true;
      clearPlaybackTimers();
      video.pause();
    };
  }, [isPlaying, finishIntro, clearPlaybackTimers]);

  // Final cleanup on unmount (e.g., user backs out to landing mid-intro).
  useEffect(() => {
    return () => {
      window.clearTimeout(startupTimerRef.current);
      window.clearTimeout(maxTimerRef.current);
      window.clearTimeout(exitTimerRef.current);
      if (hasStartedPlaybackRef.current && !closingRef.current) {
        persistPublicIntroConsumed(false);
      }
    };
  }, []);

  if (eligibility === "pending") {
    return (
      <>
        <script
          className="peer"
          suppressHydrationWarning
          dangerouslySetInnerHTML={{
            __html: PUBLIC_INTRO_PREHYDRATION_SCRIPT,
          }}
        />
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-[100] hidden bg-[#FFFFFF] peer-data-[cover=true]:block"
        />
      </>
    );
  }

  if (!isVisible) {
    return null;
  }

  const exitTransitionClass =
    exitingMode === "fast"
      ? "pointer-events-none opacity-0 duration-200 ease-out"
      : exitingMode === "natural"
        ? "pointer-events-none opacity-0 duration-[480ms] ease-[cubic-bezier(0.22,1,0.36,1)]"
        : "opacity-100 duration-200 ease-out";

  return (
    <div
      ref={overlayRef}
      role="dialog"
      aria-modal="true"
      aria-label="Introducción de Tessar Sports"
      tabIndex={-1}
      data-tessar-intro={isExiting ? "exiting" : "playing"}
      className={`fixed inset-0 z-[100] flex items-center justify-center overflow-hidden overscroll-none bg-[#FFFFFF] touch-none select-none transition-opacity outline-none ${exitTransitionClass}`}
    >
      <div
        style={VIDEO_STAGE_MASK_STYLE}
        className="relative flex aspect-video w-[min(92vw,56rem,calc(62dvh*16/9))] items-center justify-center"
      >
        <video
          ref={videoRef}
          src={PUBLIC_INTRO_VIDEO_SRC}
          muted
          playsInline
          autoPlay
          controls={false}
          preload="auto"
          disablePictureInPicture
          disableRemotePlayback
          aria-hidden="true"
          tabIndex={-1}
          onLoadedData={(event) => {
            enforceSilence(event.currentTarget);
            setVideoReady(true);
          }}
          onPlaying={(event) => {
            enforceSilence(event.currentTarget);
            hasStartedPlaybackRef.current = true;
            window.clearTimeout(startupTimerRef.current);
            startupTimerRef.current = undefined;
            setVideoReady(true);
          }}
          onVolumeChange={(event) => {
            enforceSilence(event.currentTarget);
          }}
          onEnded={() => finishIntro("natural")}
          onError={() => finishIntro("fast")}
          className={`h-full w-full object-contain contrast-[1.17] brightness-[1.095] transition-opacity duration-200 ease-out ${
            videoReady ? "opacity-100" : "opacity-0"
          }`}
        />
      </div>

      <button
        ref={skipButtonRef}
        type="button"
        onClick={() => finishIntro("fast")}
        className="fixed top-[max(1.25rem,env(safe-area-inset-top))] right-[max(1.25rem,env(safe-area-inset-right))] z-10 inline-flex min-h-11 cursor-pointer items-center justify-center rounded-full border border-[#0B2239]/14 bg-white/88 px-4 text-xs font-semibold tracking-tight text-[#0B2239]/80 shadow-xs backdrop-blur-xs transition-[background-color,border-color,color,transform] duration-150 ease-out hover:border-[#0B2239]/30 hover:bg-white hover:text-[#0B2239] active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#124696] sm:top-7 sm:right-7 sm:px-5 sm:text-sm"
      >
        Saltar intro
      </button>
    </div>
  );
}
