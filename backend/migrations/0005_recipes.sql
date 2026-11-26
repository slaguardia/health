-- Recipes: the owner's cookbook, mostly meal prep. Each recipe has a food (one
-- portion) so a week of prepped meals logs like any other food. When ingredients
-- are linked to saved foods, the portion's values are worked out from them and
-- written onto that food; otherwise the food keeps whatever values it was given.
CREATE TABLE recipes (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  name        TEXT NOT NULL,
  kind        TEXT,                 -- Breakfast, Lunch, Dinner, Sauce…
  summary     TEXT,
  portions    REAL CHECK (portions IS NULL OR portions > 0),
  prep_time   TEXT,
  cook_time   TEXT,
  url         TEXT,
  ingredients TEXT,                 -- as written, one per line
  method      TEXT,                 -- one step per line
  notes       TEXT,
  food_id     INTEGER NOT NULL UNIQUE REFERENCES foods(id),
  archived    INTEGER NOT NULL DEFAULT 0,
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at  TEXT
);

-- Ingredients linked to saved foods, for the nutrition. A recipe's own food can't be one.
CREATE TABLE recipe_items (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  recipe_id INTEGER NOT NULL REFERENCES recipes(id) ON DELETE CASCADE,
  food_id   INTEGER NOT NULL REFERENCES foods(id),
  servings  REAL NOT NULL CHECK (servings > 0),
  note      TEXT
);
CREATE INDEX recipe_items_recipe ON recipe_items(recipe_id);
CREATE INDEX recipe_items_food ON recipe_items(food_id);
