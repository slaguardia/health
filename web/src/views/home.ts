import type { View } from "@brainbot/web-toolkit/shell";
import { api, type CareTodo, type Overview, type Supplement, type Target, type WeekSummary } from "../api";
import { amt, day, h, longDay, num, shortDay, todayIso } from "../fmt";
import { icon } from "../icons";
import { grid2 as grid, list, muted, section, tile, tiles } from "../ui";
import { DIRECTION } from "./today";

/** Cards keep their own height here, so a long labs list doesn't stretch the card beside it. */
const grid2 = (...k: HTMLElement[]) => { const g = grid(...k); g.classList.add("fn-top"); return g; };

const greeting = () => {
  const hr = new Date().getHours();
  return hr < 5 ? "Up late" : hr < 12 ? "Good morning" : hr < 18 ? "Good afternoon" : "Good evening";
};

/** The check-in: what's waiting on you, where the last labs and baseline week stand, and the routine. */
export const HomeView = (): View => ({
  async mount(el) {
    const [o, w, p, supps] = await Promise.all([api.overview(), api.weeks(), api.profile(), api.supplements()]);
    const open = p.todos.filter((t) => t.status !== "done");
    const last = w.weeks[0] ?? null;
    const taking = supps.filter((s) => s.status === "taking");
    const out = o.latest_draw?.out_of_range.length ?? 0;
    const lede = [
      open.length ? `${open.length} care to-do${open.length === 1 ? "" : "s"} open` : "No care to-dos open",
      o.latest_draw ? `${out} lab result${out === 1 ? "" : "s"} outside range on ${day(o.latest_draw.drawn_on)}` : null,
      last ? `last baseline week ${shortDay(last.start)}` : "no baseline week yet",
    ].filter(Boolean).join(" · ") + ".";

    el.replaceChildren(
      h("header", { class: "fn-hello" },
        h("div", {}, h("p", { class: "fn-date" }, longDay(todayIso())), h("h1", {}, `${greeting()} 👋`), h("p", { class: "fn-lede" }, lede))),
      tiles(
        tile({ label: "Care to-dos", value: String(open.length), icon: "check", tone: "accent",
          sub: `${open.filter((t) => t.status === "waiting").length} waiting on someone` }),
        tile({ label: "Labs outside range", value: o.latest_draw ? String(out) : "—", icon: "flask", tone: out ? "no" : "yes",
          sub: o.latest_draw ? `of ${o.latest_draw.results}, ${day(o.latest_draw.drawn_on)}` : "no labs yet" }),
        tile({ label: "Baseline week", value: last ? `${last.days_logged}/7` : "—", icon: "apple", tone: "link",
          sub: last ? `days logged, week of ${shortDay(last.start)}` : "log a week of meal prep" }),
        tile({ label: "Supplements", value: String(taking.length), icon: "pill", tone: "maybe",
          sub: `taking${supps.some((s) => s.status === "planned") ? `, ${supps.filter((s) => s.status === "planned").length} not started` : ""}` }),
      ),
      grid2(
        section(h("span", {}, icon("check", 16), " Care to-dos"), todos(open), h("a", { class: "fn-more", href: "#me" }, "About me →")),
        section(h("span", {}, icon("flask", 16), " Latest labs"), latestLabs(o)),
      ),
      grid2(
        section(h("span", {}, icon("apple", 16), " Baseline week"), baseline(last, w.targets)),
        section(h("span", {}, icon("pill", 16), " Supplements"), routine(supps)),
      ),
      grid2(
        section(h("span", {}, icon("file", 16), " Documents"), o.unfiled_documents
          ? h("p", {}, h("a", { href: "#documents" }, `${o.unfiled_documents} not filed yet`), muted(". Ask Claude to file them."))
          : list([], "Everything uploaded is filed."), h("a", { class: "fn-more", href: "#documents" }, "Upload a label or report →")),
        section(h("span", {}, icon("clock", 16), " Recent changes"), list(o.activity.slice(0, 5).map((a) =>
          h("span", { class: "fn-li" }, h("span", {}, h("span", { class: "fn-clamp", title: a.summary }, a.summary), h("small", {}, day(a.at))))), "No changes yet."),
          h("a", { class: "fn-more", href: "#log" }, "Full log →")),
      ),
    );
  },
});

