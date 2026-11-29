import type { View } from "@brainbot/web-toolkit/shell";
import { button, table } from "@brainbot/web-toolkit/components";
import { api, send, type LabResult, type Marker, type Range } from "../api";
import { day, h, num, shortMonth } from "../fmt";
import { rangeChart, type RangePoint } from "../chart";
import { editable, parseNum } from "../edit";
import { icon } from "../icons";
import { muted, pageHead, removeBtn, section, tile, tiles } from "../ui";
import { MARKER_INFO, type MarkerInfo } from "../marker-info";

const DISCLAIMER = "Each result is shown against the reference range printed on its own report, and flagged when it falls outside it. Each marker also has general background with its sources: what it measures, how much is inherited, and what it's read with. That describes the test, not your result.";
const INHERITED = { mostly: "Mostly inherited", partly: "Partly inherited" };
const RANGE_WORD: Record<Range, string> = { low: "Below range", high: "Above range", flagged: "Flagged by the lab", in: "In range", unknown: "No range" };

const sameUnit = (a: string | null, b: string | null) => !a || !b || a.replace(/\s/g, "").toLowerCase() === b.replace(/\s/g, "").toLowerCase();
const shown = (r: { value: number | null; value_text?: string | null }) => r.value_text ?? num(r.value, 2);

/** Every marker, grouped by panel, each with its history against the printed range. */
// Kept across live refreshes: show only markers whose latest result is outside its range.
let onlyOut = false;

export const LabsView = (): View => ({
  async mount(el) {
    const [markers, draws] = await Promise.all([api.markers(), api.draws()]);
    if (!markers.length) {
      el.replaceChildren(pageHead("Labs", DISCLAIMER),
        section("No lab results yet", h("p", { class: "fn-muted" }, "Upload a report (PDF or photo) on the Documents page, then ask Claude to file it. Each test gets one canonical marker, so the same test from different labs lines up here.")));
      return;
    }
    const last = draws[0];
    const panels = new Map<string, Marker[]>();
    const tracked = markers.filter((m) => m.count);
    const outCount = tracked.filter((m) => m.latest?.out_of_range).length;
    for (const m of tracked.filter((m) => !onlyOut || m.latest?.out_of_range)) {
      const k = m.panel ?? "Other";
      panels.set(k, [...(panels.get(k) ?? []), m]);
    }
    el.replaceChildren(
      pageHead("Labs", DISCLAIMER),
      tiles(
        tile({ label: "Latest draw", value: last ? day(last.drawn_on) : "—", icon: "flask", tone: "link", sub: last ? `${last.lab || "Lab not recorded"} · ${last.results} results` : undefined }),
        tile({ label: "Outside the report's range", value: String(last?.out_of_range.length ?? 0), icon: "bell", tone: last?.out_of_range.length ? "no" : "yes", sub: "in the latest draw" }),
        tile({ label: "Markers tracked", value: String(markers.filter((m) => m.count).length), icon: "list", tone: "accent", sub: `${draws.length} draw${draws.length === 1 ? "" : "s"} on file` }),
      ),
      labBar([...panels.keys()], tracked.length, outCount),
      // The panels, with a section map beside them on wide screens.
      h("div", { class: "fn-labs-layout" },
        h("div", { class: "fn-labs-main" },
          ...[...panels].map(([panel, ms]) => Object.assign(section(`${panel} (${ms.length})`, h("div", { class: "fn-markers" }, ...ms.map(markerCard))), { id: panelId(panel) })),
          draws.length > 1 ? Object.assign(section("Test history", table({
            columns: ["Drawn", "Lab", "Results", "Outside range"],
            rows: draws.map((d) => [day(d.drawn_on), d.lab || "—", String(d.results), d.out_of_range.length ? d.out_of_range.map((r) => r.marker).join(", ") : "None"]),
          })), { id: "panel-test-history" }) : ""),
        sectionMap([...panels].map(([panel, ms]) => ({ id: panelId(panel), label: panel, count: ms.length, out: ms.filter((m) => m.latest?.out_of_range).length })),
          draws.length > 1)),
    );
  },
});

