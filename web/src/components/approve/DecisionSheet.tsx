import type { SheetSpec } from "@/data/approve";
import motion from "./motion.module.css";
import { BTN_BLUE, BTN_RED, Icon } from "./parts";

type Props = {
  sheet: SheetSpec;
  text: string;
  tried: boolean;
  onText: (v: string) => void;
  onClose: () => void;
  onSubmit: () => void;
};

/** Bottom sheet asking for a reason (release anyway / keep blocked / ask Saif). */
export function DecisionSheet({ sheet, text, tried, onText, onClose, onSubmit }: Props) {
  const len = text.trim().length;
  const bad = tried && len < 10;
  const help = bad
    ? len === 0
      ? "Write a reason first. It is required for the audit log."
      : `A bit more, please: at least 10 characters (${len} now).`
    : len
      ? `${len} characters`
      : "At least 10 characters. Saif and the audit log see this.";

  return (
    <div
      className="absolute inset-0 z-10 flex flex-col justify-end"
      onKeyDown={(e) => {
        if (e.key === "Escape") onClose();
      }}
    >
      <button
        className={`${motion.fade} absolute inset-0 cursor-default border-0 bg-[rgba(23,23,23,0.48)]`}
        onClick={onClose}
        aria-label="Close"
        tabIndex={-1}
      />
      <form
        className={`${motion.sheet} relative flex flex-col gap-3 rounded-t-2xl bg-surface px-4 pt-2 pb-5`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="sheet-h"
        onSubmit={(e) => {
          e.preventDefault();
          onSubmit();
        }}
      >
        <span aria-hidden="true" className="mb-1 h-1 w-9 self-center rounded-lg bg-[#d4d4d4]" />
        <div className="flex items-start justify-between gap-2">
          <h2 id="sheet-h" className="m-0 mt-2 text-lg leading-[1.3] font-medium text-ink">
            {sheet.title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cancel and close"
            className="inline-flex size-11 flex-none items-center justify-center rounded-lg border-0 bg-hover text-body"
          >
            <Icon size={20} strokeWidth={1.5}>
              <path d="M6 6l12 12M18 6L6 18" />
            </Icon>
          </button>
        </div>
        <p className="m-0 text-sm text-body">{sheet.body}</p>
        {sheet.warn && <p className="m-0 bg-stop-bg px-3 py-2.5 text-sm text-[#8F1D22]">{sheet.warnText}</p>}
        <div>
          <label htmlFor="why" className="mb-1 block text-sm font-medium text-ink">
            {sheet.label}
          </label>
          <textarea
            id="why"
            rows={3}
            value={text}
            onChange={(e) => onText(e.target.value)}
            placeholder={sheet.placeholder}
            aria-invalid={bad}
            aria-describedby="why-help"
            className={`box-border min-h-24 w-full resize-none rounded-lg border bg-surface px-3 py-2.5 text-base leading-[1.4] text-ink ${
              bad ? "border-stop" : "border-[#d4d4d4]"
            }`}
          />
          <p id="why-help" className={`num m-0 mt-1 text-[13px] ${bad ? "text-stop" : "text-muted"}`}>
            {help}
          </p>
        </div>
        <button type="submit" className={sheet.red ? BTN_RED : BTN_BLUE}>
          {sheet.submit}
        </button>
      </form>
    </div>
  );
}
