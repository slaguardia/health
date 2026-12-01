import type { View } from "@brainbot/web-toolkit/shell";
import { button, table } from "@brainbot/web-toolkit/components";
import { api, send, type Food, type FoodDetail, type Nutrient, type Recipe, type Source, type Week, type WeekSummary } from "../api";
import { addDays, amt, cap, day, h, num, shortDay, todayIso, weekStart, parseNum } from "../fmt";
import { editable, muted, pageHead, pageTabs, section, tile, tiles, withTip } from "@brainbot/web-toolkit/soft";
import { icon } from "../icons";
import { DIRECTION, targetRows } from "./today";
import { cookbook } from "./recipe";

// Kept across live refreshes, so a re-render doesn't jump to another week.
let weekOf: string | null = null;
let showArchived = false;

// The Food page's three sub-pages: the weekly plan (estimates), the cookbook they draw on, and every saved food.
const TABS = [["#food", "Weekly plan"], ["#recipes", "Recipes"], ["#foods", "Saved foods"]] as const;
const tabs = (on: string) => pageTabs("Food pages", TABS, on);

/** Weeks: a week of meal prep logged now and then as a baseline, estimated from recipe portions and saved foods. */
export const FoodView = (): View => ({
  async mount(el) {
    const [all, ns, recipes, foods] = await Promise.all([api.weeks(), api.nutrients(), api.recipes(), api.foods()]);
    const w = await api.week(weekOf ?? all.weeks[0]?.start ?? weekStart(todayIso()));
    el.replaceChildren(
      pageHead("Weekly plan", "Log a week of what you eat now and then, as a baseline. Since you meal prep, a week is mostly the same few recipes. Averages count only the days you logged."),
      tabs("#food"),
      ...weekView(w, ns, recipes, foods),
      pastWeeks(all.weeks, w.start) ?? "",
    );
  },
});

/** Recipes: the cookbook. Each recipe logs as one portion, which is what the weekly estimates count. */
export const RecipesView = (): View => ({
  async mount(el) {
    el.replaceChildren(
      pageHead("Recipes", "Your meal prep. A recipe logs as one portion, so logging a week of prep fills in the estimates on Weekly plan."),
      tabs("#recipes"),
      cookbook(await api.recipes()),
    );
  },
});

/** Saved foods: single foods logged by the serving, with where each value came from. A recipe's
 *  portion is a food too (that's how meal prep logs), but it lives on the Recipes tab, not here. */
export const FoodsView = (): View => ({
  async mount(el) {
    const [foods, ns, recipes] = await Promise.all([api.foods(showArchived), api.nutrients(), api.recipes(true)]);
    const portions = new Set(recipes.map((r) => r.food_id));
    el.replaceChildren(
      pageHead("Saved foods", "Single foods you log by the serving, like bars, fruit and snacks, with where each value came from. Meal prep lives in Recipes."),
      tabs("#foods"),
      library(foods.filter((f) => !portions.has(f.id))),
      addFood(ns),
    );
  },
});

function weekView(w: Week, ns: Nutrient[], recipes: Recipe[], foods: Food[]): HTMLElement[] {
  const unit = new Map(ns.map((n) => [n.key, n.unit]));
  const target = new Map(w.targets.map((x) => [x.nutrient, x]));
  const go = (start: string) => { weekOf = start; rerender(); };
  const prev = h("button", { class: "tk-btn fn-iconbtn", "aria-label": "Previous week", title: "Previous week" }, icon("left", 16));
  const next = h("button", { class: "tk-btn fn-iconbtn", "aria-label": "Next week", title: "Next week" }, icon("right", 16));
  prev.addEventListener("click", () => go(addDays(w.start, -7)));
  next.addEventListener("click", () => go(addDays(w.start, 7)));
  const thisWeek = weekStart(todayIso());
  const now = w.start === thisWeek ? null : h("button", { class: "tk-btn" }, "This week");
  now?.addEventListener("click", () => go(thisWeek));
  const avgTile = (key: string, label: string, ic: string) => {
    const tg = target.get(key);
    return tile({ label: `${label}, daily average`, value: w.days_logged ? amt(w.average[key] ?? 0, unit.get(key) ?? "") : "—", icon: icon(ic),
      sub: tg ? `target ${DIRECTION[tg.direction]} ${amt(tg.amount, tg.unit)}` : undefined, tone: "accent" });
  };
  const f = (t: Record<string, number> | null, k: string) => (t ? amt(t[k] ?? 0, unit.get(k) ?? "") : "—");
  return [
    h("div", { class: "fn-row fn-controls" }, prev, h("strong", {}, `Week of ${day(w.start)}`), next, now,
      h("span", { class: "fn-muted" }, `${w.days_logged} of 7 days logged`)),
    tiles(avgTile("calories", "Calories", "flame"), avgTile("protein", "Protein", "egg"), avgTile("carbs", "Carbs", "wheat"), avgTile("fat", "Fat", "drop")),
    logWeek(w, recipes, foods),
    section("The week, day by day", table({
      columns: ["Day", "Calories", "Protein", "Carbs", "Fat"],
      rows: w.days.map((d) => [
        h("a", { href: `#day/${d.date}` }, weekday(d.date), d.totals ? null : h("small", { class: "fn-sub" }, "Not logged")),
        f(d.totals, "calories"), f(d.totals, "protein"), f(d.totals, "carbs"), f(d.totals, "fat"),
      ]),
    })),
    section(h("span", {}, icon("target", 16), " Targets, against this week's daily average"), ...targetRows(w.targets, ns)),
  ];
}