/** Scroll a panel into view and move focus to its heading. */
function goTo(id: string): void {
  const target = document.getElementById(id);
  if (!target) return;
  target.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
  const head = target.querySelector<HTMLElement>("h2") ?? target;
  head.tabIndex = -1;
  head.focus({ preventScroll: true });
}

/** A section map beside the panels (wide screens): every panel with its marker count and how
 *  many are outside range, the one in view lit as you scroll. Phones use the jump select. */
function sectionMap(items: { id: string; label: string; count: number; out: number }[], draws: boolean): HTMLElement {
  const all = [...items, ...(draws ? [{ id: "panel-test-history", label: "Test history", count: 0, out: 0 }] : [])];
  const links = all.map((it) => {
    const a = h("a", { href: `#labs`, "data-target": it.id },
      h("span", { class: "fn-secmap-name" }, it.label),
      it.count ? h("span", { class: "fn-secmap-count" }, String(it.count)) : null,
      it.out ? h("span", { class: "fn-secmap-out", title: `${it.out} outside range` }, `${it.out} out`) : null);
    a.addEventListener("click", (e) => { e.preventDefault(); goTo(it.id); });
    return a;
  });
  const nav = h("nav", { class: "fn-secmap", "aria-label": "Lab panels" }, h("p", { class: "fn-secmap-head" }, "On this page"), ...links);
  // Light the last panel whose top has passed under the sticky filter bar (the first one
  // before any has; the last one once the page can't scroll further).
  const update = () => {
    if (!nav.isConnected) { removeEventListener("scroll", onScroll); return; }
    let on = all[0]?.id;
    for (const it of all) if ((document.getElementById(it.id)?.getBoundingClientRect().top ?? Infinity) <= 120) on = it.id;
    if (innerHeight + scrollY >= document.documentElement.scrollHeight - 4) on = all[all.length - 1]?.id;
    for (const a of links) {
      const lit = a.dataset.target === on;
      a.classList.toggle("fn-secmap-on", lit);
      if (lit) a.setAttribute("aria-current", "location"); else a.removeAttribute("aria-current");
    }
  };
  let frame = 0;
  const onScroll = () => { if (!frame) frame = requestAnimationFrame(() => { frame = 0; update(); }); };
  addEventListener("scroll", onScroll, { passive: true });
  requestAnimationFrame(update);
  return nav;
}

