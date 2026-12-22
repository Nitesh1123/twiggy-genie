"use client";

/**
 * Original Masala Atelier Food Visual System.
 *
 * Lightweight, hand-crafted inline SVG illustrations mapped deterministically
 * to the 8 official cuisines and 46 dish bases in Twiggy Genie (plus momos and
 * general Indian meals). Strictly illustrative — NEVER used to infer dietary,
 * Jain, spice, or allergen eligibility. Zero external image URLs, zero DOM IDs
 * inside SVGs (guaranteeing zero duplicate IDs across multi-card grids).
 */

export type FoodArtworkCategory =
  | "biryani"
  | "dosa"
  | "idli-vada"
  | "chaat"
  | "street-food"
  | "paneer"
  | "curry"
  | "thali"
  | "bowl"
  | "noodles"
  | "seafood"
  | "momos"
  | "dessert"
  | "indian-meal";

export const FOOD_ARTWORK_LABELS: Record<FoodArtworkCategory, string> = {
  biryani: "Illustrative saffron biryani handi artwork",
  dosa: "Illustrative crispy masala dosa artwork",
  "idli-vada": "Illustrative idli, vada and sambar artwork",
  chaat: "Illustrative Indian street chaat artwork",
  "street-food": "Illustrative pav bhaji and street snack artwork",
  paneer: "Illustrative spiced paneer curry artwork",
  curry: "Illustrative slow-simmered Indian curry artwork",
  thali: "Illustrative traditional brass thali artwork",
  bowl: "Illustrative wholesome grain and salad bowl artwork",
  noodles: "Illustrative wok-tossed Indo-Chinese bowl artwork",
  seafood: "Illustrative coastal spiced seafood artwork",
  momos: "Illustrative steamed dumplings artwork",
  dessert: "Illustrative Indian sweet bowl artwork",
  "indian-meal": "Illustrative Indian handi meal artwork",
};

const MATCHERS: readonly [FoodArtworkCategory, RegExp][] = [
  ["thali", /\bthali\b/i],
  ["momos", /\bmomo/i],
  ["dosa", /\bdosa\b/i],
  ["idli-vada", /\b(idli|medu vada|sambar|upma|uttapam|pongal)\b/i],
  [
    "chaat",
    /\b(pani puri|bhel|sprouts chaat|chaat|sev puri|dahi puri|papdi)\b/i,
  ],
  [
    "street-food",
    /\b(pav bhaji|vada pav|dabeli|kathi roll|roll|chole bhature|bhature|samosa|kachori|burger|pizza)\b/i,
  ],
  [
    "dessert",
    /\b(gulab jamun|rasmalai|custard|brownie|chikki|kheer|phirni|payasam|barfi|halwa|jalebi|laddu|kulfi|dessert|sweet)\b/i,
  ],
  ["seafood", /\b(crab|fish|prawn|shrimp|pomfret|surmai|seafood)\b/i],
  [
    "noodles",
    /\b(noodle|hakka|manchurian|kung pao|chowmein|schezwan|fried rice|chilli)\b/i,
  ],
  [
    "bowl",
    /\b(quinoa|salad|millet|khichdi|grilled chicken bowl|bowl|healthy)\b/i,
  ],
  ["biryani", /\b(biryani|pulao|lemon rice|jeera rice|rice)\b/i],
  ["paneer", /\bpaneer\b/i],
  [
    "curry",
    /\b(dal|makhani|butter chicken|rogan josh|chettinad|paratha|masala|curry|korma|tikka)\b/i,
  ],
];

const CUISINE_FALLBACKS: Record<string, FoodArtworkCategory> = {
  "south indian": "dosa",
  biryani: "biryani",
  "street food": "street-food",
  chinese: "noodles",
  healthy: "bowl",
  desserts: "dessert",
  "north indian": "curry",
  seafood: "seafood",
};