/** Log into the week shown: a recipe portion (or a saved food), on one day or every day of the week. */
function logWeek(w: Week, recipes: Recipe[], foods: Food[]): HTMLElement {
  const live = recipes.filter((r) => !r.archived);
  const portions = new Set(recipes.map((r) => r.food_id));
  const others = foods.filter((f) => !portions.has(f.id));
  const title = h("span", {}, icon("plus", 16), " Log from your recipes");
  if (!live.length && !others.length) return section(title, h("p", { class: "fn-muted" }, "Add a recipe on the Recipes tab first."));
  const kcal = (n: Record<string, number | undefined>) => (n.calories != null ? ` · ${num(n.calories)} kcal` : " · no values yet");
  const what = h("select", { class: "fn-input", "aria-label": "What you ate" },
    live.length ? h("optgroup", { label: "Recipes, per portion" }, ...live.map((r) => h("option", { value: String(r.food_id) }, r.name + kcal(r.per_portion)))) : null,
    others.length ? h("optgroup", { label: "Saved foods, per serving" }, ...others.map((f) => h("option", { value: String(f.id) }, f.name + kcal(f.nutrients)))) : null);
  const today = todayIso();
  const when = h("select", { class: "fn-input", "aria-label": "Day" },
    h("option", { value: "all" }, "Every day this week"), ...w.days.map((d) => h("option", { value: d.date }, weekday(d.date))));
  when.value = w.days.some((d) => d.date === today) ? today : w.start;
  const count = h("input", { class: "fn-input", inputmode: "decimal", value: "1", size: "4", "aria-label": "Portions" });
  const add = button({ label: "Log", variant: "primary", onClick: async () => {
    const servings = parseNum(count.value) ?? 1;
    const dates = when.value === "all" ? w.days.map((d) => d.date) : [when.value];
    try { for (const date of dates) await api.log({ food_id: Number(what.value), servings, date }); }
    catch (e) { alert((e as Error).message); }
  } });
  return section(title, h("div", { class: "fn-row fn-addrow" }, what, count, h("span", { class: "fn-muted" }, "portions on"), when, add),
    h("p", { class: "fn-muted fn-note" }, "\"Every day\" logs it on all seven days, for a breakfast you prep for the whole week. A recipe with no values yet counts as nothing; give it values on its page."));
}

const weekday = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });

/** Every week with anything logged, to compare baselines over time. */
function pastWeeks(weeks: WeekSummary[], shown: string): HTMLElement | null {
  if (!weeks.length) return null;
  return section(`Baseline weeks (${weeks.length})`, table({
    columns: ["Week of", "Days logged", "Calories", "Protein", "Carbs", "Fat"],
    rows: weeks.map((x) => {
      const pick = h("a", { href: "#food", class: x.start === shown ? "fn-strong" : "" }, day(x.start));
      pick.addEventListener("click", (e) => { e.preventDefault(); weekOf = x.start; rerender(); });
      return [pick, `${x.days_logged} of 7`, amt(x.average.calories ?? 0, "kcal"), amt(x.average.protein ?? 0, "g"), amt(x.average.carbs ?? 0, "g"), amt(x.average.fat ?? 0, "g")];
    }),
  }));
}

const rerender = () => window.dispatchEvent(new Event("fn-rerender"));

const SOURCE_WORD: Record<Source["kind"], string> = { label: "Label", usda: "USDA", web: "Web", manual: "Typed in" };
const sourcePills = (kinds: string | null) => h("span", { class: "fn-row fn-tight" },
  ...(kinds ? kinds.split(",") : []).map((k) => h("span", { class: `fn-pill fn-pill-sm fn-src fn-src-${k}` }, SOURCE_WORD[k as Source["kind"]] ?? k)));

