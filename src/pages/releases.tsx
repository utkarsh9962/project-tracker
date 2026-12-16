import { useState } from "react";
import { Link } from "react-router";
import * as api from "@/lib/api";
import { formatDate, humanize, today } from "@/lib/format";
import { releaseDate, releaseFor, releaseKind, releasePlatform } from "@/lib/releases";
import { ticketType } from "@/lib/types";
import { Load } from "@/components/query";
import { Slicer, SlicerBar, useFilters } from "@/components/slicers";
import { Badge, cx, Empty, PageHeader, useTitle } from "@/components/ui";

// Release management: every RM ticket, its date (read from the title), and the tickets going out in it,
// linked the same way as in Jira. Upcoming releases come first, soonest at the top.

const SHOWN = 8;
const TYPE_ORDER = ["ZST", "WP", "NET", "MOB", "CCMS", "CMS"];
const typeRank = (t: string) => (TYPE_ORDER.indexOf(t) === -1 ? TYPE_ORDER.length : TYPE_ORDER.indexOf(t));
// "NET/ WEB", "NET & iOS" → ["NET", "WEB"], ["NET", "IOS"]
const platformsOf = (p: string | null) => (p ? p.split(/[/&,]/).map((x) => x.trim().toUpperCase()).filter(Boolean) : []);
const statusLabel = (t: Pick<api.Release["release"], "status" | "notes">) => (api.isOpenTicket(t) ? (api.jiraStatus(t) ?? humanize(t.status)) : humanize(t.status));

export function Releases() {
  useTitle("Releases");
  const filters = useFilters();
  const view = filters.get("view") === "past" ? "past" : "upcoming";
  const platform = filters.get("platform");
  const now = today();
  return (
    <>
      <PageHeader title="Releases" subtitle="RM release tickets from Jira, with the date from each title and the work going out in it." />
      <Load queryKey={["releases"]} fn={api.listReleases} rows={5}>
        {(all) => {
          if (all.length === 0)
            return (
              <Empty>
                No release (RM) tickets yet. Import the releases file from Jira on{" "}
                <Link to="/import" className="underline">
                  Import from Jira
                </Link>
                .
              </Empty>
            );
          const dated = all.map((r) => ({ ...r, date: releaseDate(r.release.title), platform: releasePlatform(r.release.title) }));
          const upcoming = dated
            .filter((r) => (r.date ? r.date >= now : api.isOpenTicket(r.release)))
            .sort((a, b) => (a.date ?? "9999").localeCompare(b.date ?? "9999") || a.release.key.localeCompare(b.release.key));
          const past = dated.filter((r) => r.date && r.date < now).sort((a, b) => b.date!.localeCompare(a.date!) || b.release.key.localeCompare(a.release.key));
          const platforms = [...new Set(dated.flatMap((r) => platformsOf(r.platform)))].sort();
          const list = (view === "past" ? past : upcoming).filter((r) => !platform || platformsOf(r.platform).includes(platform));
          const nextWeek = upcoming.filter((r) => r.date && r.date <= addDaysIso(now, 7)).length;
          return (
            <>
              <div role="tablist" aria-label="Which releases" className="mb-4 inline-flex gap-1 rounded-full border border-line/80 bg-surface p-1 shadow-xs">
                {(["upcoming", "past"] as const).map((v) => (
                  <button
                    key={v}
                    type="button"
                    role="tab"
                    aria-selected={view === v}
                    onClick={() => filters.set("view", v === "upcoming" ? "" : v)}
                    className={cx("inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-sm font-medium transition", view === v ? "bg-accent text-white shadow-sm" : "text-muted hover:text-fg")}
                  >
                    {v === "upcoming" ? "Upcoming" : "Past"}
                    <span className={cx("rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums", view === v ? "bg-white/20" : "bg-hover text-fg")}>{v === "upcoming" ? upcoming.length : past.length}</span>
                  </button>
                ))}
              </div>
              {view === "upcoming" && nextWeek > 0 && <p className="mb-3 text-sm text-muted">{nextWeek} going out in the next 7 days.</p>}
              <SlicerBar active={Boolean(platform)} onClear={() => filters.clear(["platform"])}>
                <Slicer label="Platform" value={platform} options={platforms.map((p) => ({ value: p, label: p }))} onChange={(v) => filters.set("platform", v)} />
              </SlicerBar>
              {list.length === 0 ? (
                <Empty>{view === "past" ? "No past releases match." : "No upcoming releases match."}</Empty>
              ) : (
                <ul className="stagger space-y-3">
                  {list.map((r) => (
                    <ReleaseCard key={r.release.id} r={r} now={now} />
                  ))}
                </ul>
              )}
            </>
          );
        }}
      </Load>
    </>
  );
}