export function resolveDishArtworkCategory(
  dishName: string,
  cuisine?: string | null,
): FoodArtworkCategory {
  if (dishName) {
    for (const [category, pattern] of MATCHERS) {
      if (pattern.test(dishName)) return category;
    }
  }
  if (cuisine) {
    const normalized = cuisine.trim().toLowerCase();
    const direct = CUISINE_FALLBACKS[normalized];
    if (direct) return direct;
    for (const [key, cat] of Object.entries(CUISINE_FALLBACKS)) {
      if (normalized.includes(key)) return cat;
    }
  }
  return "indian-meal";
}

function BiryaniSvg() {
  return (
    <>
      {/* Tabletop shadow */}
      <ellipse cx="48" cy="76" rx="30" ry="7.5" fill="#E3D4C0" opacity="0.7" />
      {/* Copper handi body */}
      <path
        d="M20 46 C20 67, 32 76, 48 76 C64 76, 76 67, 76 46 Z"
        fill="#B84B24"
      />
      <path
        d="M23 50 C25 65, 34 72, 48 72 C62 72, 71 65, 73 50 Z"
        fill="#C95A2E"
      />
      {/* Brass rim & subtle sheen */}
      <ellipse cx="48" cy="46" rx="28" ry="11" fill="#D99B38" />
      <ellipse cx="48" cy="45" rx="24.5" ry="9" fill="#FFF8EE" />
      {/* Layered basmati rice mound */}
      <ellipse cx="48" cy="43" rx="22" ry="10.5" fill="#FFF2D6" />
      <path
        d="M28 43 C32 32, 64 32, 68 43 C62 49, 34 49, 28 43 Z"
        fill="#FCE3A6"
      />
      {/* Saffron streaks & caramelized onions */}
      <path
        d="M36 40 Q43 35 51 39"
        stroke="#DF7A17"
        strokeWidth="2.4"
        strokeLinecap="round"
        fill="none"
      />
      <path
        d="M44 45 Q52 41 60 44"
        stroke="#D46915"
        strokeWidth="2.1"
        strokeLinecap="round"
        fill="none"
      />
      <path
        d="M34 45 Q40 43 45 46"
        stroke="#8C3D18"
        strokeWidth="1.6"
        strokeLinecap="round"
        fill="none"
      />
      <path
        d="M52 38 Q57 36 61 40"
        stroke="#8C3D18"
        strokeWidth="1.5"
        strokeLinecap="round"
        fill="none"
      />
      {/* Rice grain highlights */}
      <circle cx="39" cy="42" r="1.1" fill="#FFFDF8" />
      <circle cx="49" cy="37" r="1.2" fill="#FFFDF8" />
      <circle cx="56" cy="43" r="1.1" fill="#FFFDF8" />
      <circle cx="43" cy="46" r="1" fill="#FFFDF8" />
      {/* Fresh mint sprig */}
      <ellipse
        cx="46"
        cy="34"
        rx="4.8"
        ry="2.6"
        transform="rotate(-22 46 34)"
        fill="#247A4E"
      />
      <ellipse
        cx="52.5"
        cy="34.5"
        rx="4.5"
        ry="2.4"
        transform="rotate(24 52.5 34.5)"
        fill="#2F9460"
      />
      {/* Rising steam wisps */}
      <path
        d="M39 24 C37 20, 41 17, 39 13"
        stroke="#C9A886"
        strokeWidth="1.6"
        strokeLinecap="round"
        fill="none"
        opacity="0.7"
      />
      <path
        d="M49 21 C47 17, 51 14, 49 10"
        stroke="#C9A886"
        strokeWidth="1.6"
        strokeLinecap="round"
        fill="none"
        opacity="0.75"
      />
      <path
        d="M58 24 C56 20, 60 17, 58 13"
        stroke="#C9A886"
        strokeWidth="1.5"
        strokeLinecap="round"
        fill="none"
        opacity="0.65"
      />
      {/* Brass handi band accent */}
      <path
        d="M23 56 Q48 63 73 56"
        stroke="#E4AF50"
        strokeWidth="1.6"
        fill="none"
        opacity="0.7"
      />
    </>
  );
}

