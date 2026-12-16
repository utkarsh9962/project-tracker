import { useEffect } from "react";
import { Link, useLocation, useNavigate, useNavigationType } from "react-router";

// "← Workload", "← People"…: a back link that returns to the page you actually came from, with its filters,
// instead of always to one fixed list. The trail of pages visited in this tab is kept here; filters that
// replace the address (rather than adding a new page) update the entry they belong to.

type Entry = { pathname: string; search: string };
const trail: Entry[] = [];

// Called once by the layout, on every change of address.
export function useTrackTrail() {
  const location = useLocation();
  const type = useNavigationType();
  useEffect(() => {
    const here = { pathname: location.pathname, search: location.search };
    if (type === "POP") {
      // Back or forward: drop pages after the one we are on now, or start again if it isn't in the trail.
      const at = trail.findLastIndex((e) => e.pathname === here.pathname);
      if (at === -1) trail.splice(0, trail.length, here);
      else trail.splice(at, trail.length - at, here);
    } else if (type === "REPLACE" && trail.length > 0) trail[trail.length - 1] = here;
    else trail.push(here);
  }, [location.pathname, location.search, type]);
}

const NAMES: [RegExp, string][] = [
  [/^\/$/, "Home"],
  [/^\/workload/, "Workload"],
  [/^\/releases/, "Releases"],
  [/^\/people\/\d+/, "Person"],
  [/^\/people/, "People"],
  [/^\/tickets\/\d+/, "Ticket"],
  [/^\/tickets/, "Tickets"],
  [/^\/projects\/\d+/, "Project"],
  [/^\/projects/, "Projects"],
  [/^\/milestones/, "Milestones"],
  [/^\/timeline/, "Timeline"],
  [/^\/search/, "Search"],
  [/^\/import/, "Import"],
  [/^\/activity/, "History"],
];
const nameOf = (pathname: string) => NAMES.find(([re]) => re.test(pathname))?.[1] ?? "Back";

// Goes back to the previous page in this tab when there is one; otherwise to `to`, labelled `label`.
export function BackLink({ to, label }: { to: string; label: string }) {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const previous = trail.length >= 2 && trail[trail.length - 1].pathname === pathname ? trail[trail.length - 2] : null;
  const className = "text-muted hover:text-fg";
  return (
    <div className="mb-2 text-sm">
      {previous ? (
        <button type="button" className={className} onClick={() => navigate(-1)}>
          ← {nameOf(previous.pathname)}
        </button>
      ) : (
        <Link to={to} className={className}>
          ← {label}
        </Link>
      )}
    </div>
  );
}
