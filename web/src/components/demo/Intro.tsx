"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";

/**
 * The opening film. With `?intro` in the URL, a full-screen layer covers the app: a Start button, then the
 * 20-second film (motion-studio/oculai-invoice). The film ends on the live Inbox itself (shot from the app at
 * 1512×851), so once it has docked the paper fades away and the film slides to the top of the screen, lined up
 * with the real Inbox loaded underneath; at the end the film fades and only the app is left.
 * Skip (or Esc) jumps straight to that hand-off. Afterwards `?intro` is dropped and the app is used as normal.
 */

const SRC = "/intro/oculai-invoice.mp4";
/* No poster: the film's first frame is the blank paper, so until playback starts the screen shows that
   (the old poster, a frame from 13.9 s, sat on screen for the seconds play() took to begin). */
/** Film time (s) by which the Inbox fills the frame and the camera has settled. */
const DOCKED_AT = 18;
const LEAVE_MS = 900;

type Phase = "ready" | "playing" | "leaving" | "done";

export function Intro() {
  const params = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();
  const wanted = params.has("intro");
  const [phase, setPhase] = useState<Phase>("ready");
  const [docked, setDocked] = useState(false);
  const video = useRef<HTMLVideoElement>(null);

  const start = useCallback(async () => {
    const v = video.current;
    if (!v) return;
    setPhase("playing");
    setDocked(false);
    v.currentTime = 0;
    v.muted = true;
    await v.play().catch(() => setPhase("leaving"));
  }, []);

  const leave = useCallback(() => setPhase((p) => (p === "leaving" || p === "done" ? p : "leaving")), []);

  // Leaving: let the fade run, then remove the layer and drop `?intro` from the URL.
  useEffect(() => {
    if (phase !== "leaving") return;
    video.current?.pause();
    const id = window.setTimeout(() => {
      setPhase("done");
      const rest = new URLSearchParams(params.toString());
      rest.delete("intro");
      const q = rest.toString();
      router.replace(q ? `${pathname}?${q}` : pathname, { scroll: false });
    }, LEAVE_MS);
    return () => window.clearTimeout(id);
  }, [phase, params, pathname, router]);

  // While the layer is up it owns the keyboard: Enter/Space start, Esc skips, and nothing reaches the app.
  useEffect(() => {
    if (!wanted || phase === "done") return;
    const on = (e: KeyboardEvent) => {
      e.stopImmediatePropagation();
      if (phase === "ready" && (e.key === "Enter" || e.key === " ")) {
        e.preventDefault();
        void start();
      } else if (e.key === "Escape") {
        leave();
      }
    };
    window.addEventListener("keydown", on, true);
    return () => window.removeEventListener("keydown", on, true);
  }, [wanted, phase, start, leave]);

  // Coming back to `?intro` (e.g. the browser's back button) shows the Start screen again.
  const [wasWanted, setWasWanted] = useState(wanted);
  if (wanted !== wasWanted) {
    setWasWanted(wanted);
    if (wanted) setPhase("ready");
  }

  if (!wanted || phase === "done") return null;

  return (
    <div className={`intro intro-${phase}${docked ? " intro-docked" : ""}`} role="dialog" aria-modal="true" aria-label="Oculai introduction">
      <style>{CSS}</style>
      <video
        ref={video}
        className="intro-film"
        src={SRC}
        preload="auto"
        muted
        playsInline
        onEnded={leave}
        onTimeUpdate={(e) => {
          if (!docked && e.currentTarget.currentTime >= DOCKED_AT) setDocked(true);
        }}
      />
      {phase === "ready" && (
        <div className="intro-start">
          <div className="intro-mark" aria-hidden="true">
            <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#ffffff" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
              <path d="M5 22h14" />
              <path d="M19.27 13.73A2.5 2.5 0 0 0 17.5 13h-11A2.5 2.5 0 0 0 4 15.5V17a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-1.5c0-.66-.26-1.3-.73-1.77Z" />
              <path d="M14 13V8.5C14 7 15 7 15 5a3 3 0 0 0-3-3c-1.66 0-3 1-3 3s1 2 1 3.5V13" />
            </svg>
          </div>
          <h1>Oculai</h1>
          <p>Every invoice read, checked and decided, on your own hardware.</p>
          <button type="button" className="intro-go" onClick={() => void start()} autoFocus>
            <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
              <path d="M8 5.5v13l10.5-6.5z" />
            </svg>
            Start
          </button>
        </div>
      )}
      {phase === "playing" && (
        <button type="button" className="intro-skip" onClick={leave}>
          Skip <kbd>Esc</kbd>
        </button>
      )}
    </div>
  );
}