function addDaysIso(date: string, days: number) {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function when(date: string, now: string) {
  if (date === now) return "Today";
  const days = Math.round((Date.parse(`${date}T00:00:00Z`) - Date.parse(`${now}T00:00:00Z`)) / 86_400_000);
  if (days === 1) return "Tomorrow";
  return days > 0 ? `In ${days} days` : `${-days} days ago`;
}

function ReleaseCard({ r, now }: { r: api.Release & { date: string | null; platform: string | null }; now: string }) {
  const [all, setAll] = useState(false);
  const { release: rm, items, date, platform } = r;
  const sorted = [...items].sort((a, b) => typeRank(ticketType(a.key)) - typeRank(ticketType(b.key)) || a.key.localeCompare(b.key, undefined, { numeric: true }));
  const byType = new Map<string, number>();
  for (const i of items) byType.set(ticketType(i.key), (byType.get(ticketType(i.key)) ?? 0) + 1);
  const shown = all ? sorted : sorted.slice(0, SHOWN);
  const site = rm.url?.match(/^(https:\/\/[^/]+)\/browse\//)?.[1] ?? null;
  const soon = date && date >= now && date <= addDaysIso(now, 7);
  const d = date ? new Date(`${date}T00:00:00Z`) : null;
  return (
    <li className="flex gap-4 rounded-2xl border border-line/80 bg-surface p-4 shadow-xs sm:p-5">
      <div className={cx("flex w-16 shrink-0 flex-col items-center justify-center self-start rounded-xl py-2 text-center", soon ? "bg-amber-50 text-amber-800" : "bg-hover text-fg")}>
        {d ? (
          <>
            <span className="text-xs uppercase">{d.toLocaleDateString("en-GB", { month: "short", timeZone: "UTC" })}</span>
            <span className="text-2xl leading-tight font-semibold tabular-nums">{d.getUTCDate()}</span>
            <span className="text-[11px] text-muted">{d.toLocaleDateString("en-GB", { weekday: "short", timeZone: "UTC" })}</span>
          </>
        ) : (
          <span className="px-1 text-xs text-muted">No date</span>
        )}
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <Link to={`/tickets/${rm.id}`} className="font-medium hover:underline">
            {releaseFor(rm.title) ?? rm.title}
          </Link>
          {platform && <span className="rounded-full bg-hover px-2 py-0.5 text-xs font-medium">{platform}</span>}
          <Badge value={rm.status} label={statusLabel(rm)} />
        </div>
        <div className="mt-0.5 text-sm text-muted">
          {[releaseKind(rm.title), date && `${formatDate(date)} · ${when(date, now)}`].filter(Boolean).join(" · ")}
          {" · "}
          {site ? (
            <a href={`${site}/browse/${rm.key}`} target="_blank" rel="noreferrer" className="font-mono text-xs hover:underline">
              {rm.key} ↗
            </a>
          ) : (
            <span className="font-mono text-xs">{rm.key}</span>
          )}
        </div>
        {items.length === 0 ? (
          <p className="mt-3 text-sm text-muted">No tickets linked yet.</p>
        ) : (
          <>
            <div className="mt-3 flex flex-wrap items-center gap-1.5 text-xs text-muted">
              <span className="font-medium text-fg">
                {items.length} ticket{items.length === 1 ? "" : "s"}
              </span>
              {[...byType].sort((a, b) => typeRank(a[0]) - typeRank(b[0])).map(([t, n]) => (
                <span key={t} className="rounded-full bg-hover px-2 py-0.5">
                  {t} {n}
                </span>
              ))}
            </div>
            <ul className="mt-2 divide-y divide-line/70">
              {shown.map((i) => (
                <li key={i.key} className="flex flex-wrap items-center gap-x-3 gap-y-0.5 py-1.5">
                  <span className="w-24 shrink-0 font-mono text-xs">{i.key}</span>
                  {i.ticket ? (
                    <Link to={`/tickets/${i.ticket.id}`} className="min-w-0 flex-1 basis-48 truncate text-sm hover:underline">
                      {i.ticket.title}
                    </Link>
                  ) : site ? (
                    <a href={`${site}/browse/${i.key}`} target="_blank" rel="noreferrer" className="min-w-0 flex-1 basis-48 truncate text-sm text-muted hover:underline">
                      Not in the tracker yet · open in Jira ↗
                    </a>
                  ) : (
                    <span className="min-w-0 flex-1 basis-48 truncate text-sm text-muted">Not in the tracker yet</span>
                  )}
                  {i.people.length > 0 && <span className="max-w-48 truncate text-xs text-muted">{i.people.join(", ")}</span>}
                  {i.ticket && <Badge value={i.ticket.status} label={statusLabel(i.ticket)} />}
                </li>
              ))}
            </ul>
            {items.length > SHOWN && (
              <button type="button" onClick={() => setAll(!all)} className="mt-1 text-xs text-accent hover:underline">
                {all ? "Show fewer" : `Show all ${items.length}`}
              </button>
            )}
          </>
        )}
      </div>
    </li>
  );
}