function DosaSvg() {
  return (
    <>
      <ellipse cx="48" cy="74" rx="34" ry="8" fill="#E3D4C0" opacity="0.7" />
      {/* Steel plate + banana leaf */}
      <ellipse cx="48" cy="54" rx="35" ry="23" fill="#DDD7CE" />
      <ellipse cx="48" cy="53" rx="32" ry="20.5" fill="#EFEAE2" />
      <path
        d="M21 54 C24 38, 66 36, 75 50 C71 67, 30 69, 21 54 Z"
        fill="#3B8754"
      />
      <path
        d="M24 53 Q48 51 72 50"
        stroke="#52A36B"
        strokeWidth="1.2"
        fill="none"
        opacity="0.7"
      />
      {/* Crisp golden rolled dosa */}
      <path
        d="M17 57 L68 35 C74 33, 78 40, 74 46 L25 66 C19 68, 13 60, 17 57 Z"
        fill="#D68728"
      />
      <path d="M19 56 L66 37 C70 36, 72 40, 69 44 L24 63 Z" fill="#E9A440" />
      {/* Golden roast texture speckles */}
      <circle cx="34" cy="54" r="1.4" fill="#B56516" opacity="0.65" />
      <circle cx="46" cy="48" r="1.6" fill="#B56516" opacity="0.6" />
      <circle cx="58" cy="43" r="1.3" fill="#B56516" opacity="0.6" />
      {/* Spiced potato masala peek */}
      <ellipse
        cx="21"
        cy="61"
        rx="4.2"
        ry="5.2"
        transform="rotate(-22 21 61)"
        fill="#F0BE3A"
      />
      <circle cx="20.5" cy="60" r="1.2" fill="#2A7A4C" />
      {/* Three chutney & sambar katoris */}
      <circle cx="65" cy="61" r="7.5" fill="#D2CCC2" />
      <circle cx="65" cy="61" r="6" fill="#C94E1E" />
      <circle cx="51" cy="67" r="6.8" fill="#D2CCC2" />
      <circle cx="51" cy="67" r="5.3" fill="#FFF9EE" />
      <circle cx="51" cy="67" r="1.3" fill="#2D7E50" />
      <circle cx="75" cy="51" r="6" fill="#D2CCC2" />
      <circle cx="75" cy="51" r="4.6" fill="#469658" />
    </>
  );
}

function IdliVadaSvg() {
  return (
    <>
      <ellipse cx="48" cy="75" rx="32" ry="7.5" fill="#E3D4C0" opacity="0.7" />
      {/* Round brass-rimmed banana leaf plate */}
      <circle cx="48" cy="50" r="32" fill="#D9D2C7" />
      <circle cx="48" cy="49" r="29" fill="#3B8754" />
      {/* Steaming sambar katori */}
      <circle cx="62" cy="37" r="11" fill="#E4DDD3" />
      <circle cx="62" cy="37" r="9.2" fill="#C9561C" />
      <circle cx="59" cy="35" r="1.8" fill="#E99A2E" />
      <circle cx="65" cy="39" r="1.4" fill="#297546" />
      {/* Coconut chutney */}
      <circle cx="63" cy="60" r="8.5" fill="#E4DDD3" />
      <circle cx="63" cy="60" r="7" fill="#FFFDF7" />
      <circle cx="62" cy="59" r="1.2" fill="#C8431A" />
      <circle cx="65" cy="61" r="1.1" fill="#2A7A4C" />
      {/* Pillowy steamed idlis */}
      <ellipse cx="35" cy="40" rx="11" ry="9" fill="#EFE8DC" />
      <ellipse cx="35" cy="38.5" rx="10.2" ry="8" fill="#FFFDF9" />
      <ellipse cx="31" cy="54" rx="10.5" ry="8.5" fill="#EFE8DC" />
      <ellipse cx="31" cy="52.5" rx="9.8" ry="7.6" fill="#FFFDF9" />
      {/* Crisp golden ring medu vada */}
      <circle cx="45" cy="62" r="10.5" fill="#B86B1D" />
      <circle cx="45" cy="60.5" r="9.5" fill="#D78A2C" />
      <circle cx="45" cy="60.5" r="3.4" fill="#3B8754" />
      <circle cx="41" cy="57" r="1" fill="#236139" />
      <circle cx="49" cy="62" r="1" fill="#5E2F0E" />
    </>
  );
}

