// Click-to-edit values. A value renders as text; clicking swaps in an input.
// Enter or blur saves, Esc cancels. The server's change event then refreshes the view.
import { h } from "./fmt";

export type EditOpts = {
  value: string | number | null;
  display: string | Node;
  type?: "number" | "text" | "date" | "select" | "textarea";
  options?: { value: string; label: string }[];
  placeholder?: string;
  /** Highlight it as information still to fill in. */
  missing?: boolean;
  /** The display is a placeholder ("Add note"), shown faint. */
  empty?: boolean;
  save: (v: string) => Promise<unknown>;
};

export function editable(o: EditOpts): HTMLElement {
  const span = h("span", { class: `fn-edit${o.missing ? " fn-missing" : ""}${o.empty ? " fn-edit-empty" : ""}`, tabindex: "0", role: "button", title: "Click to edit" }, o.display);
  if (typeof o.display === "string") span.setAttribute("aria-label", `${o.display}, edit`);
  const open = () => {
    let input: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;
    if (o.type === "textarea") {
      // Several lines: Enter is a new line; Cmd/Ctrl+Enter or leaving the box saves.
      input = h("textarea", { class: "fn-input fn-textarea", rows: "4", placeholder: o.placeholder ?? "" });
      input.value = o.value == null ? "" : String(o.value);
    } else if (o.type === "select") {
      input = h("select", { class: "fn-input" });
      for (const opt of o.options ?? []) {
        const el = h("option", { value: opt.value }, opt.label);
        if (String(o.value) === opt.value) el.selected = true;
        input.append(el);
      }
    } else {
      input = h("input", {
        class: "fn-input",
        type: o.type === "date" ? "date" : "text",
        inputmode: o.type === "number" ? "decimal" : "text",
        placeholder: o.placeholder ?? "",
      });
      input.value = o.value == null ? "" : String(o.value);
    }
    let done = false;
    const finish = async (commit: boolean) => {
      if (done) return;
      done = true;
      const v = input.value.trim();
      if (!commit || v === (o.value == null ? "" : String(o.value))) return input.replaceWith(span);
      input.disabled = true;
      try {
        await o.save(v);
        span.textContent = "…";
        input.replaceWith(span);
      } catch (e) {
        alert(`Couldn't save: ${(e as Error).message}`);
        input.replaceWith(span);
      }
    };
    input.addEventListener("keydown", (e) => {
      const k = (e as KeyboardEvent).key;
      if (k === "Enter" && (o.type !== "textarea" || (e as KeyboardEvent).metaKey || (e as KeyboardEvent).ctrlKey)) finish(true);
      if (k === "Escape") finish(false);
    });
    input.addEventListener("blur", () => finish(true));
    if (o.type === "select") input.addEventListener("change", () => finish(true));
    span.replaceWith(input);
    input.focus();
    if (input instanceof HTMLInputElement) input.select();
  };
  span.addEventListener("click", open);
  span.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open(); } });
  return span;
}

/** "1,234.5" / "142 g" → 1234.5 / 142; "" → null. Throws on junk. */
export function parseNum(v: string): number | null {
  if (!v) return null;
  const n = Number(v.replace(/,/g, "").replace(/\s*(kcal|mcg|mg|g)\s*$/i, "").trim());
  if (Number.isNaN(n)) throw new Error(`"${v}" isn't a number`);
  return n;
}