const panelId = (p: string) => `panel-${p.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;

/** Show every marker or only those outside range, and jump straight to a panel. */
function labBar(panels: string[], all: number, out: number): HTMLElement {
  const seg = (label: string, on: boolean, value: boolean) => {
    const b = h("button", { type: "button", class: `fn-seg-btn${on ? " fn-seg-on" : ""}`, "aria-pressed": String(on) }, label);
    b.addEventListener("click", () => { if (onlyOut !== value) { onlyOut = value; window.dispatchEvent(new Event("fn-rerender")); } });
    return b;
  };
  const jump = h("select", { class: "fn-input", "aria-label": "Jump to a panel" },
    h("option", { value: "" }, "Jump to a panel…"), ...panels.map((p) => h("option", { value: panelId(p) }, p)));
  jump.addEventListener("change", () => {
    goTo(jump.value);
    jump.value = "";
  });
  return h("div", { class: "fn-labbar" },
    h("div", { class: "fn-seg", role: "group", "aria-label": "Which markers" }, seg(`All markers (${all})`, !onlyOut, false), Object.assign(seg(`Outside range (${out})`, onlyOut, true), { title: "Markers whose most recent result is outside its printed range" })),
    jump);
}

const points = (rs: { drawn_on: string; value: number | null; unit: string | null; ref_low: number | null; ref_high: number | null; out_of_range: boolean; ref_text?: string | null; lab?: string }[], unit: string | null): RangePoint[] =>
  rs.filter((r) => r.value != null && sameUnit(r.unit, unit)).map((r) => ({
    t: Date.parse(r.drawn_on), label: shortMonth(r.drawn_on), title: day(r.drawn_on), value: r.value!, unit: r.unit ?? unit,
    low: r.ref_low, high: r.ref_high, out: r.out_of_range, sub: r.lab || undefined,
    rangeText: r.ref_text ?? (r.ref_low != null || r.ref_high != null ? `${r.ref_low ?? ""}–${r.ref_high ?? ""}` : null),
  }));

function markerCard(m: Marker): HTMLElement {
  const l = m.latest!;
  const pts = points(m.history, m.unit);
  return h("a", { class: `fn-marker${l.out_of_range ? " fn-marker-out" : ""}`, href: `#marker/${m.id}` },
    h("div", { class: "fn-marker-head" },
      h("span", {}, h("b", {}, m.name), h("small", {}, `${day(l.drawn_on)}${l.lab ? ` · ${l.lab}` : ""}`),
        MARKER_INFO[m.id]?.inherited ? h("small", { class: "fn-gene" }, INHERITED[MARKER_INFO[m.id].inherited!]) : null),
      h("span", { class: "fn-marker-val" }, h("b", { class: "fn-num" }, shown(l)), ` ${l.unit ?? ""}`,
        h("small", { class: l.out_of_range ? "fn-out" : "" }, l.out_of_range ? RANGE_WORD[l.range] : l.ref_text ? `range ${l.ref_text}` : RANGE_WORD[l.range]))),
    pts.length ? rangeChart(pts, { height: 120 }) : muted("Text result, nothing to chart."),
    l.value != null && !sameUnit(l.unit, m.unit) ? h("small", { class: "fn-sub fn-unitnote" }, `The latest is in ${l.unit}; the chart shows ${m.unit}.`) : null);
}

// --- one marker ---

