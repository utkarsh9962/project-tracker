import type { jsPDF as JsPdf } from "jspdf";
import { groupByTeam, type WorkloadRow } from "./api";
import { formatDate, today } from "./format";
import type { Team } from "./types";

// The Workload page as a PDF: a summary page, then one page per team (continuing onto more pages when a team is
// long), drawn like the screen: each person's open tasks and tickets as a bar, the red overloaded line, their
// total and a badge. It shows exactly the people the page shows, with its filters applied.

type Level = "over" | "under" | "ok";
export type WorkloadPdf = {
  title: string;
  rows: WorkloadRow[];
  teams: Team[];
  limits: { over: number; under: number };
  levelFor: (load: number) => Level;
  // Lines describing the filters in use, e.g. "Team: OneApp", printed under the title.
  filters: string[];
  // Tickets waiting for QA, which aren't counted against anyone here.
  inTesting: number;
  showManaging?: boolean;
};

const C = {
  fg: [15, 23, 42],
  muted: [100, 116, 139],
  line: [228, 233, 241],
  hover: [241, 245, 250],
  tasks: [30, 111, 187], // --accent
  tickets: [30, 164, 229], // --brand-light
  red: [220, 38, 38],
  amber: [180, 83, 9],
} as const;
const BADGE: Record<Level, { label: string; fill: number[]; text: number[] }> = {
  over: { label: "Overloaded", fill: [254, 242, 242], text: [185, 28, 28] },
  under: { label: "Underloaded", fill: [255, 251, 235], text: [180, 83, 9] },
  ok: { label: "Balanced", fill: [236, 253, 245], text: [4, 120, 87] },
};

// A4 portrait, in millimetres.
const W = 210;
const H = 297;
const M = 14;
const ROW = 13.5;
const BAR_X = 74;
const BAR_W = 80;

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
const sortRows = (rows: WorkloadRow[]) => [...rows].sort((a, b) => b.load - a.load || a.person.name.localeCompare(b.person.name));

