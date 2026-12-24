import { normalize } from "@/lib/preferences";
import type { Menu } from "@/lib/commerce";

// One typo per long token. Short words must match exactly.
function close(a: string, b: string) {
  if (a === b) return true;
  if (Math.min(a.length, b.length) < 4 || Math.abs(a.length - b.length) > 1)
    return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  if (a.length !== b.length)
    return (
      a.slice(i + Number(a.length > b.length)) ===
      b.slice(i + Number(b.length > a.length))
    );
  return (
    a.slice(i + 1) === b.slice(i + 1) ||
    (a[i] === b[i + 1] &&
      a[i + 1] === b[i] &&
      a.slice(i + 2) === b.slice(i + 2))
  );
}

// Read-only. The input is already scoped to open, eligible menus. Never
// spell-correct exclusions, infer a person's diet, or choose between spellings.
export function nearbyDishes(menus: Menu[], query: string) {
  const terms = normalize(query).split(" ");
  if (terms.length > 5 || !terms.every((w) => /^[a-z]+$/.test(w))) return [];
  const spellings = new Set<string>();
  const matches = menus
    .map((m) => ({
      ...m,
      items: m.items.filter((d) => {
        const words = normalize(d.name).split(/\W+/);
        for (let i = 0; i <= words.length - terms.length; i++) {
          if (terms.every((t, j) => close(t, words[i + j]))) {
            spellings.add(words.slice(i, i + terms.length).join(" "));
            return true;
          }
        }
        return false;
      }),
    }))
    .filter((m) => m.items.length);
  return spellings.size === 1 ? matches : [];
}
