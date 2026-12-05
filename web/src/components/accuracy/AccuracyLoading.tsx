import { useT } from "@/lib/i18n";

const CARD = "rounded-lg border border-[rgba(23,23,23,0.10)] bg-white p-5 flex flex-col";

export function AccuracyLoading() {
  const t = useT();
  return (
    <div role="status" aria-label={t("Loading evaluation results")} className="flex flex-col gap-6">
      <div className="grid grid-cols-3 gap-4 max-[960px]:grid-cols-1">
        {[0, 1, 2].map((i) => (
          <div key={i} className={`${CARD} gap-3`}>
            <div className="sk h-3 w-1/2" />
            <div className="sk h-9 w-24" />
            <div className="sk h-3 w-4/5" />
          </div>
        ))}
      </div>
      <div className="flex flex-wrap gap-6">
        <div className={`${CARD} flex-[1_1_460px] gap-3`}>
          <div className="sk h-4 w-40" />
          <div className="grid grid-cols-2 gap-2">
            <div className="sk h-24" />
            <div className="sk h-24" />
            <div className="sk h-24" />
            <div className="sk h-24" />
          </div>
        </div>
        <div className={`${CARD} flex-[1_1_460px] gap-3`}>
          <div className="sk h-4 w-[200px]" />
          <div className="sk h-11 rounded-lg" />
          <div className="sk h-6" />
          <div className="sk h-3 w-[70%]" />
        </div>
      </div>
      <div className={`${CARD} gap-2.5`}>
        <div className="sk h-4 w-60" />
        {Array.from({ length: 8 }, (_, i) => (
          <div key={i} className="sk h-5" />
        ))}
      </div>
      <span className="absolute h-px w-px overflow-hidden [clip:rect(0_0_0_0)]">{t("Loading evaluation results")}</span>
    </div>
  );
}
