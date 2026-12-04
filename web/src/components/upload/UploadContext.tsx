"use client";

import { createContext, useCallback, useContext, useState } from "react";
import type { ReactNode } from "react";
import { UploadDialog } from "./UploadDialog";

const OpenUpload = createContext<() => void>(() => {});

/** Opens the "Upload invoices" dialog from anywhere inside the app shell. */
export const useOpenUpload = () => useContext(OpenUpload);

/** Holds the upload dialog for every screen inside the app shell. */
export function UploadProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const show = useCallback(() => setOpen(true), []);
  const close = useCallback(() => setOpen(false), []);

  return (
    <OpenUpload.Provider value={show}>
      {children}
      {open && <UploadDialog onClose={close} />}
    </OpenUpload.Provider>
  );
}

/** A button that opens the upload dialog. Usable from server components. */
export function UploadButton({ className, children }: { className?: string; children: ReactNode }) {
  const openUpload = useOpenUpload();
  return (
    <button type="button" onClick={openUpload} className={className}>
      {children}
    </button>
  );
}
