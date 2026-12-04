import type { ReactNode } from "react";
import { DUP_DOC } from "@/data/compare";

function Hl({ children }: { children: ReactNode }) {
  return <span className="rounded-[2px] bg-[#fde68a] px-[2px] py-0">{children}</span>;
}

/** The printed Tipografia Ticino invoice, with an overlay (handwritten note or paid stamp). */
export function PaperInvoice({ overlay }: { overlay: ReactNode }) {
  const d = DUP_DOC;
  return (
    <div className="relative rounded-[4px] border border-[rgba(31,27,22,0.10)] bg-[#f8f7f3] px-[30px] py-7 font-['Palatino_Linotype',Palatino,Georgia,serif] text-[13px] leading-[19px] text-[#1f1b16] shadow-[0_8px_24px_rgba(0,0,0,0.06)]">
      {overlay}
      <div className="flex justify-between gap-3">
        <div>
          <div className="text-[16px] font-bold">
            <Hl>{d.vendor}</Hl>
          </div>
          <div>{d.address}</div>
        </div>
        <div className="text-right">
          <div className="text-[18px]">Fattura</div>
          <div>
            N. <Hl>{d.number}</Hl>
          </div>
          <div>
            Data <Hl>{d.date}</Hl>
          </div>
        </div>
      </div>
      <div className="mt-[18px] border-t-[1.5px] border-[#2a2926]">
        {d.lines.map(([label, amt]) => (
          <div key={label} className="flex justify-between border-b border-[rgba(31,27,22,0.10)] py-1.5">
            <span>{label}</span>
            <span>{amt}</span>
          </div>
        ))}
        <div className="flex justify-end gap-6 pt-2 font-bold">
          <span>Totale CHF</span>
          <Hl>{d.total}</Hl>
        </div>
      </div>
      <div className="mt-3.5 text-[12px]">
        IBAN <Hl>{d.iban}</Hl> · Ordine <Hl>{d.po}</Hl>
      </div>
    </div>
  );
}