/** The first few open to-dos: waiting ones first, then by due date. The rest are on About me. */
function todos(open: CareTodo[]): HTMLElement {
  const shown = [...open].sort((a, b) => (a.status === "waiting" ? 0 : 1) - (b.status === "waiting" ? 0 : 1) || (a.due_on ?? "9").localeCompare(b.due_on ?? "9")).slice(0, 6);
  return h("div", {},
    list(shown.map((t) => h("span", { class: "fn-li" },
      h("span", {}, t.title, h("small", {}, t.status === "waiting" ? "Waiting on someone" : t.due_on ? `Due ${day(t.due_on)}` : "To do"))),
    ), "Nothing to do right now."),
    open.length > shown.length ? h("p", { class: "fn-muted fn-note" }, `${open.length - shown.length} more on About me.`) : null);
}

// Said in words as well as red, so it doesn't rest on colour alone.
const RANGE_SHORT: Record<string, string> = { low: "below", high: "above", flagged: "flagged" };

export function latestLabs(o: Overview): HTMLElement {
  const d = o.latest_draw;
  if (!d) return h("div", {}, h("p", { class: "fn-muted" }, "No lab results yet."), h("a", { class: "fn-more", href: "#labs" }, "Labs →"));
  return h("div", {},
    h("p", { class: "fn-draw" }, h("b", {}, day(d.drawn_on)), d.lab ? ` · ${d.lab}` : "", ` · ${d.results} result${d.results === 1 ? "" : "s"}`),
    list(d.out_of_range.map((r) => h("span", { class: "fn-li" }, h("a", { href: `#marker/${r.marker_id}` }, r.marker),
      h("b", { class: "fn-num fn-out" }, `${r.value_text ?? num(r.value)} ${r.unit ?? ""}`, h("small", {}, [RANGE_SHORT[r.range] ?? "flagged", r.ref_text ? `range ${r.ref_text}` : null].filter(Boolean).join(" · "))))),
      "Everything within the report's ranges."),
    h("a", { class: "fn-more", href: "#labs" }, "All markers →"));
}

/** The latest week with food logged: daily averages next to the targets. */
function baseline(w: WeekSummary | null, targets: Target[]): HTMLElement {
  if (!w) return h("div", {}, h("p", { class: "fn-muted" }, "No baseline week yet. Log a week of your meal prep to see what a normal week looks like."),
    h("a", { class: "fn-more", href: "#food" }, "Weekly plan →"));
  const target = new Map(targets.map((t) => [t.nutrient, t]));
  const rows = [["calories", "Calories", "kcal"], ["protein", "Protein", "g"], ["carbs", "Carbs", "g"], ["fat", "Fat", "g"]] as const;
  return h("div", {},
    h("p", { class: "fn-draw" }, h("b", {}, `${shortDay(w.start)} to ${shortDay(w.end)}`), ` · ${w.days_logged} of 7 days logged`),
    list(rows.map(([k, label, unit]) => {
      const t = target.get(k);
      return h("span", { class: "fn-li" }, label, h("b", { class: "fn-num" }, `${amt(w.average[k] ?? 0, unit)} a day`,
        h("small", {}, t ? `target ${DIRECTION[t.direction]} ${amt(t.amount, t.unit)}` : "no target")));
    }), ""),
    h("a", { class: "fn-more", href: "#food" }, "All weeks →"));
}

const SLOTS: [Supplement["timing"], string][] = [["waking", "On waking"], ["breakfast", "Breakfast"], ["midday", "Midday"], ["dinner", "Dinner"], ["bedtime", "Bedtime"], ["apart", "Apart from meals"], ["anytime", "Any time"]];

/** How many you take at each time of day, and anything on the plan not started. */
function routine(supps: Supplement[]): HTMLElement {
  const taking = supps.filter((s) => s.status === "taking");
  const planned = supps.filter((s) => s.status === "planned");
  return h("div", {},
    list(SLOTS.map(([slot, label]) => [label, taking.filter((s) => s.timing === slot)] as const).filter(([, ss]) => ss.length).map(([label, ss]) =>
      h("span", { class: "fn-li" }, label, h("span", { class: "fn-muted fn-clamp", title: ss.map((s) => s.name).join(", ") }, ss.map((s) => s.name).join(", ")))),
    "Nothing in the routine yet."),
    planned.length ? h("p", { class: "fn-muted fn-note" }, `Not started: ${planned.map((s) => s.name).join(", ")}`) : null,
    h("a", { class: "fn-more", href: "#supplements" }, "Supplements →"));
}
