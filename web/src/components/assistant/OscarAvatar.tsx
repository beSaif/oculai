"use client";

import { useEffect } from "react";
import type { ChatState } from "./chat";

/** Oscar's rendered poses, in /public/oscar (built by docs/pitch/oscar-3d/pose_oscar.py). */
export type OscarPose = "rest" | "hello" | "think" | "search" | "talk" | "stamp" | "celebrate" | "worried";

const POSES: OscarPose[] = ["rest", "hello", "think", "search", "talk", "stamp", "celebrate", "worried"];

/** Which pose the chat state calls for. The first match wins. */
export function oscarPose(S: ChatState, thinking: boolean): OscarPose {
  const items = S.items;
  if (items.length === 0) return "hello";
  const last = items[items.length - 1];
  if (last.kind === "error") return "worried";
  if (items.some((x) => x.kind === "step" && x.running)) return "search";
  if (items.some((x) => x.kind === "assistant" && x.streaming)) return "talk";
  if (thinking) return "think";
  if (S.waiting === "proposal") return "stamp";
  if (S.waiting === "ask") return "think";

  // The outcome of the latest proposal holds until the user writes again.
  for (let i = items.length - 1; i >= 0; i--) {
    const x = items[i];
    if (x.kind === "user") break;
    if (x.kind === "proposal") {
      if (x.state === "approved") return "celebrate";
      if (x.state === "failed") return "worried";
      break;
    }
  }
  if (last.kind === "step" && !last.ok) return "worried";
  return "rest";
}

let preloaded = false;

/**
 * Oscar in a round badge, his head rising out of the top. Each pose change
 * remounts the image, which replays a short springy pop.
 */
export function OscarAvatar({ pose, size }: { pose: OscarPose; size: number }) {
  useEffect(() => {
    if (preloaded) return;
    preloaded = true;
    for (const p of POSES) new Image().src = `/oscar/${p}.webp`;
  }, []);

  const rise = Math.round(size * 0.4); // how far the head pokes above the badge
  return (
    <span aria-hidden="true" className="relative inline-block flex-none" style={{ width: size, height: size }}>
      <style>{`@keyframes oscar-pop{0%{transform:translateY(8%) scale(.9)}55%{transform:translateY(-3%) scale(1.04)}100%{transform:none}}`}</style>
      <span className="absolute inset-0 rounded-full bg-[#e9e3f3] shadow-[inset_0_-2px_4px_rgba(23,23,23,0.06)]" />
      {/* Square top, round bottom: the body is clipped by the badge, the head is not. */}
      <span
        className="absolute inset-x-0 bottom-0 overflow-hidden"
        style={{ top: -rise, borderBottomLeftRadius: size / 2, borderBottomRightRadius: size / 2 }}
      >
        <img
          key={pose}
          src={`/oscar/${pose}.webp`}
          alt=""
          draggable={false}
          className="absolute left-1/2 max-w-none animate-[oscar-pop_420ms_cubic-bezier(0.34,1.56,0.64,1)_both] select-none motion-reduce:animate-none"
          style={{ width: size * 1.8, top: -size * 0.16, marginLeft: -size * 0.9, transformOrigin: "50% 90%" }}
        />
      </span>
    </span>
  );
}