function ChaatSvg() {
  return (
    <>
      <ellipse cx="48" cy="76" rx="31" ry="7.5" fill="#E3D4C0" opacity="0.7" />
      {/* Terracotta platter */}
      <ellipse cx="48" cy="54" rx="34" ry="21" fill="#E8DCCB" />
      <ellipse cx="48" cy="52.5" rx="31" ry="18.5" fill="#FFFDF8" />
      {/* Crisp hollow puris filled with potato & tangy chutney */}
      {[
        [33, 44],
        [49, 41],
        [37, 58],
        [52, 57],
      ].map(([cx, cy], idx) => (
        <g key={idx}>
          <circle cx={cx} cy={cy} r="9.2" fill="#C97C28" />
          <circle cx={cx} cy={cy - 0.8} r="8" fill="#E39D43" />
          <ellipse cx={cx} cy={cy - 1.5} rx="5.2" ry="3.8" fill="#9E5617" />
          <circle cx={cx - 1.5} cy={cy - 1} r="2.2" fill="#E8C05A" />
          <circle cx={cx + 2} cy={cy - 1.5} r="1.8" fill="#7D2F18" />
          <circle cx={cx} cy={cy - 2.4} r="1.2" fill="#C92A3E" />
        </g>
      ))}
      {/* Emerald mint-coriander pani katori */}
      <circle cx="69" cy="50" r="10.5" fill="#D8A045" />
      <circle cx="69" cy="50" r="8.6" fill="#2A8A54" />
      <circle cx="66.5" cy="48.5" r="1.5" fill="#75C78E" opacity="0.8" />
      <circle cx="71.5" cy="52" r="1.2" fill="#F0CF65" />
      {/* Golden sev & pomegranate scatter */}
      <path
        d="M31 51 L40 53 M44 49 L55 47 M41 64 L49 62"
        stroke="#F0B93A"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
      <circle cx="44" cy="51" r="1.4" fill="#C82841" />
      <circle cx="47" cy="64" r="1.4" fill="#C82841" />
    </>
  );
}

function StreetFoodSvg() {
  return (
    <>
      <ellipse cx="48" cy="76" rx="33" ry="7.5" fill="#E3D4C0" opacity="0.7" />
      {/* Rectangular steel street-food tray */}
      <rect x="13" y="25" width="70" height="49" rx="14" fill="#DDD6CC" />
      <rect x="16" y="28" width="64" height="43" rx="11" fill="#F5F0E8" />
      {/* Spiced bhaji compartment */}
      <rect x="20" y="32" width="32" height="35" rx="8" fill="#C9451C" />
      <ellipse cx="36" cy="49" rx="12" ry="11" fill="#DA5826" />
      {/* Melting butter pat */}
      <rect
        x="30"
        y="43"
        width="10"
        height="8"
        rx="2"
        transform="rotate(-10 35 47)"
        fill="#FFE380"
      />
      <circle cx="42" cy="56" r="1.8" fill="#2E8654" />
      <circle cx="28" cy="54" r="1.5" fill="#2E8654" />
      {/* Toasted golden buttered pav buns */}
      <rect x="56" y="33" width="20" height="16" rx="5" fill="#D58A35" />
      <rect x="58" y="35" width="16" height="11" rx="4" fill="#E9A852" />
      <rect x="56" y="51" width="20" height="15" rx="5" fill="#D58A35" />
      <rect x="58" y="53" width="16" height="10" rx="4" fill="#E9A852" />
      {/* Lime wedge & red onion ring */}
      <path d="M23 64 A6 6 0 0 1 33 64 Z" fill="#6BB344" />
      <circle
        cx="46"
        cy="38"
        r="3.2"
        fill="none"
        stroke="#B84B6E"
        strokeWidth="1.5"
      />
    </>
  );
}