function library(foods: Food[]): HTMLElement {
  const toggle = h("label", { class: "fn-check" }, h("input", { type: "checkbox", ...(showArchived ? { checked: "" } : {}) }), " Show archived");
  toggle.querySelector("input")!.addEventListener("change", (e) => { showArchived = (e.target as HTMLInputElement).checked; rerender(); });
  const f = (n: number | undefined, u: string) => (n == null ? "—" : amt(n, u));
  return section(h("span", { class: "fn-grow" }, `Library (${foods.length})`, toggle),
    foods.length ? table({
      columns: ["Food", "Serving", "Calories", "Protein", "Carbs", "Fat", "Values from", "Logged", ""],
      rows: foods.map((x) => [
        h("div", { class: x.archived ? "fn-off" : "" }, h("a", { href: `#food/${x.id}` }, x.name), x.brand ? h("small", { class: "fn-sub" }, x.brand) : null),
        x.serving_size ?? "—",
        f(x.nutrients.calories, "kcal"), f(x.nutrients.protein, "g"), f(x.nutrients.carbs, "g"), f(x.nutrients.fat, "g"),
        sourcePills(x.source_kinds),
        x.times_logged ? `${x.times_logged}× · ${day(x.last_logged)}` : "Never",
        quickAdd(x),
      ]),
      sortable: true,
    }) : muted("No foods yet. Send Claude a photo of a nutrition label, or add one below."));
}

function quickAdd(f: Food): HTMLElement {
  const b = h("button", { class: "fn-x fn-plus", title: `Log 1 × ${f.name} today`, "aria-label": `Log 1 × ${f.name} today` }, icon("plus", 15));
  b.addEventListener("click", () => api.log({ food_id: f.id, servings: 1, date: todayIso() }).catch((e) => alert(e.message)));
  return b;
}

/** Save a food by hand: details plus the common label values. Claude fills in the rest from a label or USDA. */
function addFood(ns: Nutrient[]): HTMLElement {
  const field = (ph: string, mode = "text") => h("input", { class: "fn-input", placeholder: ph, inputmode: mode, "aria-label": ph });
  const name = field("Name"), brand = field("Brand (optional)"), serving = field("Serving, e.g. 1 cup (240 mL)"), grams = field("Grams per serving", "decimal");
  const common = ["calories", "protein", "carbs", "fat", "fiber", "sugar", "sodium"].map((k) => ns.find((n) => n.key === k)).filter((n): n is Nutrient => !!n);
  const values = common.map((n) => [n.key, field(`${n.name} (${n.unit})`, "decimal")] as const);
  const save = button({ label: "Save food", variant: "primary", onClick: async () => {
    if (!name.value.trim()) return name.focus();
    try {
      const nutrients = Object.fromEntries(values.map(([k, i]) => [k, parseNum(i.value.trim())]).filter(([, v]) => v != null));
      const { id } = await send<{ id: number }>("POST", "/api/foods", {
        name: name.value.trim(), brand: brand.value.trim() || null, serving_size: serving.value.trim() || null,
        serving_grams: parseNum(grams.value.trim()), nutrients, source: { kind: "manual" },
      });
      location.hash = `#food/${id}`;
    } catch (e) { alert((e as Error).message); }
  } });
  return section("Add a food by hand",
    h("p", { class: "fn-muted fn-note" }, "Per serving. For a packaged food it's easier to photograph the label and let Claude file it, so every value keeps its source."),
    h("div", { class: "fn-form-grid" }, name, brand, serving, grams, ...values.map(([, i]) => i)), save);
}

// --- one food ---

