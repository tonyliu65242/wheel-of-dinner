// Food data shared by the whole site. Mirrors Models/Food.swift in the iPhone app.

export const CUISINES = [
  { id: "pizza",   name: "Pizza",       emoji: "🍕", late: true,
    osmCuisine: "pizza", osmName: "pizz",
    home: ["Margherita pizza", "Pepperoni pizza", "Pita-bread pizzas", "Pizza bianca", "Veggie supreme pizza", "BBQ chicken pizza"] },
  { id: "burgers", name: "Burgers",     emoji: "🍔", late: true,
    osmCuisine: "burger", osmName: "burger",
    home: ["Classic smash burger", "Chicken burger", "Black bean burger", "Lamb & feta burger", "Mushroom Swiss burger", "Teriyaki burger"] },
  { id: "sushi",   name: "Sushi",       emoji: "🍣", late: false,
    osmCuisine: "sushi|japanese", osmName: "sushi|izakaya",
    home: ["California rolls", "Salmon poke bowl", "Teriyaki salmon hand rolls", "Chirashi bowl", "Cucumber maki", "Tuna mayo onigiri"] },
  { id: "tacos",   name: "Tacos",       emoji: "🌮", late: false,
    osmCuisine: "mexican|tex-mex|taco|burrito", osmName: "taco|taqueria|burrito|mexican",
    home: ["Chicken tinga tacos", "Fish tacos", "Beef birria tacos", "Black bean tacos", "Carnitas tacos", "Shrimp tacos"] },
  { id: "thai",    name: "Thai",        emoji: "🍛", late: false,
    osmCuisine: "thai", osmName: "thai",
    home: ["Pad thai", "Green curry", "Pad kra pao", "Massaman curry", "Tom yum soup", "Thai fried rice"] },
  { id: "indian",  name: "Indian",      emoji: "🫓", late: false,
    osmCuisine: "indian|nepalese|sri_lankan|curry", osmName: "india|curry|tandoor|masala|biryani|dosa",
    home: ["Butter chicken", "Chana masala", "Dal tadka", "Palak paneer", "Chicken tikka masala", "Aloo gobi"] },
  { id: "chinese", name: "Chinese",     emoji: "🥟", late: false,
    osmCuisine: "chinese|cantonese|sichuan|szechuan|dumpling|dim_sum|hot_pot", osmName: "chinese|dumpling|dim sum|yum cha|sichuan|szechuan",
    home: ["Kung pao chicken", "Egg fried rice", "Mapo tofu", "Beef & broccoli", "Sweet and sour pork", "Dumplings"] },
  { id: "pasta",   name: "Pasta",       emoji: "🍝", late: false,
    osmCuisine: "italian|pasta", osmName: "pasta|trattoria|osteria|cucina",
    home: ["Spaghetti carbonara", "Penne arrabbiata", "Fettuccine alfredo", "Spaghetti bolognese", "Pesto pasta", "Baked ziti"] },
  { id: "korean",  name: "Korean",      emoji: "🍲", late: false,
    osmCuisine: "korean", osmName: "korea|bibimbap|kimchi",
    home: ["Bibimbap", "Bulgogi", "Kimchi fried rice", "Japchae", "Kimchi jjigae", "Korean fried chicken"] },
  { id: "noodles", name: "Noodles",     emoji: "🍜", late: true,
    osmCuisine: "noodle|ramen|vietnamese|pho|udon|laksa|malaysian", osmName: "noodle|ramen|pho|udon|laksa|soba",
    home: ["Chicken ramen", "Dan dan noodles", "Yaki udon", "Pho", "Sesame noodles", "Laksa"] },
  { id: "kebab",   name: "Kebab",       emoji: "🥙", late: true,
    osmCuisine: "kebab|turkish|lebanese|greek|shawarma|middle_eastern|falafel", osmName: "kebab|kebap|shawarma|souvlaki|gyro|doner|döner",
    home: ["Chicken shawarma wraps", "Lamb kofta", "Falafel wraps", "Doner kebab plate", "Chicken souvlaki", "Halloumi skewers"] },
  { id: "salad",   name: "Salad bowls", emoji: "🥗", late: false,
    osmCuisine: "salad|healthy|poke|vegan", osmName: "salad|poke|bowl|greens",
    home: ["Chicken Caesar bowl", "Greek salad bowl", "Quinoa power bowl", "Burrito bowl", "Nicoise salad", "Soba noodle salad"] },
];

export const cuisineById = (id) => CUISINES.find((c) => c.id === id);

const M = (lazy, cheap, treat, light) => ({ lazy, cheap, treat, light });
// How each mood widens (>1) or narrows (<1) a slice. Same numbers as the app.
const MOOD_TABLE = {
  pizza: M(1.8, 1.6, 1, 0.4), burgers: M(1.8, 1.6, 0.6, 0.4), sushi: M(0.7, 0.5, 1.8, 2.0),
  tacos: M(1, 1.6, 1, 1), thai: M(1, 1, 1, 2.0), indian: M(1, 1, 1.8, 1),
  chinese: M(1, 1, 1, 1), pasta: M(1, 0.5, 1.8, 0.4), korean: M(0.7, 0.5, 1.8, 1),
  noodles: M(1.8, 1.6, 0.6, 1), kebab: M(1.8, 1.6, 0.6, 0.4), salad: M(1, 1, 1, 2.0),
};

export const MOODS = [
  { id: "any", label: "Anything", icon: "✨" },
  { id: "lazy", label: "Lazy", icon: "🛋️" },
  { id: "cheap", label: "Cheap", icon: "💸" },
  { id: "treat", label: "Treat night", icon: "⭐" },
  { id: "light", label: "Something light", icon: "🌿" },
];

export function moodMultiplier(mood, cuisineId) {
  if (mood === "any") return 1;
  return MOOD_TABLE[cuisineId]?.[mood] ?? 1;
}

export const DIETS = [
  { id: "none", label: "No diet filter", osm: null },
  { id: "vegetarian", label: "Vegetarian", osm: "diet:vegetarian" },
  { id: "vegan", label: "Vegan", osm: "diet:vegan" },
  { id: "halal", label: "Halal", osm: "diet:halal" },
  { id: "gluten_free", label: "Gluten-free", osm: "diet:gluten_free" },
];

// Food colours for the slices: tomato, saffron, mustard, basil, sea, blueberry,
// aubergine, beetroot, salmon, miso, olive, matcha. Label colour is picked per slice for contrast.
export const PALETTE = [
  "#E2513A", "#F2A93B", "#E8C547", "#4F8F4B", "#2E8C88", "#4E6CC4",
  "#6B4C9A", "#B83C6E", "#F08A6C", "#B98A5E", "#7D8A4A", "#A9C77F",
];

export function recipeURL(dish) {
  return "https://www.google.com/search?q=" + encodeURIComponent(dish + " recipe");
}
