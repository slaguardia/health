import type { View } from "@brainbot/web-toolkit/shell";
import { button, table } from "@brainbot/web-toolkit/components";
import { api, send, type Food, type Recipe, type RecipeDetail, type Totals } from "../api";
import { amt, day, h, num, todayIso, parseNum } from "../fmt";
import { editable } from "@brainbot/web-toolkit/soft";
import { icon } from "../icons";
import { grid2, muted, pageHead, removeBtn, section } from "../ui";
import { macros } from "./today";

const KINDS = ["Breakfast", "Lunch", "Dinner", "Main", "Side", "Salad", "Soup", "Sauce / Dressing", "Snack", "Drink", "Baking", "Dessert"];

/** One recipe: what's written, the ingredients linked for nutrition, and one portion's values. */
export const RecipeView = (): View => ({
  async mount(el) {
    const id = Number(location.hash.match(/^#recipe\/(\d+)/)?.[1]);
    const [r, foods] = await Promise.all([api.recipe(id), api.foods()]);
    const patch = (body: object) => send("PATCH", `/api/recipes/${id}`, body);
    const fact = (key: keyof RecipeDetail, label: string, opts: { numeric?: boolean; placeholder?: string } = {}) => h("div", { class: "fn-fact" }, h("span", {}, label),
      editable({ value: (r[key] as string | number | null) ?? "", display: r[key] == null || r[key] === "" ? "Add" : String(r[key]), empty: r[key] == null || r[key] === "",
        type: opts.numeric ? "number" : "text", placeholder: opts.placeholder, save: (v) => patch({ [key]: opts.numeric ? parseNum(v) : v || null }) }));
    const prose = (key: "ingredients" | "method" | "notes", hint: string) => h("div", { class: "fn-prose" },
      editable({ value: r[key] ?? "", display: r[key] ? asList(r[key]!, key === "method") : hint, empty: !r[key], type: "textarea", save: (v) => patch({ [key]: v || null }) }));
    const archive = button({ label: r.archived ? "Unarchive" : "Archive", onClick: () => patch({ archived: r.archived ? 0 : 1 }).catch((e) => alert(e.message)) });
    const del = r.times_logged ? null : button({ label: "Delete", variant: "danger", onClick: async () => {
      if (!confirm(`Delete the recipe ${r.name}? It has never been logged.`)) return;
      await send("DELETE", `/api/recipes/${id}`).then(() => { location.hash = "#recipes"; }).catch((e) => alert(e.message));
    } });
    const logOne = button({ label: "Log a portion today", variant: "primary", onClick: () => api.log({ food_id: r.food_id, servings: 1, date: todayIso() }).catch((e) => alert(e.message)) });

    el.replaceChildren(
      h("a", { class: "fn-back", href: "#recipes" }, icon("left", 14), " Recipes"),
      pageHead(r.name, [r.kind, r.portions ? `makes ${num(r.portions)} portion${r.portions === 1 ? "" : "s"}` : null, r.archived ? "archived" : null].filter(Boolean).join(" · ") || undefined),
      section("Details", h("div", { class: "fn-facts" },
        fact("name", "Name"),
        h("div", { class: "fn-fact" }, h("span", {}, "Kind"), editable({ value: r.kind ?? "", display: r.kind ?? "Add", empty: !r.kind, type: "select",
          options: [{ value: "", label: "None" }, ...KINDS.map((k) => ({ value: k, label: k }))], save: (v) => patch({ kind: v || null }) })),
        fact("portions", "Portions per batch", { numeric: true, placeholder: "e.g. 4" }),
        fact("prep_time", "Prep time"), fact("cook_time", "Cook or chill time"),
        h("div", { class: "fn-fact" }, h("span", {}, "From"), r.url
          ? h("span", {}, h("a", { href: r.url, target: "_blank", rel: "noopener noreferrer" }, new URL(r.url).hostname.replace(/^www\./, "")), " ",
            editable({ value: r.url, display: "edit", save: (v) => patch({ url: v || null }) }))
          : editable({ value: "", display: "Add a link", empty: true, placeholder: "https://…", save: (v) => patch({ url: v || null }) })),
        fact("summary", "Summary")),
        h("div", { class: "fn-row" }, logOne, archive, del)),
      grid2(
        section("Ingredients", prose("ingredients", "Add ingredients, one per line, with amounts")),
        section("Method", prose("method", "Add the steps, one per line")),
      ),
      section("Notes", prose("notes", "Storage, swaps, what to add at serving…")),
      nutrition(r, foods),
    );
  },
});

/** One item per line, shown as bullets (or numbered steps). A blank line starts a new list; a line ending in ":" heads the next one. */
function asList(text: string, ordered: boolean): HTMLElement {
  const out = h("div", { class: "fn-list" });
  let list: HTMLElement | null = null;
  for (const raw of text.split("\n")) {
    const line = raw.trim().replace(/^([-*•]|\d+[.)])\s+/, "");
    if (!line) { list = null; continue; }
    if (line.endsWith(":")) { out.append(h("p", { class: "fn-list-head" }, line.slice(0, -1))); list = null; continue; }
    if (!list) out.append(list = h(ordered ? "ol" : "ul", {}));
    list.append(h("li", {}, line));
  }
  return out;
}

const MACROS = [["calories", "Calories", "kcal"], ["protein", "Protein", "g"], ["carbs", "Carbs", "g"], ["fat", "Fat", "g"]] as const;
const cells = (t: Totals) => MACROS.map(([k, , u]) => (t[k] == null ? "—" : amt(t[k], u)));

/** The linked ingredients, the batch total, and one portion: what a logged portion counts as. */
function nutrition(r: RecipeDetail, foods: Food[]): HTMLElement {
  const portion = Object.keys(r.per_portion).length
    ? h("p", { class: "fn-draw" }, h("b", {}, "One portion: "), macros(r.per_portion),
      r.items.length ? muted(` · worked out from the linked ingredients over ${num(r.portions ?? 0)} portions`) : muted(" · typed in on its food page"))
    : h("p", { class: "fn-muted" }, "No values for a portion yet.");
  const rows = r.items.map((i) => [
    h("div", {}, h("a", { href: `#food/${i.food_id}` }, i.name), i.note ? h("small", { class: "fn-sub" }, i.note) : null),
    editable({ value: i.servings, display: `${num(i.servings, 2)} × ${i.serving_size ?? "serving"}`, type: "number",
      save: (v) => send("PATCH", `/api/recipe-items/${i.id}`, { servings: parseNum(v) }) }),
    ...cells(i.nutrients),
    removeBtn(`${i.name} from this recipe`, () => send("DELETE", `/api/recipe-items/${i.id}`)),
  ]);
  if (r.items.length) rows.push([h("strong", {}, "Whole batch"), "", ...cells(r.batch).map((c) => h("strong", {}, c)), ""]);
  return section(h("span", {}, icon("flame", 16), " Nutrition"),
    portion,
    r.items.length ? table({ columns: ["Ingredient", "In the batch", "Calories", "Protein", "Carbs", "Fat", ""], rows })
      : h("p", { class: "fn-muted fn-note" }, "Link each ingredient to a saved food with how much goes into the whole batch, and set the portions; each portion's values are then worked out for you. ",
        "Until then a portion counts whatever is typed on ", h("a", { href: `#food/${r.food_id}` }, "its food page"), "."),
    r.items.length && !r.portions ? h("p", { class: "fn-missing fn-note" }, "Set the portions per batch to work out one portion.") : null,
    linkForm(r, foods),
    h("p", { class: "fn-muted fn-note" }, r.times_logged
      ? `Logged ${r.times_logged} time${r.times_logged === 1 ? "" : "s"}, last ${day(r.last_logged)}. `
      : "Not logged yet. ", h("a", { href: `#food/${r.food_id}` }, "The portion's food page →")));
}

function linkForm(r: RecipeDetail, foods: Food[]): HTMLElement {
  const listId = "fn-recipe-foods";
  const label = (f: Food) => `${f.name}${f.brand ? ` (${f.brand})` : ""}${f.serving_size ? `, per ${f.serving_size}` : ""}`;
  const usable = foods.filter((f) => f.id !== r.food_id);
  const pick = h("input", { class: "fn-input", list: listId, placeholder: "Saved food…", "aria-label": "Ingredient" });
  const opts = h("datalist", { id: listId }, ...usable.map((f) => h("option", { value: label(f) })));
  const servings = h("input", { class: "fn-input", inputmode: "decimal", value: "1", size: "4", "aria-label": "Servings in the batch" });
  const add = button({ label: "Link ingredient", onClick: async () => {
    const f = usable.find((f) => label(f) === pick.value);
    if (!f) return pick.focus();
    await send("POST", `/api/recipes/${r.id}/items`, { food_id: f.id, servings: parseNum(servings.value) ?? 1 }).catch((e) => alert(e.message));
  } });
  return h("div", { class: "fn-row fn-addrow" }, pick, opts, servings, h("span", { class: "fn-muted" }, "servings in the batch"), add);
}

/** The cookbook on the Food page: each recipe with a portion's values and a one-tap log. */
export function cookbook(list: Recipe[]): HTMLElement {
  const name = h("input", { class: "fn-input", placeholder: "New recipe name", "aria-label": "New recipe name" });
  const add = button({ label: "Add recipe", onClick: async () => {
    if (!name.value.trim()) return name.focus();
    try {
      const { id } = await send<{ id: number }>("POST", "/api/recipes", { name: name.value.trim() });
      location.hash = `#recipe/${id}`;
    } catch (e) { alert((e as Error).message); }
  } });
  name.addEventListener("keydown", (e) => { if (e.key === "Enter") add.click(); });
  return section(`Recipes (${list.length})`,
    list.length ? table({
      columns: ["Recipe", "Kind", "Portions", "One portion", ""],
      rows: list.map((r) => {
        const log = h("button", { class: "fn-x fn-plus", title: `Log a portion of ${r.name} today`, "aria-label": `Log a portion of ${r.name} today` }, icon("plus", 15));
        log.addEventListener("click", () => api.log({ food_id: r.food_id, servings: 1, date: todayIso() }).catch((e) => alert(e.message)));
        return [
          h("div", {}, h("a", { href: `#recipe/${r.id}` }, r.name), r.summary ? h("small", { class: "fn-sub fn-clamp" }, r.summary) : null),
          r.kind ?? "—", r.portions ? num(r.portions) : "—",
          Object.keys(r.per_portion).length ? macros(r.per_portion) : muted("No values yet"),
          log,
        ];
      }),
    }) : muted("No recipes yet. Add your meal prep below, or ask Claude to bring them in."),
    h("div", { class: "fn-row fn-addrow" }, name, add));
}