export const FoodDetailView = (): View => ({
  async mount(el) {
    const id = Number(location.hash.match(/^#food\/(\d+)/)?.[1]);
    const [f, ns] = await Promise.all([api.food(id), api.nutrients()]);
    const patch = (body: object) => send("PATCH", `/api/foods/${id}`, body);
    const text = (col: keyof FoodDetail, label: string, numeric = false) => h("div", { class: "fn-fact" }, h("span", {}, label),
      editable({ value: (f[col] as string | number | null) ?? "", display: f[col] == null || f[col] === "" ? "Add" : String(f[col]), empty: f[col] == null,
        type: numeric ? "number" : "text", save: (v) => patch({ [col]: numeric ? parseNum(v) : v || null }) }));
    const archive = button({ label: f.archived ? "Unarchive" : "Archive", onClick: () => patch({ archived: f.archived ? 0 : 1 }).catch((e) => alert(e.message)) });
    const del = f.recent_log.length ? null : button({ label: "Delete", variant: "danger", onClick: async () => {
      if (!confirm(`Delete ${f.name}? It has never been logged.`)) return;
      await send("DELETE", `/api/foods/${id}`).then(() => { location.hash = "#foods"; }).catch((e) => alert(e.message));
    } });
    const byId = new Map(f.sources.map((s) => [s.id, s]));
    el.replaceChildren(
      h("a", { class: "fn-back", href: f.recipe ? `#recipe/${f.recipe.id}` : "#foods" }, icon("left", 14), f.recipe ? ` Recipe: ${f.recipe.name}` : " Saved foods"),
      pageHead(f.name, [f.brand, f.serving_size && `per ${f.serving_size}`, f.archived ? "archived" : null].filter(Boolean).join(" · ") || undefined),
      section("Details", h("div", { class: "fn-facts" },
        text("name", "Name"), text("brand", "Brand"), text("serving_size", "Serving (as printed)"), text("serving_grams", "Grams per serving", true),
        text("servings_per_container", "Servings per container", true), text("upc", "Barcode"), text("notes", "Notes")),
        h("div", { class: "fn-row" }, archive, del)),
      section(`Per serving (${f.values.length} values)`,
        f.values.length ? table({
          columns: ["Nutrient", "Amount", "From"],
          rows: f.values.map((v) => [v.name,
            editable({ value: v.amount, display: amt(v.amount, v.unit), type: "number",
              save: (x) => patch({ nutrients: { [v.nutrient]: parseNum(x) }, source: { kind: "manual" } }) }),
            sourceCell(v.source_id == null ? null : byId.get(v.source_id) ?? null)]),
        }) : muted("No values yet."),
        addValue(ns.filter((n) => !f.values.some((v) => v.nutrient === n.key)), patch)),
      section(`Logged (${f.recent_log.length}${f.recent_log.length === 30 ? "+" : ""})`, f.recent_log.length
        ? table({ columns: ["Day", "Meal", "Servings"], rows: f.recent_log.map((l) => [h("a", { href: `#day/${l.date}` }, day(l.date)), l.meal ? cap(l.meal) : "—", num(l.servings, 2)]) })
        : muted("Never logged.")),
    );
  },
});

function sourceCell(s: Source | null): Node {
  if (!s) return muted("—");
  const pill = h("span", { class: `fn-pill fn-pill-sm fn-src fn-src-${s.kind}` }, SOURCE_WORD[s.kind]);
  const href = s.kind === "label" && s.document_id && s.has_file ? `/api/documents/${s.document_id}/file`
    : s.kind === "usda" && s.fdc_id ? `https://fdc.nal.usda.gov/food-details/${encodeURIComponent(s.fdc_id)}/nutrients`
    : s.kind === "web" && s.url ? s.url : null;
  const what = s.kind === "label" ? (s.document ?? (s.document_id ? `Document #${s.document_id}` : "Label photo")) : s.kind === "usda" ? `FoodData Central ${s.fdc_id}` : s.kind === "web" ? s.url : "Entered by hand";
  const body = href ? h("a", { class: "fn-srclink", href, target: "_blank", rel: "noopener noreferrer" }, pill) : h("span", { tabindex: "0" }, pill);
  return withTip(body, () => [h("strong", {}, SOURCE_WORD[s.kind]), h("div", { class: "fn-tip-sub fn-wrap" }, what ?? ""),
    s.note ? h("p", { class: "fn-tip-note" }, s.note) : null, h("div", { class: "fn-tip-foot" }, `Recorded ${day(s.recorded_at)}`)]);
}

function addValue(missing: Nutrient[], patch: (b: object) => Promise<unknown>): HTMLElement | null {
  if (!missing.length) return null;
  const which = h("select", { class: "fn-input", "aria-label": "Nutrient" }, ...missing.map((n) => h("option", { value: n.key }, `${n.name} (${n.unit})`)));
  const amount = h("input", { class: "fn-input", inputmode: "decimal", placeholder: "Amount", "aria-label": "Amount", size: "8" });
  const add = button({ label: "Add value", onClick: async () => {
    const n = parseNum(amount.value.trim());
    if (n == null) return amount.focus();
    await patch({ nutrients: { [which.value]: n }, source: { kind: "manual" } }).catch((e) => alert(e.message));
  } });
  return h("div", { class: "fn-row fn-addrow" }, which, amount, add);
}