export const MarkerView = (): View => ({
  async mount(el) {
    const id = decodeURIComponent(location.hash.match(/^#marker\/(.+)$/)?.[1] ?? "");
    const [{ marker: m, results }, markers] = await Promise.all([api.marker(id), api.markers()]);
    const patch = (body: object) => send("PATCH", `/api/markers/${encodeURIComponent(id)}`, body);
    const pts = points(results, m.unit);
    const other = results.filter((r) => r.value != null && !sameUnit(r.unit, m.unit));
    el.replaceChildren(
      h("a", { class: "fn-back", href: "#labs" }, icon("left", 14), " Labs"),
      pageHead(m.name, DISCLAIMER),
      MARKER_INFO[id] ? about(MARKER_INFO[id], markers) : "",
      section(h("span", {}, "History", m.unit ? h("small", { class: "fn-muted" }, ` in ${m.unit}`) : ""),
        pts.length ? rangeChart(pts, { height: 240 }) : muted("No numeric results to chart."),
        h("p", { class: "fn-muted fn-legendline" }, h("i", { class: "fn-range-key" }), " The range printed on each report", h("i", { class: "fn-out-key" }), " Outside it"),
        other.length ? h("p", { class: "fn-muted fn-note" }, `${other.length} result${other.length === 1 ? " is" : "s are"} in another unit (${[...new Set(other.map((r) => r.unit))].join(", ")}) and left off the chart; they're in the table below.`) : null),
      section(`Results (${results.length})`, table({
        columns: ["Drawn", "Lab", "As printed", "Value", "Range on report", "", "Report", ""],
        rows: [...results].reverse().map((r) => resultRow(r)),
      })),
      section("About this marker", h("div", { class: "fn-facts" },
        fact("Name", editable({ value: m.name, display: m.name, save: (v) => patch({ name: v }) })),
        fact("Panel", editable({ value: m.panel ?? "", display: m.panel ?? "Add", empty: !m.panel, save: (v) => patch({ panel: v || null }) })),
        fact("Chart unit", editable({ value: m.unit ?? "", display: m.unit ?? "Add", empty: !m.unit, save: (v) => patch({ unit: v || null }) })),
        fact("Notes", editable({ value: m.notes ?? "", display: m.notes ?? "Add", empty: !m.notes, save: (v) => patch({ notes: v || null }) }))),
        h("p", { class: "fn-muted fn-note" }, "Names labs print for it: ", m.aliases.join(" · ") || "none yet"),
        aliasForm(id)),
    );
  },
});

/** General background on the test, with what it's read with (and their latest results) and the sources. */
function about(info: MarkerInfo, markers: Marker[]): HTMLElement {
  const related = (info.readWith ?? []).map((rid) => markers.find((x) => x.id === rid)).filter((x): x is Marker => !!x?.latest);
  return section("What this test is",
    h("div", { class: "fn-about" },
      h("p", {}, info.what),
      info.genes ? h("p", {}, h("b", {}, info.inherited ? `${INHERITED[info.inherited]}. ` : "Inherited factors. "), info.genes) : null,
      info.context ? h("p", {}, info.context) : null,
      related.length ? h("div", { class: "fn-readwith" }, h("span", {}, "Read it with"),
        ...related.map((x) => h("a", { class: `fn-readwith-chip${x.latest!.out_of_range ? " fn-readwith-out" : ""}`, href: `#marker/${x.id}` },
          x.name, h("b", { class: "fn-num" }, ` ${shown(x.latest!)} ${x.latest!.unit ?? ""}`)))) : null,
      h("details", { class: "fn-sources" }, h("summary", {}, `Sources (${info.sources.length})`),
        h("ol", {}, ...info.sources.map((src) => h("li", {}, h("a", { href: src.url, target: "_blank", rel: "noopener" }, src.title))))),
      h("p", { class: "fn-muted fn-note" }, "General background from the sources above, not a reading of your results.")));
}

const fact = (label: string, v: Node) => h("div", { class: "fn-fact" }, h("span", {}, label), v);

function resultRow(r: LabResult): (string | Node)[] {
  const range = r.ref_text ?? (r.ref_low != null || r.ref_high != null ? `${r.ref_low ?? ""}–${r.ref_high ?? ""}` : "—");
  return [
    h("span", { class: "fn-nowrap" }, day(r.drawn_on)),
    r.lab || "—",
    r.name_on_report ?? "—",
    h("span", { class: `fn-num${r.out_of_range ? " fn-out" : ""}` },
      editable({ value: r.value, display: `${shown(r)} ${r.unit ?? ""}`, type: "number", save: (v) => send("PATCH", `/api/labs/${r.id}`, { value: parseNum(v), value_text: v }) })),
    range,
    r.out_of_range ? h("span", { class: "fn-pill fn-pill-sm fn-pill-no" }, r.flag ? `${RANGE_WORD[r.range]} (${r.flag})` : RANGE_WORD[r.range])
      : r.range === "in" ? h("span", { class: "fn-pill fn-pill-sm fn-pill-yes" }, "In range") : muted("—"),
    r.document_id ? h("a", { href: `/api/documents/${r.document_id}/file`, target: "_blank", rel: "noopener" }, r.document ?? `#${r.document_id}`) : muted("—"),
    removeBtn(`this ${r.drawn_on} result`, () => send("DELETE", `/api/labs/${r.id}`)),
  ];
}

function aliasForm(id: string): HTMLElement {
  const alias = h("input", { class: "fn-input", placeholder: "Another printed name, e.g. LDL-C", "aria-label": "Alias" });
  const add = button({ label: "Add name", onClick: async () => {
    if (!alias.value.trim()) return alias.focus();
    await send("POST", `/api/markers/${encodeURIComponent(id)}/aliases`, { alias: alias.value.trim() }).catch((e) => alert(e.message));
  } });
  return h("div", { class: "fn-row fn-addrow" }, alias, add);
}