function PaneerSvg() {
  return (
    <>
      <ellipse cx="48" cy="76" rx="30" ry="7.5" fill="#E3D4C0" opacity="0.7" />
      {/* Hammered copper kadai */}
      <circle cx="48" cy="50" r="30" fill="#B44D25" />
      <circle cx="48" cy="49" r="27" fill="#D89A3C" />
      {/* Rich tomato-cashew makhani gravy */}
      <circle cx="48" cy="49" r="24" fill="#D85B24" />
      <circle cx="48" cy="49" r="20" fill="#E46C2E" />
      {/* Velvety cream swirl */}
      <path
        d="M34 49 C34 39, 54 36, 59 45 C63 54, 48 63, 39 57"
        stroke="#FFF7E8"
        strokeWidth="2.3"
        strokeLinecap="round"
        fill="none"
        opacity="0.88"
      />
      {/* Charred paneer cubes */}
      {[
        [34, 39, -12],
        [48, 36, 10],
        [37, 52, 8],
        [51, 49, -8],
      ].map(([x, y, rot], idx) => (
        <g key={idx} transform={`rotate(${rot} ${x + 5} ${y + 4.5})`}>
          <rect x={x} y={y} width="10.5" height="9" rx="2.4" fill="#FFF7E4" />
          <rect
            x={x + 1.2}
            y={y + 1.2}
            width="8"
            height="2"
            rx="1"
            fill="#CC6A28"
            opacity="0.6"
          />
        </g>
      ))}
      {/* Fresh cilantro leaves */}
      <circle cx="47" cy="48" r="2.2" fill="#237A4B" />
      <circle cx="57" cy="44" r="1.8" fill="#2E925B" />
      <circle cx="38" cy="61" r="1.6" fill="#237A4B" />
    </>
  );
}

function CurrySvg() {
  return (
    <>
      <ellipse cx="48" cy="76" rx="31" ry="7.5" fill="#E3D4C0" opacity="0.7" />
      {/* Charred flatbread / naan tucked behind */}
      <path
        d="M16 42 C18 22, 46 18, 56 32 L38 62 C22 60, 14 52, 16 42 Z"
        fill="#E7C284"
      />
      <ellipse cx="26" cy="34" rx="3" ry="1.8" fill="#9A5C24" opacity="0.55" />
      <ellipse cx="36" cy="28" rx="2.5" ry="1.5" fill="#9A5C24" opacity="0.5" />
      {/* Copper kadai with handles */}
      <path
        d="M27 52 C21 52, 21 59, 27 59 M77 52 C83 52, 83 59, 77 59"
        stroke="#8B4A23"
        strokeWidth="2.8"
        strokeLinecap="round"
        fill="none"
      />
      <circle cx="52" cy="54" r="25" fill="#9E4220" />
      <circle cx="52" cy="53" r="22.5" fill="#D59A3E" />
      <circle cx="52" cy="53" r="20" fill="#B9411A" />
      <circle cx="52" cy="53" r="16" fill="#CE5424" />
      {/* Cream ribbon & spice garnish */}
      <path
        d="M41 53 C44 45, 58 45, 62 53 C59 60, 46 61, 43 56"
        stroke="#FFF6E5"
        strokeWidth="2.2"
        strokeLinecap="round"
        fill="none"
        opacity="0.9"
      />
      <circle cx="52" cy="52" r="2.2" fill="#267B4C" />
      <circle cx="58" cy="48" r="1.6" fill="#2E925B" />
      <circle cx="45" cy="57" r="1.5" fill="#EBB43B" />
    </>
  );
}

