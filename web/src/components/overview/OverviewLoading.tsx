const CARD = "rounded-lg border border-[rgba(23,23,23,0.10)] bg-surface";
const SK_BARS = [40, 72, 96, 120, 88, 132, 110, 124, 100, 64];

/** Skeleton shown while the overview loads (route Suspense fallback, or `?view=loading`). */
export function OverviewLoading() {
  return (
    <div role="status" aria-live="polite" aria-label="Loading overview" className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-[1_1_320px] flex-col gap-2.5">
          <div className="sk h-[28px] w-[200px]" />
          <div className="sk h-3 w-[320px] max-w-full" />
        </div>
        <div className="flex gap-3">
          <div className="sk h-11 w-[190px] rounded-lg" />
        </div>
      </div>
      <div className="grid grid-cols-4 gap-4 max-[960px]:grid-cols-2 max-[520px]:grid-cols-1">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className={`${CARD} flex flex-col gap-2.5 p-4`}>
            <div className="sk h-3 w-3/5" />
            <div className="sk h-[28px] w-12" />
            <div className="sk h-3 w-4/5" />
          </div>
        ))}
      </div>
      <div className="flex flex-wrap items-start gap-6">
        <div className={`${CARD} flex min-w-0 flex-[999_1_560px] flex-col gap-3.5 px-5 py-4`}>
          <div className="sk h-4 w-[120px]" />
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i} className="flex h-9 items-center gap-3">
              <div className="sk size-5 rounded-lg" />
              <div className="flex flex-1 flex-col gap-1.5">
                <div className="sk h-3 w-[45%]" />
                <div className="sk h-2.5 w-[30%]" />
              </div>
              <div className="sk h-[14px] w-24" />
            </div>
          ))}
        </div>
        <div className={`${CARD} flex min-w-0 flex-[1_1_400px] flex-col gap-3.5 px-5 py-4`}>
          <div className="sk h-4 w-[160px]" />
          <div className="flex h-[160px] items-end gap-3.5">
            {SK_BARS.map((h, i) => (
              <div key={i} className="sk flex-1" style={{ height: h }} />
            ))}
          </div>
          <div className="sk h-3 w-[70%]" />
        </div>
      </div>
      <span className="absolute size-px overflow-hidden [clip:rect(0_0_0_0)]">Loading the overview</span>
    </div>
  );
}
