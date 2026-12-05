import { PERMS, ROLE_LABEL, type Role } from "@/data/settings";
import { PAD, type SectionProps } from "./RuleSections";
import { useT } from "@/lib/i18n";
import { PILL_S, SR, fmtN, parseNum } from "./ui";

const DIVIDER = "border-b border-[rgba(23,23,23,0.10)]";
const ROLE_SELECT = "min-h-9 rounded-none border border-line-strong bg-white px-2 text-[13px] text-ink disabled:cursor-not-allowed";
const ROLES = Object.keys(ROLE_LABEL) as Role[];

export function UsersSection({
  v,
  set,
  inviteEmail,
  inviteRole,
  inviteErr,
  inviteOk,
  setInviteEmail,
  setInviteRole,
  invite,
}: SectionProps & {
  inviteEmail: string;
  inviteRole: Role;
  inviteErr: boolean;
  /** Who was just added to the list, until the next change. */
  inviteOk: { name: string; role: Role } | null;
  setInviteEmail: (s: string) => void;
  setInviteRole: (r: Role) => void;
  invite: () => void;
}) {
  const t = useT();
  const ap = parseNum(v.approveAbove);
  const apText = isNaN(ap) ? "—" : "CHF " + fmtN(ap, 0);

  return (
    <div className={`${PAD} flex flex-col gap-5`}>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px] border-collapse text-[13px]">
          <thead>
            <tr className="text-left text-muted">
              <th scope="col" className={`${DIVIDER} py-2 pr-3 pl-0 font-medium`}>
                {t("Name")}
              </th>
              <th scope="col" className={`${DIVIDER} px-3 py-2 font-medium`}>
                {t("Role")}
              </th>
              <th scope="col" className={`${DIVIDER} px-3 py-2 font-medium`}>
                {t("Can release payments")}
              </th>
              <th scope="col" className={`${DIVIDER} py-2 pr-0 pl-3 font-medium`}>
                {t("Last active")}
              </th>
            </tr>
          </thead>
          <tbody>
            {v.users.map((u) => {
              const initials = u.name
                .split(" ")
                .map((p) => p[0])
                .join("")
                .slice(0, 2)
                .toUpperCase();
              const release =
                u.role === "lead" || u.role === "admin" ? t("Any amount") : u.role === "clerk" ? t("Up to {amount}", { amount: apText }) : t("No");
              return (
                <tr key={u.id}>
                  <td className={`${DIVIDER} py-2.5 pr-3 pl-0`}>
                    <div className="flex items-center gap-2.5">
                      <span
                        aria-hidden="true"
                        className="flex h-7 w-7 flex-none items-center justify-center rounded-[14px] bg-hover text-[11px] font-semibold text-ink"
                      >
                        {initials}
                      </span>
                      <span className="min-w-0">
                        <span className="block font-medium text-ink">
                          {u.name}
                          <span className="font-normal text-muted">{u.you ? " " + t("(you)") : ""}</span>
                        </span>
                        <span className="block text-muted">{u.email}</span>
                      </span>
                    </div>
                  </td>
                  <td className={`${DIVIDER} px-3 py-2.5`}>
                    <select
                      value={u.role}
                      onChange={(e) => {
                        const r = e.target.value as Role;
                        set(
                          "users",
                          v.users.map((x) => (x.id === u.id ? { ...x, role: r } : x)),
                        );
                      }}
                      aria-label={t("Role for {name}", { name: u.name })}
                      className={ROLE_SELECT}
                    >
                      {ROLES.map((r) => (
                        <option key={r} value={r}>
                          {t(ROLE_LABEL[r])}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className={`${DIVIDER} num px-3 py-2.5 text-body`}>{release}</td>
                  <td className={`${DIVIDER} num py-2.5 pr-0 pl-3 whitespace-nowrap text-muted`}>{t(u.last)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="flex flex-wrap items-end gap-x-3 gap-y-2">
        <div className="min-w-0 flex-[1_1_260px]">
          <label htmlFor="inv-email" className="mb-1 block font-medium text-ink">
            {t("Invite someone")}
          </label>
          <input
            id="inv-email"
            type="email"
            value={inviteEmail}
            onChange={(e) => setInviteEmail(e.target.value)}
            placeholder="name@yourcompany.ch"
            aria-invalid={inviteErr}
            aria-describedby="inv-msg"
            className={`box-border min-h-9 w-full rounded-none border px-3 text-[13px] text-ink ${
              inviteErr ? "border-stop" : "border-line-strong"
            }`}
          />
        </div>
        <div>
          <label htmlFor="inv-role" className={SR}>
            {t("Role for the invite")}
          </label>
          <select id="inv-role" value={inviteRole} onChange={(e) => setInviteRole(e.target.value as Role)} className={ROLE_SELECT}>
            {ROLES.map((r) => (
              <option key={r} value={r}>
                {t(ROLE_LABEL[r])}
              </option>
            ))}
          </select>
        </div>
        <button type="button" onClick={invite} className={`${PILL_S} px-4`}>
          {t("Add to list")}
        </button>
        <div id="inv-msg" role="status" className={`flex-[1_1_100%] text-[13px] ${inviteErr ? "text-stop" : "text-pay"}`}>
          {inviteErr
            ? t("Enter a work email address, for example {email}.", { email: "name@yourcompany.ch" })
            : inviteOk && t("{name} added as {role}. The invite is sent when you save.", { name: inviteOk.name, role: t(ROLE_LABEL[inviteOk.role]) })}
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[560px] border-collapse text-[13px]">
          <caption className="pb-2 text-left text-sm font-medium text-ink">{t("What each role can do")}</caption>
          <thead>
            <tr className="text-muted">
              <th scope="col" className={`${DIVIDER} py-2 pr-3 pl-0 text-left font-medium`}>
                {t("Action")}
              </th>
              {["AP clerk", "AP lead", "Auditor", "Admin"].map((h) => (
                <th key={h} scope="col" className={`${DIVIDER} p-2 font-medium`}>
                  {t(h)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {PERMS.map(([action, cells]) => (
              <tr key={action}>
                <th scope="row" className={`${DIVIDER} py-2 pr-3 pl-0 text-left font-normal text-body`}>
                  {t(action)}
                </th>
                {cells.map((yes, i) => (
                  <td key={i} className={`${DIVIDER} p-2 text-center`}>
                    {yes ? (
                      <svg role="img" aria-label={t("Allowed")} width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#166534" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className="inline">
                        <path d="M20 6 9 17l-5-5" />
                      </svg>
                    ) : (
                      <span className="text-muted">
                        <span aria-hidden="true">–</span>
                        <span className={SR}>{t("Not allowed")}</span>
                      </span>
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