function ThaliSvg() {
  return (
    <>
      <ellipse cx="48" cy="77" rx="33" ry="7.5" fill="#E3D4C0" opacity="0.7" />
      {/* Classic round brass thali */}
      <circle cx="48" cy="49" r="34" fill="#CFA04A" />
      <circle cx="48" cy="49" r="30.5" fill="#EFE4CE" />
      {/* Four distinct katoris along top arc */}
      <circle cx="31" cy="34" r="7.5" fill="#D4AC5A" />
      <circle cx="31" cy="34" r="6" fill="#D98B1E" />
      <circle cx="48" cy="28" r="7.5" fill="#D4AC5A" />
      <circle cx="48" cy="28" r="6" fill="#C9461E" />
      <circle cx="65" cy="34" r="7.5" fill="#D4AC5A" />
      <circle cx="65" cy="34" r="6" fill="#328352" />
      <circle cx="69" cy="50" r="6.8" fill="#D4AC5A" />
      <circle cx="69" cy="50" r="5.3" fill="#FFF9EE" />
      {/* Steaming jeera rice mound */}
      <ellipse cx="48" cy="51" rx="11.5" ry="9" fill="#FFFDF8" />
      <circle cx="45" cy="49" r="1" fill="#7D4C20" />
      <circle cx="51" cy="51" r="1" fill="#7D4C20" />
      <circle cx="48" cy="54" r="1" fill="#2A7A4C" />
      {/* Folded warm chapatis */}
      <path
        d="M24 52 C24 44, 38 46, 40 58 C34 66, 24 62, 24 52 Z"
        fill="#E2B979"
      />
      <path
        d="M29 58 C32 51, 44 53, 45 64 C39 70, 30 67, 29 58 Z"
        fill="#EDC98C"
      />
      {/* Sweet gulab jamun */}
      <circle cx="59" cy="65" r="4.8" fill="#8C3815" />
      <circle cx="58" cy="63.5" r="1.4" fill="#BA5B2E" />
    </>
  );
}

function BowlSvg() {
  return (
    <>
      <ellipse cx="48" cy="76" rx="28" ry="7" fill="#E3D4C0" opacity="0.7" />
      {/* Artisanal stoneware bowl */}
      <path
        d="M18 46 C19 67, 32 75, 48 75 C64 75, 77 67, 78 46 Z"
        fill="#4A5A50"
      />
      <ellipse cx="48" cy="46" rx="30" ry="14" fill="#F2ECE2" />
      <ellipse cx="48" cy="46" rx="27" ry="11.5" fill="#FFFDF8" />
      {/* Wholesome millet/quinoa section */}
      <path
        d="M24 46 C26 37, 46 35, 50 45 C44 52, 27 52, 24 46 Z"
        fill="#E8C272"
      />
      {/* Vibrant greens & sprouts */}
      <circle cx="56" cy="42" r="7" fill="#2D8654" />
      <circle cx="64" cy="46" r="6" fill="#46A168" />
      <circle cx="50" cy="49" r="5.5" fill="#6BB568" />
      {/* Roasted spiced bites & tomato */}
      <circle cx="37" cy="49" r="3.4" fill="#D4572A" />
      <circle cx="44" cy="52" r="3.2" fill="#D97C24" />
      <circle cx="60" cy="51" r="2.8" fill="#D9453B" />
      {/* Lime wedge */}
      <path d="M27 42 A6 6 0 0 1 36 39 Z" fill="#86BE43" />
    </>
  );
}

function NoodlesSvg() {
  return (
    <>
      <ellipse cx="48" cy="76" rx="28" ry="7" fill="#E3D4C0" opacity="0.7" />
      {/* Warm terracotta noodle bowl */}
      <path
        d="M19 46 C21 67, 33 75, 48 75 C63 75, 75 67, 77 46 Z"
        fill="#332E2B"
      />
      <path
        d="M22 54 Q48 60 74 54"
        stroke="#C8431A"
        strokeWidth="2.2"
        fill="none"
      />
      <ellipse cx="48" cy="46" rx="29" ry="12" fill="#EFE6D8" />
      {/* Wok-tossed golden noodles */}
      <ellipse cx="48" cy="44" rx="25" ry="10.5" fill="#E8B04A" />
      <path
        d="M27 44 Q37 36 47 43 T68 42 M29 48 Q40 42 51 48 T67 47 M34 39 Q46 34 59 40"
        stroke="#B96F1A"
        strokeWidth="2"
        strokeLinecap="round"
        fill="none"
      />
      {/* Crisp bell pepper & scallions */}
      <path
        d="M36 42 L42 39 M54 45 L60 43"
        stroke="#C8371E"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
      <circle cx="46" cy="41" r="2" fill="#2A8652" />
      <circle cx="55" cy="39" r="1.8" fill="#2A8652" />
      <circle cx="38" cy="47" r="1.8" fill="#2A8652" />
      {/* Bamboo chopsticks */}
      <path
        d="M54 34 L82 18 M59 38 L84 25"
        stroke="#B88346"
        strokeWidth="2.6"
        strokeLinecap="round"
      />
    </>
  );
}

