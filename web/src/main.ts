import "@brainbot/web-toolkit/base.css";
import "@brainbot/web-toolkit/components.css";
import "@brainbot/web-toolkit/soft.css";
import "./style.css";
import type { View } from "@brainbot/web-toolkit/shell";
import { softApp } from "@brainbot/web-toolkit/soft";
import { registerSW, watchForUpdates } from "@brainbot/web-toolkit/pwa";
import { DayView } from "./views/today";
import { HomeView } from "./views/home";
import { FoodDetailView, FoodsView, FoodView, RecipesView } from "./views/food";
import { RecipeView } from "./views/recipe";
import { LabsView, MarkerView } from "./views/labs";
import { DocumentsView } from "./views/documents";
import { LogView } from "./views/log";
import { BacklogView } from "./views/backlog";
import { SupplementBankView, SupplementsView } from "./views/supplements";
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
  "supplements/bank": SupplementBankView,
  "me": AboutMeView,
  "documents": DocumentsView,
  "backlog": BacklogView,
  "log": LogView,
};

// The shared soft shell: icon sidebar that folds to a rail, Food's and Supplements'
// sub-pages in collapsible groups (tabs on the page on a phone), no blank flash between pages.
const { rerender } = softApp(routes, {
  title: "health",
  nav: [
    { label: "Check-in", href: "#", icon: icon("home", 18), short: "Home" },
    { label: "Food", href: "#food", icon: icon("apple", 18), match: /^((food|day|recipe)\/|foods$|recipes$)/, children: [
      { label: "Weekly plan", href: "#food", match: /^(food$|day\/)/ },
      { label: "Recipes", href: "#recipes", match: /^recipes?(\/|$)/ },
      { label: "Saved foods", href: "#foods", match: /^(foods$|food\/)/ },
    ] },
    { label: "Labs", href: "#labs", icon: icon("flask", 18), match: /^marker\// },
    { label: "Supplements", href: "#supplements", icon: icon("pill", 18), short: "Supps", match: /^supplements\//, children: [
      { label: "Routine", href: "#supplements", match: /^supplements$/ },
      { label: "Bank", href: "#supplements/bank", match: /^supplements\/bank/ },
    ] },
    { label: "About me", href: "#me", icon: icon("user", 18), short: "Me" },
    { label: "Documents", href: "#documents", icon: icon("file", 18), short: "Docs" },
    { label: "Backlog", href: "#backlog", icon: icon("list", 18) },
    { label: "Log", href: "#log", icon: icon("clock", 18) },
  ],
});
registerSW();
watchForUpdates();
startLive(rerender);
// A view's own controls (a chart's window or nutrient) ask for a redraw the same way.
window.addEventListener("fn-rerender", () => rerender().catch((e) => console.error(e)));
