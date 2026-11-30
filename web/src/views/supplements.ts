import type { View } from "@brainbot/web-toolkit/shell";
import { button, table } from "@brainbot/web-toolkit/components";
import { api, send, type RoutineSection, type SectionColor, type Supplement } from "../api";
import { day, h } from "../fmt";
import { editable } from "@brainbot/web-toolkit/soft";
import { pageHead, pageTabs, removeBtn, section } from "../ui";
import { icon } from "../icons";

const TABS = [["#supplements", "Routine"], ["#supplements/bank", "Bank"]] as const;
const tabs = (on: string) => pageTabs("Supplement pages", TABS, on);
const STATUS = [{ value: "taking", label: "Taking" }, { value: "planned", label: "Not started" }, { value: "stopped", label: "Stopped" }];
const COLORS: { value: SectionColor; label: string }[] = [
  { value: "amber", label: "Amber" }, { value: "orange", label: "Orange" }, { value: "red", label: "Red" }, { value: "green", label: "Green" },
  { value: "teal", label: "Teal" }, { value: "blue", label: "Blue" }, { value: "violet", label: "Violet" }, { value: "grey", label: "Grey" },
];
const BANK_ONLY = "";
const label = (s: Supplement) => `${s.name}${s.brand ? ` (${s.brand})` : ""}`;

/** The routine: the owner's own sections (renamed, reordered, tinted), each with what's taken then. */
export const SupplementsView = (): View => ({
  async mount(el) {
    const { supplements: all, sections } = await api.supplements();
    const current = all.filter((s) => s.status !== "stopped");
    const unplaced = current.filter((s) => s.section_id == null);
    el.replaceChildren(
      pageHead("Supplement routine", "What you take and when. Rename, reorder, recolor or add sections, and add supplements to them from your bank."),
      tabs("#supplements"),
      ...sections.map((sec, i) => sectionCard(sec, i, sections, current)),
      sections.length ? "" : section("Your routine", h("p", { class: "fn-muted" }, "No sections yet. Add one below, like “With breakfast”.")),
      unplaced.length ? h("p", { class: "fn-muted fn-note" }, `${unplaced.length} in your bank but not in the routine: ${unplaced.map((s) => s.name).join(", ")}. `,
        h("a", { href: "#supplements/bank" }, "Open the bank")) : "",
      addSection(),
    );
  },
});

/** The bank: every supplement on file and each practitioner's plan; add new ones here. */
export const SupplementBankView = (): View => ({
  async mount(el) {
    const { supplements: all, sections } = await api.supplements();
    const current = all.filter((s) => s.status !== "stopped");
    const stopped = all.filter((s) => s.status === "stopped");
    el.replaceChildren(
      pageHead("Supplement bank", "Every supplement on file and what your practitioners recommended. Add one here, then put it in a section of your routine. Or tell Claude in any chat that has your access key."),
      tabs("#supplements/bank"),
      ...plans(current, sections),
      section(h("span", {}, icon("pill", 16), ` All supplements (${current.length})`),
        current.length ? bank(current, sections) : h("p", { class: "fn-muted" }, "Nothing yet. Add what you take below.")),
      addForm(sections),
      stopped.length ? h("details", { class: "fn-card fn-backlog-done" }, h("summary", {}, `Stopped (${stopped.length})`), bank(stopped, sections)) : "",
    );
  },
});

/** Collapsed sections, remembered on this device so a live re-render doesn't reopen them. */
const CLOSED = "health.supplements.closed";
const closed = (): string[] => { try { return JSON.parse(localStorage.getItem(CLOSED) ?? "[]"); } catch { return []; } };

