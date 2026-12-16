import { Link } from "react-router";
import * as api from "@/lib/api";
import { humanize } from "@/lib/format";
import { useFilters } from "./slicers";
import { TicketAgeCell, ticketAge } from "./ticket-age";
import { Badge, cx } from "./ui";

// The tickets on a person's page, as a table: Ticket · With them for · Priority · Status. Rows are grouped by
// status (in progress first, finished last), then by priority, then the longest-held first. Priority and Status
// each have a filter in their column header, and clicking a column name sorts by it. Filters and sort live in
// the address, so going back to the page keeps them.

const STATUS_ORDER: Record<string, number> = { in_progress: 0, waiting: 1, open: 2, resolved: 3, closed: 4 };
const PRIORITY_ORDER: Record<string, number> = { blocker: 0, critical: 1, high: 2, medium: 3, low: 4 };
type SortKey = "status" | "priority" | "age";

type Row = { t: api.PersonTicket & { client?: string | null }; label: string; age: number };

// What the Status column says: the Jira status where the import gave one ("In Review", "Ready for Testing"),
// otherwise the tracker's. Finished tickets always say Resolved or Closed.
const statusLabel = (t: api.PersonTicket) => (api.isOpenTicket(t) ? (api.jiraStatus(t) ?? humanize(t.status)) : humanize(t.status));

const byStatus = (a: Row, b: Row) => STATUS_ORDER[a.t.status] - STATUS_ORDER[b.t.status] || a.label.localeCompare(b.label);
const byPriority = (a: Row, b: Row) => PRIORITY_ORDER[a.t.priority] - PRIORITY_ORDER[b.t.priority];
const byAge = (a: Row, b: Row) => b.age - a.age;
const SORTS: Record<SortKey, (a: Row, b: Row) => number> = {
  status: (a, b) => byStatus(a, b) || byPriority(a, b) || byAge(a, b) || a.t.key.localeCompare(b.t.key),
  priority: (a, b) => byPriority(a, b) || byStatus(a, b) || byAge(a, b) || a.t.key.localeCompare(b.t.key),
  age: (a, b) => byAge(a, b) || byStatus(a, b) || byPriority(a, b) || a.t.key.localeCompare(b.t.key),
};

export function PersonTickets({ tickets }: { tickets: Row["t"][] }) {
  const filters = useFilters();
  const status = filters.get("status");
  const priority = filters.get("priority");
  const sort: SortKey = (["status", "priority", "age"] as const).find((s) => s === filters.get("sort")) ?? "status";

  const all: Row[] = tickets.map((t) => ({ t, label: statusLabel(t), age: ticketAge(t)?.days ?? -1 }));
  // Filter choices: only what this person has, in the table's own order, with how many of each.
  const count = (pick: (r: Row) => string) => {
    const m = new Map<string, number>();
    for (const r of all) m.set(pick(r), (m.get(pick(r)) ?? 0) + 1);
    return m;
  };
  const statusCounts = count((r) => r.label);
  const statusChoices = [...new Map([...all].sort(byStatus).map((r) => [r.label, r.label])).keys()];
  const priorityCounts = count((r) => r.t.priority);
  const priorityChoices = [...priorityCounts.keys()].sort((a, b) => PRIORITY_ORDER[a] - PRIORITY_ORDER[b]);

  const rows = all.filter((r) => (!status || r.label === status) && (!priority || r.t.priority === priority)).sort(SORTS[sort]);
  const filtering = Boolean(status || priority);

  return (
    <>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-line/70 pb-2 text-xs text-muted">
        <span className="min-w-0 flex-1 basis-40">
          {filtering ? (
            <>
              {rows.length} of {all.length} tickets ·{" "}
              <button type="button" className="text-accent hover:underline" onClick={() => filters.clear(["status", "priority"])}>
                Clear filters
              </button>
            </>
          ) : (
            "Ticket"
          )}
        </span>
        <SortButton label="With them for" on={sort === "age"} onClick={() => filters.set("sort", sort === "age" ? "" : "age")} className="w-28" />
        <div className="flex w-28 items-center justify-end gap-1">
          <SortButton label="Priority" on={sort === "priority"} onClick={() => filters.set("sort", sort === "priority" ? "" : "priority")} />
          <ColumnFilter label="Priority" value={priority} onChange={(v) => filters.set("priority", v)} choices={priorityChoices.map((p) => ({ value: p, label: humanize(p), n: priorityCounts.get(p)! }))} />
        </div>
        <div className="flex w-40 items-center justify-end gap-1">
          <SortButton label="Status" on={sort === "status"} onClick={() => filters.set("sort", "")} />
          <ColumnFilter label="Status" value={status} onChange={(v) => filters.set("status", v)} choices={statusChoices.map((s) => ({ value: s, label: s, n: statusCounts.get(s)! }))} />
        </div>
      </div>
      {rows.length === 0 ? (
        <p className="py-4 text-sm text-muted">No tickets match these filters.</p>
      ) : (
        <ul className="stagger divide-y divide-line/70">
          {rows.map(({ t, label }, i) => (
            <li key={t.id} className={cx("flex flex-wrap items-center gap-x-3 gap-y-1 py-2", sort === "status" && i > 0 && rows[i - 1].label !== label && "border-t-line")}>
              <Link to={`/tickets/${t.id}`} className="flex min-w-0 flex-1 basis-64 items-center gap-3 hover:opacity-80">
                <span className="w-24 shrink-0 font-mono text-xs">{t.key}</span>
                <span className="min-w-0">
                  <span className={api.isOpenTicket(t) ? "block truncate text-sm" : "block truncate text-sm text-muted line-through"}>{t.title}</span>
                  {t.client && <span className="block truncate text-xs text-muted">{t.client}</span>}
                  {(t.linked_keys?.length ?? 0) > 0 && (
                    <span title="Linked in Jira" className="block truncate font-mono text-xs text-muted">
                      ↔ {t.linked_keys!.join(" · ")}
                    </span>
                  )}
                </span>
              </Link>
              <TicketAgeCell ticket={t} open={api.isOpenTicket(t)} />
              <div className="flex w-28 justify-end">
                <Badge value={t.priority} />
              </div>
              <div className="flex w-40 justify-end">
                <Badge value={t.status} label={label} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function SortButton({ label, on, onClick, className }: { label: string; on: boolean; onClick: () => void; className?: string }) {
  return (
    <button type="button" onClick={onClick} title={`Sort by ${label.toLowerCase()}`} className={cx("text-left hover:text-fg", on && "font-medium text-fg", className)}>
      {label}
      {on && " ↓"}
    </button>
  );
}

// A small "All ▾" picker in a column header.
function ColumnFilter({ label, value, onChange, choices }: { label: string; value: string; onChange: (v: string) => void; choices: { value: string; label: string; n: number }[] }) {
  return (
    <select
      value={value}
      aria-label={`Filter by ${label.toLowerCase()}`}
      onChange={(e) => onChange(e.target.value)}
      className={cx(
        "max-w-24 cursor-pointer truncate rounded-full border px-1.5 py-0.5 text-xs outline-none transition",
        value ? "border-accent/50 bg-accent/10 font-medium text-accent-strong" : "border-line bg-surface text-muted hover:text-fg",
      )}
    >
      <option value="">All</option>
      {choices.map((c) => (
        <option key={c.value} value={c.value}>
          {c.label} ({c.n})
        </option>
      ))}
    </select>
  );
}