const CSS = `
.intro { position: fixed; inset: 0; z-index: 200; overflow: hidden;
  transition: opacity ${LEAVE_MS}ms cubic-bezier(.4,0,.2,1); }
/* The film's own paper: its top edge is a shade lighter than its bottom edge. It fades once the film
   has docked, so the real Inbox shows around the film's own picture of it. */
.intro::before { content: ""; position: absolute; inset: 0; background: linear-gradient(#e3e2d8, #dbd9cf);
  transition: opacity 700ms cubic-bezier(.4,0,.2,1); }
.intro-docked::before, .intro-leaving::before { opacity: 0; }
/* The film keeps its 16:9 box, as large as the screen allows, and the edges that meet empty
   space fade into the paper, so a screen of another shape shows no bars. */
.intro-film { position: absolute; inset: 0; margin: auto; display: block; object-fit: cover;
  --fh: min(100vh, calc(100vw * 9 / 16));
  width: min(100vw, calc(100vh * 16 / 9)); height: var(--fh);
  -webkit-mask-image: linear-gradient(to bottom, transparent, #000 12%, #000 88%, transparent);
  mask-image: linear-gradient(to bottom, transparent, #000 12%, #000 88%, transparent);
  transition: transform 700ms cubic-bezier(.4,0,.2,1); }
@media (min-aspect-ratio: 16/9) {
  .intro-film { -webkit-mask-image: linear-gradient(to right, transparent, #000 4%, #000 96%, transparent);
    mask-image: linear-gradient(to right, transparent, #000 4%, #000 96%, transparent); }
}
@media (aspect-ratio: 16/9) { .intro-film { -webkit-mask-image: none; mask-image: none; } }
.intro-leaving { opacity: 0; pointer-events: none; }
/* Docked: the film's last frame is the Inbox laid out from the top, so the film moves up to the top too. */
.intro-docked .intro-film { transform: translateY(calc((var(--fh) - 100vh) / 2)); }

.intro-start { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center;
  gap: 14px; background: rgba(236,233,227,.72); backdrop-filter: blur(6px); text-align: center; color: #171717;
  animation: intro-in 500ms cubic-bezier(.2,.7,.2,1) both; }
.intro-mark { width: 52px; height: 52px; border-radius: 12px; background: #171717; display: grid; place-items: center; margin-bottom: 6px; }
.intro-start h1 { margin: 0; font-size: 40px; font-weight: 600; letter-spacing: -.02em; }
.intro-start p { margin: 0 0 18px; font-size: 17px; color: #525252; }
.intro-go { display: inline-flex; align-items: center; gap: 10px; height: 52px; padding: 0 28px 0 22px; border-radius: 999px;
  background: #171717; color: #fff; font-size: 17px; font-weight: 500; border: 0; cursor: pointer;
  box-shadow: 0 10px 30px rgba(23,23,23,.18); transition: transform 150ms, box-shadow 150ms; }
.intro-go:hover { transform: translateY(-1px); box-shadow: 0 14px 34px rgba(23,23,23,.24); }
.intro-go:focus-visible { outline: 2px solid #171717; outline-offset: 4px; }

.intro-skip { position: absolute; right: 24px; bottom: 24px; display: inline-flex; align-items: center; gap: 8px; height: 34px;
  padding: 0 12px; border-radius: 8px; border: 1px solid rgba(23,23,23,.12); background: rgba(255,255,255,.7);
  color: #404040; font-size: 13px; cursor: pointer; opacity: .55; transition: opacity 150ms; backdrop-filter: blur(4px); }
.intro-skip:hover { opacity: 1; }
.intro-skip kbd { font-family: var(--font-plex-mono), monospace; font-size: 11px; padding: 1px 5px; border-radius: 4px; background: #f4f4f5; }

@keyframes intro-in { from { opacity: 0; } to { opacity: 1; } }
@media (prefers-reduced-motion: reduce) { .intro, .intro::before, .intro-film { transition-duration: 1ms; } }
`;