/** A card that folds away, tinted by its section's color. */
function fold(key: string, title: Node | string, count: number, color: SectionColor, ...body: (Node | string)[]): HTMLElement {
  const d = h("details", { class: `fn-card fn-supp-fold fn-color-${color}` },
    h("summary", {}, h("h2", {}, h("i", { class: "fn-supp-dot" }), title, h("span", { class: "fn-supp-count" }, String(count)))), ...body);
  d.open = !closed().includes(key);
  d.addEventListener("toggle", () => {
    const keep = closed().filter((k) => k !== key);
    try { localStorage.setItem(CLOSED, JSON.stringify(d.open ? keep : [...keep, key])); } catch { /* storage blocked: folds just won't persist */ }
  });
  return d;
}

const patch = (s: Supplement, body: object) => send("PATCH", `/api/supplements/${s.id}`, body);
const text = (s: Supplement, key: keyof Supplement, placeholder = "—") =>
  editable({ value: (s[key] as string | null) ?? "", display: (s[key] as string | null) || placeholder, empty: !s[key], save: (v) => patch(s, { [key]: v }) });
const clamp = (e: HTMLElement) => (e.classList.add("fn-clamp3"), e);
/** A small ↗ link to a product page, in a new tab. */
const out = (href: string, title: string) => h("a", { class: "fn-supp-link", href, target: "_blank", rel: "noopener", title, "aria-label": title }, "↗");
const sectionOptions = (sections: RoutineSection[]) => [{ value: BANK_ONLY, label: "Not in the routine" }, ...sections.map((s) => ({ value: String(s.id), label: s.name }))];
const placeIn = (s: Supplement, sections: RoutineSection[]) => editable({
  value: s.section_id == null ? BANK_ONLY : String(s.section_id),
  display: sections.find((x) => x.id === s.section_id)?.name ?? "Not in the routine", empty: s.section_id == null,
  type: "select", options: sectionOptions(sections),
  save: (v) => patch(s, { section_id: v === BANK_ONLY ? null : Number(v) }),
});
const statusOf = (s: Supplement) => h("div", {},
  editable({ value: s.status, display: STATUS.find((x) => x.value === s.status)!.label, type: "select", options: STATUS, missing: s.status === "planned", save: (v) => patch(s, { status: v }) }),
  s.status === "stopped" && s.stopped_on ? h("small", { class: "fn-sub" }, day(s.stopped_on))
    : s.started_on ? h("small", { class: "fn-sub" }, `since ${day(s.started_on)}`) : null);
const product = (s: Supplement, ...more: (Node | string | null)[]) => h("div", { class: "fn-supp" },
  h("strong", {}, text(s, "name"), s.url ? out(s.url, `Open ${s.name}`) : null), ...more);

/** One routine section: its supplements, tools to rename/recolor/move/delete it, and an add-from-bank picker. */
function sectionCard(sec: RoutineSection, i: number, sections: RoutineSection[], current: Supplement[]): HTMLElement {
  const rows = current.filter((s) => s.section_id === sec.id);
  const order = (to: number) => {
    const ids = sections.map((s) => s.id);
    [ids[i], ids[to]] = [ids[to], ids[i]];
    return send("PUT", "/api/routine-sections/order", { ids }).catch((e) => alert(e.message));
  };
  const move = (dir: -1 | 1, words: string) => {
    const to = i + dir;
    const b = h("button", { type: "button", class: "tk-btn fn-iconbtn", title: words, "aria-label": `${words}: ${sec.name}` }, dir < 0 ? "↑" : "↓");
    if (to < 0 || to >= sections.length) b.disabled = true;
    else b.addEventListener("click", () => order(to));
    return b;
  };
  const del = h("button", { type: "button", class: "tk-btn fn-sec-del" }, "Delete section");
  del.addEventListener("click", () => {
    const words = rows.length ? `Delete “${sec.name}”? Its ${rows.length} supplement${rows.length === 1 ? "" : "s"} stay in your bank, just out of the routine.` : `Delete “${sec.name}”?`;
    if (confirm(words)) send("DELETE", `/api/routine-sections/${sec.id}`).catch((e) => alert(e.message));
  });
  const tools = h("div", { class: "fn-sectools" },
    h("span", { class: "fn-sectool" }, "Name ", editable({ value: sec.name, display: sec.name, save: (v) => send("PATCH", `/api/routine-sections/${sec.id}`, { name: v }) })),
    h("span", { class: "fn-sectool" }, "Color ", editable({ value: sec.color, display: COLORS.find((c) => c.value === sec.color)?.label ?? sec.color, type: "select", options: COLORS,
      save: (v) => send("PATCH", `/api/routine-sections/${sec.id}`, { color: v }) })),
    h("span", { class: "fn-sectool fn-row fn-tight" }, move(-1, "Move up"), move(1, "Move down")),
    del);
  return fold(`sec-${sec.id}`, sec.name, rows.length, sec.color,
    tools,
    rows.length ? routine(rows, sections) : h("p", { class: "fn-muted fn-sec-empty" }, "Nothing in this section yet."),
    addFromBank(sec, current));
}

