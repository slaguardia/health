import "@brainbot/web-toolkit/base.css";
import "@brainbot/web-toolkit/components.css";
import "./style.css";
import { mountApp, type View } from "@brainbot/web-toolkit/shell";
import { registerSW } from "@brainbot/web-toolkit/pwa";
import { DayView } from "./views/today";
import { HomeView } from "./views/home";
import { FoodDetailView, FoodsView, FoodView, RecipesView } from "./views/food";
import { RecipeView } from "./views/recipe";
import { LabsView, MarkerView } from "./views/labs";
import { DocumentsView } from "./views/documents";
import { LogView } from "./views/log";
import { BacklogView } from "./views/backlog";
import { SupplementsView } from "./views/supplements";
import { AboutMeView } from "./views/me";
import { startLive } from "./live";
import { icon } from "./icons";

const routes: Record<string, () => View> = {
  "": HomeView,
  "day/": DayView,
  "food": FoodView,
  "food/": FoodDetailView,
  "foods": FoodsView,
  "recipes": RecipesView,
  "recipe/": RecipeView,
  "labs": LabsView,
  "marker/": MarkerView,
  "supplements": SupplementsView,
  "me": AboutMeView,
  "documents": DocumentsView,
  "backlog": BacklogView,
  "log": LogView,
};

// The shell empties the page before a view has fetched its data, which flashes blank on
// every navigation. Each view instead puts the last page back at once (same task, so no
// paint in between), builds the next page offscreen, and swaps it in when it's ready.
let shown: Node[] = [];
let seq = 0;
const smooth = (factory: () => View): (() => View) => () => ({
  async mount(el) {
    el.replaceChildren(...shown);
    const mine = ++seq;
    const next = document.createElement("div");
    await factory().mount(next);
    if (mine !== seq) return;
    shown = Array.from(next.childNodes);
    el.replaceChildren(...shown);
    window.scrollTo(0, 0);
  },
});

mountApp(Object.fromEntries(Object.entries(routes).map(([k, f]) => [k, smooth(f)])), {
  title: "health",
  layout: "sidebar",
  nav: [
    { label: "Check-in", href: "#" },
    { label: "Food", href: "#food" },
    { label: "Labs", href: "#labs" },
    { label: "Supplements", href: "#supplements" },
    { label: "About me", href: "#me" },
    { label: "Documents", href: "#documents" },
    { label: "Backlog", href: "#backlog" },
    { label: "Log", href: "#log" },
  ],
});
registerSW();
decorateChrome();

// Icons on the nav pills + the app icon beside the wordmark, and keep "Check-in" lit on
// its route (the shell doesn't mark the "" route as current), Food on its sub-pages, a food, a day or a recipe, Labs on a marker.
function decorateChrome(): void {
  const icons: Record<string, string> = { "#": "home", "#food": "apple", "#labs": "flask", "#supplements": "pill", "#me": "user", "#documents": "file", "#backlog": "list", "#log": "clock" };
  for (const a of Array.from(document.querySelectorAll<HTMLAnchorElement>(".cap-nav a"))) {
    // The label goes in a span so the phone tab bar can swap in a shorter word where it has one.
    const label = document.createElement("span");
    label.textContent = a.textContent;
    if (a.getAttribute("href") === "#documents") label.dataset.short = "Docs";
    if (a.getAttribute("href") === "#supplements") label.dataset.short = "Supps";
    if (a.getAttribute("href") === "#me") label.dataset.short = "Me";
    if (a.getAttribute("href") === "#") label.dataset.short = "Home";
    a.replaceChildren(icon(icons[a.getAttribute("href") ?? ""] ?? "home", 18), label);
  }
  // Food's sub-pages sit under it in the side nav (on a phone, as tabs on the page instead).
  const sub: [string, string, RegExp][] = [["#food", "Weeks", /^(food$|day\/)/], ["#recipes", "Recipes", /^recipes?(\/|$)/], ["#foods", "Saved foods", /^(foods$|food\/)/]];
  const subnav = document.createElement("div");
  subnav.className = "fn-subnav";
  for (const [href, label] of sub) {
    const a = document.createElement("a");
    a.href = href;
    a.textContent = label;
    subnav.append(a);
  }
  document.querySelector('.cap-nav a[href="#food"]')?.after(subnav);
  const brand = document.querySelector(".brand");
  const logo = document.createElement("img");
  logo.src = "/icon-192.png";
  logo.alt = "";
  brand?.prepend(logo);
  const lit: [string, RegExp][] = [["#", /^$/], ["#food", /^((food|day|recipe)\/|foods$|recipes$)/], ["#labs", /^marker\//]];
  const sync = () => {
    const path = location.hash.replace(/^#/, "");
    for (const [href, re] of lit) document.querySelector(`.cap-nav > a[href="${href}"]`)?.classList.toggle("fn-home-on", re.test(path));
    subnav.querySelectorAll("a").forEach((a, i) => a.classList.toggle("fn-sub-on", sub[i][2].test(path)));
  };
  window.addEventListener("hashchange", sync);
  sync();
}

// Same longest-prefix match as the shell, so a live refresh re-renders the view on screen.
async function rerender(): Promise<void> {
  const path = location.hash.replace(/^#/, "");
  const key = Object.keys(routes).filter((k) => path.startsWith(k)).sort((a, b) => b.length - a.length)[0] ?? "";
  const content = document.querySelector<HTMLElement>(".tk-content");
  if (!content) return;
  const next = document.createElement("div");
  await routes[key]().mount(next);
  shown = Array.from(next.childNodes);
  content.replaceChildren(...shown);
}
startLive(rerender);
// A view's own controls (a chart's window or nutrient) ask for a redraw the same way.
window.addEventListener("fn-rerender", () => rerender().catch((e) => console.error(e)));