export async function exportWorkloadPdf(o: WorkloadPdf) {
  // Loaded only when a PDF is asked for, so it doesn't slow the page down.
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ unit: "mm", format: "a4", orientation: "portrait" });
  const color = (c: readonly number[]) => doc.setTextColor(c[0], c[1], c[2]);
  const fill = (c: readonly number[]) => doc.setFillColor(c[0], c[1], c[2]);
  const draw = (c: readonly number[]) => doc.setDrawColor(c[0], c[1], c[2]);
  const font = (size: number, style: "normal" | "bold" = "normal") => {
    doc.setFont("helvetica", style);
    doc.setFontSize(size);
  };
  // Cuts text to fit a width, ending in an ellipsis.
  const fit = (text: string, width: number) => {
    if (doc.getTextWidth(text) <= width) return text;
    let t = text;
    while (t.length > 1 && doc.getTextWidth(`${t}...`) > width) t = t.slice(0, -1);
    return `${t.trimEnd()}...`;
  };

  const groups = o.teams.length > 0 ? groupByTeam(o.teams, o.rows) : [{ team: null, rows: o.rows }];
  const named = (g: (typeof groups)[number]) => g.team?.name ?? (o.teams.length > 0 ? "Unassigned" : "Everyone");
  const max = Math.max(o.limits.over + 2, ...o.rows.map((r) => r.load));
  const levelOf = (r: WorkloadRow) => o.levelFor(r.load);
  const count = (rows: WorkloadRow[], l: Level) => rows.filter((r) => levelOf(r) === l).length;
  // Someone in two teams appears on both teams' pages but counts once in the totals.
  const people = [...new Map(o.rows.map((r) => [r.person.id, r])).values()];

  // ---------- Page 1: summary ----------
  font(20, "bold");
  color(C.fg);
  doc.text(o.title, M, M + 8);
  font(9.5);
  color(C.muted);
  doc.text(`${formatDate(today())} · Overloaded at ${o.limits.over} or more open items, underloaded at ${o.limits.under} or fewer`, M, M + 15);
  let y = M + 21;
  for (const f of o.filters) {
    doc.text(f, M, y);
    y += 5;
  }

  // Tiles, as at the top of the page.
  const tiles: [string, number, readonly number[]][] = [
    ["Overloaded", count(people, "over"), C.red],
    ["Underloaded", count(people, "under"), C.amber],
    ["Balanced", count(people, "ok"), [4, 120, 87]],
    ["Open items in total", people.reduce((n, r) => n + r.load, 0), C.fg],
  ];
  const tileW = (W - 2 * M - 3 * 4) / 4;
  y += 2;
  tiles.forEach(([label, value, tone], i) => {
    const x = M + i * (tileW + 4);
    draw(C.line);
    fill([255, 255, 255]);
    doc.roundedRect(x, y, tileW, 20, 3, 3, "FD");
    font(17, "bold");
    color(value > 0 ? tone : C.fg);
    doc.text(String(value), x + 4, y + 10);
    font(8);
    color(C.muted);
    doc.text(label, x + 4, y + 16);
  });
  y += 30;

  // One line per team.
  font(11, "bold");
  color(C.fg);
  doc.text(o.teams.length > 0 ? "By team" : "Everyone", M, y);
  y += 6;
  const cols = [M, M + 62, M + 84, M + 110, M + 136];
  font(8);
  color(C.muted);
  ["Team", "People", "Open items", "Overloaded", "Busiest"].forEach((h, i) => doc.text(h, cols[i], y));
  y += 2;
  draw(C.line);
  doc.line(M, y, W - M, y);
  for (const g of groups) {
    y += 6.5;
    const busiest = sortRows(g.rows)[0];
    const over = count(g.rows, "over");
    font(9.5, "bold");
    color(C.fg);
    doc.text(fit(named(g), 58), cols[0], y);
    font(9.5);
    doc.text(String(g.rows.length), cols[1], y);
    doc.text(String(g.rows.reduce((n, r) => n + r.load, 0)), cols[2], y);
    color(over > 0 ? C.red : C.fg);
    doc.text(String(over), cols[3], y);
    color(C.fg);
    if (busiest) doc.text(fit(`${busiest.person.name} (${busiest.load})`, W - M - cols[4]), cols[4], y);
    y += 2.5;
    doc.line(M, y, W - M, y);
  }

  y += 10;
  font(8.5);
  color(C.muted);
  const notes = [
    "Each bar shows a person's open tasks (dark blue) and open tickets (light blue); the number is the two added together.",
    `The red line marks where overloaded starts (${o.limits.over} open items).`,
    "Tickets outside ZST in Ready for Testing are with QA: shown as \"in testing\" but not counted in anyone's load.",
  ];
  if (o.inTesting > 0) notes.push(`${plural(o.inTesting, "ticket")} are waiting for QA right now.`);
  for (const n of notes) {
    for (const line of doc.splitTextToSize(n, W - 2 * M) as string[]) {
      doc.text(line, M, y);
      y += 4.5;
    }
  }

  // ---------- One page per team ----------
  for (const g of groups) {
    const rows = sortRows(g.rows);
    let i = 0;
    let part = 0;
    while (i < rows.length) {
      doc.addPage();
      y = teamHeader(doc, named(g), g.rows, part > 0);
      part++;
      while (i < rows.length && y + ROW <= H - M - 8) {
        drawRow(rows[i], y);
        y += ROW;
        i++;
      }
    }
  }

  // Page numbers last, once the total is known.
  const pages = doc.getNumberOfPages();
  for (let p = 1; p <= pages; p++) {
    doc.setPage(p);
    font(7.5);
    color(C.muted);
    doc.text(`Project Tracker · ${o.title} · ${formatDate(today())}`, M, H - 7);
    doc.text(`Page ${p} of ${pages}`, W - M, H - 7, { align: "right" });
  }
  doc.save(`${o.title} ${today()}.pdf`);

  function teamHeader(d: JsPdf, name: string, rows: WorkloadRow[], continued: boolean) {
    font(16, "bold");
    color(C.fg);
    d.text(continued ? `${name} (continued)` : name, M, M + 6);
    const over = count(rows, "over");
    font(9);
    color(C.muted);
    const summary = `${rows.length} ${rows.length === 1 ? "person" : "people"} · ${plural(
      rows.reduce((n, r) => n + r.load, 0),
      "open item",
    )}${over > 0 ? " · " : ""}`;
    d.text(summary, M, M + 12);
    if (over > 0) {
      color(C.red);
      d.text(`${over} overloaded`, M + d.getTextWidth(summary), M + 12);
    }
    // Legend.
    let x = W - M;
    font(7.5);
    for (const [label, c] of [
      ["Open tickets", C.tickets],
      ["Open tasks", C.tasks],
    ] as const) {
      const tw = d.getTextWidth(label);
      x -= tw;
      color(C.muted);
      d.text(label, x, M + 12);
      fill(c);
      d.roundedRect(x - 7, M + 9.8, 5, 2.4, 1.2, 1.2, "F");
      x -= 12;
    }
    draw(C.line);
    d.line(M, M + 16, W - M, M + 16);
    return M + 18;
  }

  function drawRow(r: WorkloadRow, top: number) {
    const mid = top + ROW / 2;
    // Name and role.
    font(9.5, "bold");
    color(C.fg);
    doc.text(fit(r.person.name, BAR_X - M - 4), M, mid - 0.8);
    font(7.5);
    color(C.muted);
    doc.text(fit([r.person.role, plural(r.projectIds.length, "open project")].filter(Boolean).join(" · "), BAR_X - M - 4), M, mid + 3.2);

    // The bar: tasks, then tickets, on a light track, with the red overloaded line.
    const barY = mid - 3.6;
    fill(C.hover);
    doc.roundedRect(BAR_X, barY, BAR_W, 3.4, 1.7, 1.7, "F");
    const tw = (r.tasks / max) * BAR_W;
    const kw = (r.tickets / max) * BAR_W;
    if (tw + kw > 0) {
      fill(C.tickets);
      doc.roundedRect(BAR_X, barY, tw + kw, 3.4, 1.7, 1.7, "F");
    }
    if (tw > 0) {
      fill(C.tasks);
      doc.roundedRect(BAR_X, barY, tw, 3.4, 1.7, 1.7, "F");
      if (kw > 0) doc.rect(BAR_X + tw - 1.7, barY, 1.7, 3.4, "F");
    }
    const lineX = BAR_X + (o.limits.over / max) * BAR_W;
    draw(C.red);
    doc.setLineWidth(0.5);
    doc.line(lineX, barY - 1, lineX, barY + 4.4);
    doc.setLineWidth(0.2);

    // Counts under the bar.
    let x = BAR_X;
    const part = (text: string, c: readonly number[], bold = false) => {
      font(7.5, bold ? "bold" : "normal");
      color(c);
      doc.text(text, x, mid + 3.6);
      x += doc.getTextWidth(text) + 3;
    };
    part(plural(r.tasks, "task"), C.fg);
    part(plural(r.tickets, "ticket"), C.fg);
    if (o.showManaging && r.managing > 0) part(`PM of ${plural(r.managing, "open project")}`, C.muted);
    if (r.inTesting > 0) part(`${r.inTesting} in testing`, C.muted);
    if (r.overdue > 0) part(`${r.overdue} overdue`, C.red, true);
    if (r.dueSoon > 0) part(`${r.dueSoon} due this week`, C.amber);

    // Total and badge.
    font(13, "bold");
    color(C.fg);
    doc.text(String(r.load), W - M - 28, mid + 1.6, { align: "right" });
    const b = BADGE[levelOf(r)];
    font(7.5, "bold");
    const bw = doc.getTextWidth(b.label) + 5;
    fill(b.fill);
    doc.roundedRect(W - M - bw, mid - 2.6, bw, 5.2, 2.6, 2.6, "F");
    color(b.text);
    doc.text(b.label, W - M - bw / 2, mid + 1.1, { align: "center" });

    draw(C.line);
    doc.line(M, top + ROW, W - M, top + ROW);
  }
}