/** Pick a supplement from the bank to take in this section (one in another section moves here). */
function addFromBank(sec: RoutineSection, current: Supplement[]): HTMLElement {
  const choices = current.filter((s) => s.section_id !== sec.id).sort((a, b) => Number(a.section_id != null) - Number(b.section_id != null));
  if (!choices.length) return h("span", {});
  const pick = h("select", { class: "fn-input", "aria-label": `Supplement to add to ${sec.name}` },
    h("option", { value: "" }, "Add from your bank…"),
    ...choices.map((s) => h("option", { value: String(s.id) }, s.section_id == null ? label(s) : `${label(s)} (move from another section)`)));
  const add = button({ label: "Add", onClick: () => {
    const s = choices.find((x) => String(x.id) === pick.value);
    if (!s) return pick.focus();
    add.disabled = true;
    patch(s, { section_id: sec.id }).catch((e) => { alert(e.message); add.disabled = false; });
  } });
  return h("div", { class: "fn-row fn-addrow fn-supp-pick" }, pick, add);
}

/** A section's supplements: dose, how often, directions, status, and where it sits in the routine. */
function routine(list: Supplement[], sections: RoutineSection[]): HTMLElement {
  return h("div", { class: "fn-supp-table fn-supp-routine" }, table({
    columns: ["Product", "Dose", "How often", "Directions", "Status", "Section", ""],
    rows: list.map((s) => [
      product(s, h("small", {}, [s.brand, s.purpose].filter(Boolean).join(" · "))),
      text(s, "dose"),
      text(s, "frequency"),
      clamp(text(s, "directions", "Add directions")),
      statusOf(s),
      placeIn(s, sections),
      outOfRoutine(s),
    ]),
  }));
}

/** × takes it out of the routine; it stays in the bank. */
function outOfRoutine(s: Supplement): HTMLElement {
  const b = h("button", { type: "button", class: "fn-x", title: `Take ${s.name} out of the routine (it stays in your bank)`, "aria-label": `Take ${s.name} out of the routine` }, "×");
  b.addEventListener("click", () => patch(s, { section_id: null }).catch((e) => alert(e.message)));
  return b;
}

/** Every supplement on file, with who recommended it and where it sits in the routine. */
function bank(list: Supplement[], sections: RoutineSection[]): HTMLElement {
  return h("div", { class: "fn-supp-table fn-supp-bank" }, table({
    columns: ["Product", "Brand", "Dose", "Why", "Recommended by", "In the routine", "Status", ""],
    rows: list.map((s) => [
      product(s,
        s.plan_product ? h("small", { class: "fn-supp-plan" }, `Plan: ${s.plan_product}`, s.plan_url ? out(s.plan_url, `Open ${s.plan_product}`) : null) : null,
        h("small", {}, editable({ value: s.bought_from ?? "", display: s.bought_from ? `via ${s.bought_from}` : "Where you buy it", empty: !s.bought_from, save: (v) => patch(s, { bought_from: v }) }),
          " · ", editable({ value: s.url ?? "", display: s.url ? "Edit link" : "Add link", empty: true, placeholder: "https://…", save: (v) => patch(s, { url: v }) }))),
      text(s, "brand"),
      text(s, "dose"),
      clamp(text(s, "purpose", "Add why")),
      text(s, "recommended_by"),
      placeIn(s, sections),
      statusOf(s),
      removeBtn(`${s.name} from your bank for good`, () => send("DELETE", `/api/supplements/${s.id}`)),
    ]),
  }));
}

