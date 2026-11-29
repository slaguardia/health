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
// It also names the tab after the page and, after a navigation, moves keyboard and
// screen-reader focus to the new page's heading.
let shown: Node[] = [];
let seq = 0;
let first = true;
const settle = (el: HTMLElement, moved: boolean) => {
  const title = el.querySelector("h1")?.textContent?.trim();
  document.title = title && title !== "health" ? `${title} · health` : "health";
  if (!moved) return;
  const h1 = el.querySelector<HTMLElement>("h1");
  if (h1) { h1.tabIndex = -1; h1.focus({ preventScroll: true }); }
};
const smooth = (factory: () => View): (() => View) => () => ({
  async mount(el) {
    // The page-enter animation is only for new pages, not the old one put back meanwhile.
    el.classList.remove("fn-enter");
    el.replaceChildren(...shown);
    const mine = ++seq;
    const next = document.createElement("div");
    await factory().mount(next);
    if (mine !== seq) return;
    shown = Array.from(next.childNodes);
    el.replaceChildren(...shown);
    el.classList.add("fn-enter");
    window.scrollTo(0, 0);
    settle(el, !first);
    first = false;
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
    label.className = "fn-navlabel";
    label.textContent = a.textContent;
    if (a.getAttribute("href") === "#documents") label.dataset.short = "Docs";
    if (a.getAttribute("href") === "#supplements") label.dataset.short = "Supps";
    if (a.getAttribute("href") === "#me") label.dataset.short = "Me";
    if (a.getAttribute("href") === "#") label.dataset.short = "Home";
    a.replaceChildren(icon(icons[a.getAttribute("href") ?? ""] ?? "home", 18), label);
  }
  // Food's sub-pages sit under it in the side nav, in a section that collapses (remembered
  // on this device). On a phone they're tabs on the page instead.
  const sub: [string, string, RegExp][] = [["#food", "Weekly plan", /^(food$|day\/)/], ["#recipes", "Recipes", /^recipes?(\/|$)/], ["#foods", "Saved foods", /^(foods$|food\/)/]];
  // Two inner boxes so the section can slide shut (a grid row animating to 0fr).
  const subnav = document.createElement("div");
  subnav.className = "fn-subnav";
  subnav.id = "fn-food-pages";
  const clip = document.createElement("div");
  clip.className = "fn-subnav-clip";
  const list = document.createElement("div");
  list.className = "fn-subnav-list";
  for (const [href, label] of sub) {
    const a = document.createElement("a");
    a.href = href;
    a.textContent = label;
    list.append(a);
  }
  clip.append(list);
  subnav.append(clip);
  const food = document.querySelector<HTMLAnchorElement>('.cap-nav a[href="#food"]');
  if (food) {
    const group = document.createElement("div");
    group.className = "fn-navgroup";
    const toggle = document.createElement("button");
    toggle.type = "button";
    toggle.className = "fn-navtoggle";
    toggle.setAttribute("aria-controls", subnav.id);
    toggle.append(icon("chev", 16));
    const KEY = "fn-nav-food-collapsed";
    const setOpen = (open: boolean) => {
      subnav.classList.toggle("fn-closed", !open);
      toggle.setAttribute("aria-expanded", String(open));
      toggle.setAttribute("aria-label", open ? "Hide Food pages" : "Show Food pages");
      toggle.title = open ? "Hide Food pages" : "Show Food pages";
    };
    let collapsed = false;
    try { collapsed = localStorage.getItem(KEY) === "1"; } catch { /* storage blocked: start open */ }
    setOpen(!collapsed);
    toggle.addEventListener("click", () => {
      const open = subnav.classList.contains("fn-closed");
      setOpen(open);
      try { localStorage.setItem(KEY, open ? "0" : "1"); } catch { /* not remembered, that's fine */ }
    });
    food.replaceWith(group);
    group.append(food, toggle, subnav);
  }
  // A skip link for keyboards and screen readers. The router owns the hash, so it moves focus by hand.
  const main = document.querySelector<HTMLElement>(".tk-content");
  if (main) {
    main.id = "fn-main";
    main.tabIndex = -1;
    const skip = document.createElement("a");
    skip.className = "fn-skip";
    skip.href = "#fn-main";
    skip.textContent = "Skip to content";
    skip.addEventListener("click", (e) => {
      e.preventDefault();
      const to = main.querySelector<HTMLElement>("h1") ?? main;
      to.tabIndex = -1;
      to.focus();
    });
    document.body.prepend(skip);
  }
  const brand = document.querySelector(".brand");
  const logo = document.createElement("img");
  logo.src = "/icon-192.png";
  logo.alt = "";
  if (brand) {
    const word = document.createElement("span");
    word.className = "fn-brand-word";
    word.textContent = brand.textContent;
    brand.replaceChildren(logo, word);
  }
  railToggle();
  const lit: [string, RegExp][] = [["#", /^$/], ["#food", /^((food|day|recipe)\/|foods$|recipes$)/], ["#labs", /^marker\//]];
  const sync = () => {
    const path = location.hash.replace(/^#/, "");
    for (const [href, re] of lit) document.querySelector(`.cap-nav a[href="${href}"]:not(.fn-subnav a)`)?.classList.toggle("fn-home-on", re.test(path));
    subnav.querySelectorAll("a").forEach((a, i) => a.classList.toggle("fn-sub-on", sub[i][2].test(path)));
  };
  window.addEventListener("hashchange", sync);
  sync();
}

// On wider screens the sidebar folds down to an icon rail (remembered on this device).
// Labels stay in the page for screen readers; a hover title names each icon while folded.
function railToggle(): void {
  const side = document.querySelector<HTMLElement>(".cap-side");
  if (!side) return;
  side.id = "fn-side";
  const KEY = "fn-side-rail";
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "fn-railtoggle";
  btn.setAttribute("aria-controls", side.id);
  const text = document.createElement("span");
  btn.append(icon("sidebar", 18), text);
  const links = Array.from(side.querySelectorAll<HTMLAnchorElement>(".cap-nav a:not(.fn-subnav a)"));
  const set = (rail: boolean) => {
    document.documentElement.classList.toggle("fn-rail", rail);
    btn.setAttribute("aria-expanded", String(!rail));
    text.textContent = rail ? "Expand sidebar" : "Collapse sidebar";
    btn.title = rail ? "Expand sidebar" : "Collapse sidebar";
    for (const a of links) {
      if (rail) a.title = a.textContent ?? "";
      else a.removeAttribute("title");
    }
  };
  let rail = false;
  try { rail = localStorage.getItem(KEY) === "1"; } catch { /* storage blocked: start open */ }
  set(rail);
  btn.addEventListener("click", () => {
    rail = !rail;
    set(rail);
    try { localStorage.setItem(KEY, rail ? "1" : "0"); } catch { /* not remembered, that's fine */ }
  });
  side.append(btn);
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
  content.classList.remove("fn-enter");
  content.replaceChildren(...shown);
  settle(content, false);
}
startLive(rerender);
// A view's own controls (a chart's window or nutrient) ask for a redraw the same way.
window.addEventListener("fn-rerender", () => rerender().catch((e) => console.error(e)));
