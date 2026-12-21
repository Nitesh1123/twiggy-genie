import type { Dish } from "@/lib/eligibility";
// Only the labeled preference preview imports these fictional dishes. Never seed them.
export const samples: Dish[] = [
  {
    name: "Paneer Butter Masala",
    pricePaise: 28000,
    kind: "veg",
    jain: false,
    allergens: ["milk", "cashews"],
  },
  {
    name: "Veg Dum Biryani",
    pricePaise: 24000,
    kind: "veg",
    jain: false,
    allergens: ["milk"],
  },
  {
    name: "Peanut Hakka Noodles",
    pricePaise: 21000,
    kind: "veg",
    jain: false,
    allergens: ["peanuts", "soy", "gluten"],
  },
  {
    name: "Chicken Tikka",
    pricePaise: 36000,
    kind: "meat",
    jain: false,
    allergens: ["milk"],
  },
  {
    name: "Egg Fried Rice",
    pricePaise: 19000,
    kind: "egg",
    jain: false,
    allergens: ["eggs", "soy"],
  },
  {
    name: "Jain Veg Momos",
    pricePaise: 16000,
    kind: "veg",
    jain: true,
    allergens: ["gluten"],
  },
];
