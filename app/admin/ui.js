export function Flash({ sp }) {
  if (sp?.ok) return <div className="flash ok" role="status">{sp.ok}</div>;
  if (sp?.err) return <div className="flash err" role="alert">{sp.err}</div>;
  return null;
}
export const DAYS = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];
export function ScopeSelect({ options, name = "scope", value }) {
  const groups = [...new Set(options.map((o) => o.group))];
  return (
    <select name={name} defaultValue={value} required>
      {groups.map((g) => (
        <optgroup key={g} label={g}>
          {options.filter((o) => o.group === g).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </optgroup>
      ))}
    </select>
  );
}
const ymd = (d) => (d instanceof Date ? d.toISOString() : String(d)).slice(0, 10);
export const fmtDate = (d) => new Date(`${ymd(d)}T00:00:00Z`).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
export const todayWIB = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(new Date());