/** Each practitioner's plan as written: the pick and dose with its link, and what's taken in its place. */
function plans(list: Supplement[], sections: RoutineSection[]): HTMLElement[] {
  const by = new Map<string, Supplement[]>();
  for (const s of list) if (s.recommended_by) by.set(s.recommended_by, [...(by.get(s.recommended_by) ?? []), s]);
  const place = (s: Supplement) => sections.findIndex((x) => x.id === s.section_id) >>> 0; // not in the routine sorts last
  return [...by].map(([who, items], i) => fold(`plan-${i}`, `${who}'s recommendations`, items.length, "grey", h("div", { class: "fn-supp-table" }, table({
    columns: ["Recommended", "When", "What you take"],
    rows: items.sort((a, b) => place(a) - place(b)).map((s) => [
      s.plan_product
        ? h("span", {}, s.plan_product, s.plan_url ? out(s.plan_url, `Open ${s.plan_product}`) : null)
        : h("span", {}, [label(s), s.dose, s.frequency?.toLowerCase()].filter(Boolean).join(", "), s.url ? out(s.url, `Open ${s.name}`) : null),
      sections.find((x) => x.id === s.section_id)?.name ?? "Not in the routine",
      s.plan_product ? `${label(s)} instead` : s.status === "planned" ? "Not started" : "As recommended",
    ]),
  }))));
}

function addForm(sections: RoutineSection[]): HTMLElement {
  const name = h("input", { class: "fn-input", placeholder: "Product", "aria-label": "Product" });
  const brand = h("input", { class: "fn-input", placeholder: "Brand", "aria-label": "Brand" });
  const dose = h("input", { class: "fn-input", placeholder: "Dose, e.g. 2 softgels", "aria-label": "Dose" });
  const who = h("input", { class: "fn-input", placeholder: "Recommended by (optional)", "aria-label": "Recommended by" });
  const where = h("select", { class: "fn-input", "aria-label": "Routine section" }, ...sectionOptions(sections).map((o) => h("option", { value: o.value }, o.value === BANK_ONLY ? "Bank only, not in the routine yet" : `In the routine: ${o.label}`)));
  const add = button({ label: "Add to bank", variant: "primary", onClick: async () => {
    if (!name.value.trim()) return name.focus();
    add.disabled = true;
    try {
      await send("POST", "/api/supplements", { name: name.value.trim(), brand: brand.value.trim(), dose: dose.value.trim(), recommended_by: who.value.trim(),
        section_id: where.value === BANK_ONLY ? null : Number(where.value), frequency: "Daily" });
    } catch (e) {
      alert((e as Error).message);
      add.disabled = false;
    }
  } });
  return section("Add a supplement", h("div", { class: "fn-row fn-addrow fn-supp-form" }, name, brand, dose, who, where, add));
}

function addSection(): HTMLElement {
  const name = h("input", { class: "fn-input", placeholder: "e.g. Pre-workout", "aria-label": "Section name" });
  const color = h("select", { class: "fn-input", "aria-label": "Section color" }, ...COLORS.map((c) => h("option", { value: c.value }, c.label)));
  const add = button({ label: "Add section", variant: "primary", onClick: async () => {
    if (!name.value.trim()) return name.focus();
    add.disabled = true;
    try { await send("POST", "/api/routine-sections", { name: name.value.trim(), color: color.value }); }
    catch (e) { alert((e as Error).message); add.disabled = false; }
  } });
  return section("Add a section", h("div", { class: "fn-row fn-addrow fn-supp-form" }, name, color, add));
}
