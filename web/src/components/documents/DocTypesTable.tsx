import { DOC_TYPES, DOC_TYPES_TOTAL } from "@/data/documents";

const th = "px-3 py-2 text-xs leading-4 font-medium whitespace-nowrap text-muted border-b border-line";
const td = "px-3 py-2.5 align-top text-[13px] leading-[18px] text-body border-b border-[rgba(23,23,23,0.06)]";

export function DocTypesTable() {
  return (
    <section aria-labelledby="h-types" className="mb-5 rounded-lg border border-line bg-white px-5 pt-4 pb-2">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="h-types" className="m-0 text-base leading-6 font-medium text-ink">
          Document types this week
        </h2>
        <span className="text-xs text-muted">{DOC_TYPES_TOTAL} documents · type below 0.85 goes to a person</span>
      </div>
      <div className="overflow-x-auto">
        <table className="num w-full border-collapse">
          <thead>
            <tr>
              <th scope="col" className={`${th} text-left`}>Type</th>
              <th scope="col" className={`${th} text-left`}>Words it looks for</th>
              <th scope="col" className={`${th} text-right`}>This week</th>
              <th scope="col" className={`${th} text-left`}>What happens</th>
            </tr>
          </thead>
          <tbody>
            {DOC_TYPES.map((r) => (
              <tr key={r.type}>
                <td className={`${td} text-left`}>{r.type}</td>
                <td className={`${td} text-left`}>{r.words}</td>
                <td className={`${td} text-right`}>{r.thisWeek}</td>
                <td className={`${td} text-left`}>{r.action}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