function SeafoodSvg() {
  return (
    <>
      <ellipse cx="48" cy="75" rx="33" ry="7.5" fill="#E3D4C0" opacity="0.7" />
      {/* Banana leaf coastal platter */}
      <ellipse cx="48" cy="52" rx="34" ry="22" fill="#E4DDD2" />
      <path
        d="M19 52 C23 34, 70 33, 77 50 C73 68, 26 69, 19 52 Z"
        fill="#2F7D4C"
      />
      {/* Spiced masala coastal fish/prawn roast */}
      <path
        d="M27 52 C34 40, 56 39, 67 51 C56 62, 34 62, 27 52 Z"
        fill="#BD3E19"
      />
      <path
        d="M32 51 C39 44, 53 44, 61 51 C53 58, 39 58, 32 51 Z"
        fill="#D65624"
      />
      {/* Masala grill score marks */}
      <path
        d="M40 46 L43 56 M48 45 L51 56 M55 47 L57 54"
        stroke="#8C260E"
        strokeWidth="1.7"
        strokeLinecap="round"
      />
      {/* Curry leaves & charred lemon half */}
      <ellipse
        cx="33"
        cy="42"
        rx="4"
        ry="2"
        transform="rotate(-25 33 42)"
        fill="#1F633B"
      />
      <circle cx="66" cy="59" r="6.2" fill="#E5B930" />
      <circle cx="66" cy="59" r="4.6" fill="#FCE27A" />
      <circle
        cx="31"
        cy="60"
        r="3.8"
        fill="none"
        stroke="#D888A4"
        strokeWidth="1.6"
      />
    </>
  );
}

function MomosSvg() {
  return (
    <>
      <ellipse cx="48" cy="75" rx="31" ry="7.5" fill="#E3D4C0" opacity="0.7" />
      {/* Bamboo steamer basket */}
      <circle cx="48" cy="50" r="31" fill="#C99A58" />
      <circle cx="48" cy="50" r="27" fill="#E7CFA3" />
      <circle cx="48" cy="50" r="24" fill="#F4E7CC" />
      {/* Pleated steamed momos */}
      {[
        [37, 41, -18],
        [56, 39, 20],
        [37, 57, 15],
        [56, 56, -15],
      ].map(([cx, cy, rot], idx) => (
        <g key={idx} transform={`rotate(${rot} ${cx} ${cy})`}>
          <ellipse cx={cx} cy={cy} rx="9" ry="6.2" fill="#EFE7DA" />
          <ellipse cx={cx} cy={cy - 0.8} rx="8.2" ry="5.2" fill="#FFFDF9" />
          <path
            d={`M${cx - 5} ${cy - 1} Q${cx} ${cy - 4.5} ${cx + 5} ${cy - 1}`}
            stroke="#D6C8B4"
            strokeWidth="1.3"
            fill="none"
          />
        </g>
      ))}
      {/* Fiery red chutney bowl */}
      <circle cx="48" cy="49" r="6.8" fill="#FAF6EE" />
      <circle cx="48" cy="49" r="5.3" fill="#C8341B" />
      <circle cx="47" cy="48" r="1.2" fill="#F08354" />
    </>
  );
}

function DessertSvg() {
  return (
    <>
      <ellipse cx="48" cy="76" rx="28" ry="7" fill="#E3D4C0" opacity="0.7" />
      {/* Hammered brass dessert katori */}
      <path
        d="M21 47 C23 66, 34 74, 48 74 C62 74, 73 66, 75 47 Z"
        fill="#C99238"
      />
      <ellipse cx="48" cy="47" rx="27" ry="11" fill="#E4B558" />
      {/* Saffron-cardamom syrup / rabri */}
      <ellipse cx="48" cy="47" rx="23.5" ry="9" fill="#FCE5B0" />
      {/* Warm golden gulab jamun spheres */}
      <circle cx="39" cy="46" r="8.2" fill="#9E4219" />
      <circle cx="37.2" cy="43.8" r="2.6" fill="#C96832" opacity="0.7" />
      <circle cx="56" cy="47" r="8.4" fill="#943B16" />
      <circle cx="54.2" cy="44.8" r="2.6" fill="#C96832" opacity="0.7" />
      <circle cx="47.5" cy="41" r="7.5" fill="#A94A1E" />
      <circle cx="45.8" cy="39" r="2.2" fill="#D2723B" opacity="0.7" />
      {/* Slivered pistachios & rose petals */}
      <ellipse cx="47.5" cy="39" rx="2.6" ry="1.2" fill="#5CA34B" />
      <ellipse cx="56" cy="45" rx="2.2" ry="1.1" fill="#5CA34B" />
      <ellipse cx="39" cy="45" rx="2.2" ry="1.1" fill="#D95D78" />
    </>
  );
}

