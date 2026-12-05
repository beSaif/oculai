"use client";

import { useEffect, useState } from "react";

/** Whether the assistant has a real model behind it. null while not known yet. */
export type ModelStatus = { live: boolean; model: string | null } | null;

let cached: Promise<ModelStatus> | null = null;
const load = () =>
  (cached ??= fetch("/api/model", { cache: "no-store" })
    .then((r) => (r.ok ? (r.json() as Promise<ModelStatus>) : { live: false, model: null }))
    .catch(() => ({ live: false, model: null })));

/** One request per page load, shared by every component that asks. */
export function useModelStatus(): ModelStatus {
  const [s, setS] = useState<ModelStatus>(null);
  useEffect(() => {
    let on = true;
    load().then((v) => on && setS(v));
    return () => {
      on = false;
    };
  }, []);
  return s;
}

/** Short model name for a pill: "swiss-ai/Apertus-v1.5-8B" → "Apertus-v1.5-8B". */
export const shortModel = (m: string | null) => (m ? (m.split("/").pop() ?? m) : "");
