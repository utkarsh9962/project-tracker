// Release (RM) tickets carry their details in the title, e.g.
//   "Multiple (WEB) : Scheduled Release on 21st January 2027"
//   "Quicket Traffic (MOB) : Forced Update Release on 18th December 2026"
//   "Android release scheduled for May 29th, 2025"
// These read the date, the platform in brackets and who it is for. Titles are typed by hand, so the date reader
// accepts "21st January 2027", "January 21, 2027" and misspelt months ("Octoober"), and gives up on a title
// with no year rather than guess one.

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const monthOf = (word: string) => MONTHS.indexOf(word.slice(0, 3).toLowerCase());
const pad = (n: number) => String(n).padStart(2, "0");

function toIso(year: string, month: number, day: string): string | null {
  const d = Number(day);
  if (month < 0 || d < 1 || d > 31) return null;
  return `${year}-${pad(month + 1)}-${pad(d)}`;
}

// The release date as YYYY-MM-DD, or null when the title doesn't give a full date.
export function releaseDate(title: string): string | null {
  const dayFirst = title.match(/\b(\d{1,2})(?:st|nd|rd|th)?\s+([A-Za-z]{3,})\.?,?\s+(\d{4})\b/);
  if (dayFirst && monthOf(dayFirst[2]) !== -1) return toIso(dayFirst[3], monthOf(dayFirst[2]), dayFirst[1]);
  const monthFirst = title.match(/\b([A-Za-z]{3,})\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})\b/);
  if (monthFirst && monthOf(monthFirst[1]) !== -1) return toIso(monthFirst[3], monthOf(monthFirst[1]), monthFirst[2]);
  return null;
}

// "WEB", "MOB", "NET/WEB", "CMS V2"…: the bracket just before the colon, if there is one.
export const releasePlatform = (title: string) => title.match(/\(([^()]+)\)\s*:/)?.[1].trim() ?? null;

// Who the release is for: the text before the platform bracket or colon ("Multiple", "Quicket Traffic", "Lee County Phase 2").
export const releaseFor = (title: string) => title.split(/\s*[(:]/)[0].trim() || null;

// What kind of release: the words after the colon, without the date ("Scheduled Release", "Hot-Fix Release").
export function releaseKind(title: string): string | null {
  const after = title.split(":").slice(1).join(":").trim();
  if (!after) return null;
  return after.replace(/\s*(on|for)?\s*\d{1,2}(st|nd|rd|th)?\s+[A-Za-z]+\.?,?\s+\d{4}.*$/i, "").trim() || after;
}