function IndianMealSvg() {
  return (
    <>
      <ellipse cx="48" cy="76" rx="30" ry="7.5" fill="#E3D4C0" opacity="0.7" />
      {/* Warm ceramic platter */}
      <ellipse cx="48" cy="54" rx="33" ry="20" fill="#E7DAC8" />
      <ellipse cx="48" cy="52.5" rx="30" ry="17.5" fill="#FFFDF8" />
      {/* Signature Masala Atelier terracotta handi */}
      <path
        d="M27 45 C27 61, 36 67, 48 67 C60 67, 69 61, 69 45 Z"
        fill="#C8431A"
      />
      <ellipse cx="48" cy="45" rx="21" ry="8" fill="#E09E3C" />
      <ellipse cx="48" cy="44.5" rx="18" ry="6.5" fill="#DA6A2A" />
      <path
        d="M38 44 Q48 40 58 44"
        stroke="#FFF4DF"
        strokeWidth="2"
        strokeLinecap="round"
        fill="none"
      />
      <circle cx="48" cy="44" r="2.2" fill="#237A4B" />
      <path
        d="M41 29 C39 25, 43 22, 41 18 M53 27 C51 23, 55 20, 53 16"
        stroke="#C9A886"
        strokeWidth="1.6"
        strokeLinecap="round"
        fill="none"
        opacity="0.75"
      />
    </>
  );
}

function ArtworkBody({ category }: { category: FoodArtworkCategory }) {
  switch (category) {
    case "biryani":
      return <BiryaniSvg />;
    case "dosa":
      return <DosaSvg />;
    case "idli-vada":
      return <IdliVadaSvg />;
    case "chaat":
      return <ChaatSvg />;
    case "street-food":
      return <StreetFoodSvg />;
    case "paneer":
      return <PaneerSvg />;
    case "curry":
      return <CurrySvg />;
    case "thali":
      return <ThaliSvg />;
    case "bowl":
      return <BowlSvg />;
    case "noodles":
      return <NoodlesSvg />;
    case "seafood":
      return <SeafoodSvg />;
    case "momos":
      return <MomosSvg />;
    case "dessert":
      return <DessertSvg />;
    default:
      return <IndianMealSvg />;
  }
}

export function FoodArtwork({
  dishName,
  cuisine,
  category,
  className = "h-18 w-18 sm:h-20 sm:w-20",
  decorative = false,
}: {
  dishName?: string;
  cuisine?: string | null;
  category?: FoodArtworkCategory;
  className?: string;
  decorative?: boolean;
}) {
  const resolved =
    category ?? resolveDishArtworkCategory(dishName ?? "", cuisine);
  const label = FOOD_ARTWORK_LABELS[resolved];

  return (
    <div
      className={`relative shrink-0 overflow-hidden rounded-xl border border-[#EFE3D3] bg-[#FBF5EB] ${className}`}
      title="Illustrative dish artwork"
    >
      <svg
        viewBox="0 0 96 96"
        fill="none"
        aria-hidden={decorative || undefined}
        role={decorative ? undefined : "img"}
        aria-label={decorative ? undefined : label}
        className="h-full w-full"
      >
        {/* Soft warm parchment aura */}
        <rect width="96" height="96" fill="#FBF5EB" />
        <circle cx="48" cy="48" r="38" fill="#FFF7EB" />
        <ArtworkBody category={resolved} />
      </svg>
    </div>
  );
}
