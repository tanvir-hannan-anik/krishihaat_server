import type { BatchStatus, CropCategory } from "../constants/enums.js";
import type { District } from "../constants/districts.js";

/**
 * Demo content for `npm run seed`. Plain data only; the seed script decides what to create.
 *
 * - Account e-mails use the reserved example.com domain; their passwords come from SEED_* env vars.
 * - Images are the client's own /photos files (Pexels, see the client's public/photos/CREDITS.md),
 *   addressed through CLIENT_URL so they load locally and on the deployed client.
 * - Harvest dates are days relative to the day the seed runs, so open batches are always in the future.
 * - Orders list only PAID kg; the seed decreases stock through the same conditional $inc as a real payment.
 */

export type SeedAccount = {
  key: string;
  name: string;
  email: string;
  role: "user" | "operator";
  verified?: boolean;
  phone: string;
  district: District;
  address: string;
  farmName?: string;
};

export const SEED_OPERATORS: SeedAccount[] = [
  { key: "karim", name: "Abdul Karim", email: "karim.operator@example.com", role: "operator", verified: true, phone: "01711000101", district: "Rajshahi", address: "Puthia, Rajshahi", farmName: "Rajshahi Mango Growers Cooperative" },
  { key: "nasrin", name: "Nasrin Akter", email: "nasrin.operator@example.com", role: "operator", verified: true, phone: "01811000202", district: "Sylhet", address: "Jaintiapur, Sylhet", farmName: "Sylhet Hill Farmers Group" },
  // Left unverified on purpose: shows the admin's verification queue and the operator's waiting banner.
  { key: "jamal", name: "Jamal Uddin", email: "jamal.operator@example.com", role: "operator", verified: false, phone: "01911000303", district: "Bhola", address: "Char Fasson, Bhola", farmName: "Bhola Fishers Samity" },
];

export const SEED_BUYERS: SeedAccount[] = [
  { key: "rafi", name: "Rafiul Hasan", email: "rafi.buyer@example.com", role: "user", phone: "01712000111", district: "Dhaka", address: "House 12, Road 5, Dhanmondi, Dhaka" },
  { key: "mitu", name: "Mitu Chowdhury", email: "mitu.buyer@example.com", role: "user", phone: "01812000222", district: "Chattogram", address: "Flat 3B, GEC Circle, Chattogram" },
];

export type SeedCrop = { name: string; category: CropCategory; season: string; photo: string; description: string; inactive?: boolean };

export const SEED_CROPS: SeedCrop[] = [
  { name: "Mango", category: "Fruit", season: "May–July", photo: "mango_yellow.jpg", description: "Himsagar, Langra and Fazli mangoes from the orchards of Rajshahi and Chapainawabganj." },
  { name: "Litchi", category: "Fruit", season: "May–June", photo: "lychee_box.jpg", description: "Sweet Bombai and China-3 litchi, picked and boxed within a day." },
  { name: "Guava", category: "Fruit", season: "July–October", photo: "guava.jpg", description: "Crunchy Thai and local guava from the northern districts." },
  { name: "Jackfruit", category: "Fruit", season: "May–August", photo: "jackfruit.jpg", description: "Bangladesh's national fruit, harvested ripe from hill and plain orchards." },
  { name: "Brinjal", category: "Vegetable", season: "October–March", photo: "eggplant.jpg", description: "Round and long brinjal (begun) grown without excess pesticide." },
  { name: "Chinigura Rice", category: "Rice & Grain", season: "November–December", photo: "rice_grain.jpg", description: "Small-grain aromatic rice for polao and payesh, husked after harvest." },
  { name: "Hilsa", category: "Fish", season: "July–October", photo: "hilsa.jpg", description: "River hilsa (ilish) from licensed fishers, iced at the landing ghat." },
  { name: "Sundarbans Honey", category: "Honey & Dairy", season: "April–June", photo: "honey.jpg", description: "Raw khalisha and goran flower honey collected by mouals around the Sundarbans." },
  { name: "Green Chilli", category: "Spice", season: "Year-round", photo: "chili.jpg", description: "Hot green chilli (kacha morich) picked fresh for the kitchen." },
  // Deactivated by the admin (no batches): shows the activate / deactivate state in the admin crop list.
  { name: "Aman Paddy", category: "Rice & Grain", season: "November–December", photo: "river_field.jpg", description: "Unhusked aman paddy for mills; paused this season.", inactive: true },
];

export type SeedOrder = {
  buyer: string; // SEED_BUYERS key
  kg: number;
  /** How many days before the seed run the order was placed (spreads the orders-per-month chart). */
  daysAgo: number;
  /** An unpaid attempt: no stock change, order failed/unpaid, and a FAILED or CANCELLED payment record. */
  attempt?: "failed" | "cancelled";
};

export type SeedBatch = {
  key: string; // stable, used in demo tranIds
  operator: string; // SEED_OPERATORS key
  crop: string; // SEED_CROPS name
  title: string;
  description: string;
  photo: string;
  district: District;
  harvestInDays: number; // negative = already harvested
  totalKg: number;
  pricePerKg: number;
  minOrderKg: number;
  deliveryCharge: number;
  /** Final status after the paid orders are applied. "cancelled" turns its paid orders into refund_pending (ADR-043). */
  status: BatchStatus;
  orders: SeedOrder[];
};

export const SEED_BATCHES: SeedBatch[] = [
  {
    key: "B01", operator: "karim", crop: "Mango", title: "Himsagar mango from Puthia orchards", photo: "mango_tree.jpg",
    description: "Hand-picked Himsagar mangoes from a 12-orchard cooperative in Puthia. Naturally ripened, no carbide, packed in 10 kg crates.",
    district: "Rajshahi", harvestInDays: 20, totalKg: 800, pricePerKg: 130, minOrderKg: 10, deliveryCharge: 120, status: "open",
    orders: [{ buyer: "rafi", kg: 40, daysAgo: 3 }, { buyer: "mitu", kg: 25, daysAgo: 2 }, { buyer: "mitu", kg: 10, daysAgo: 2, attempt: "failed" }],
  },
  {
    key: "B02", operator: "karim", crop: "Mango", title: "Langra mango, Chapainawabganj early pick", photo: "mango_market.jpg",
    description: "Early-season Langra from Shibganj, known for its thin skin and strong aroma. Graded and crated at the orchard.",
    district: "Chapainawabganj", harvestInDays: 35, totalKg: 600, pricePerKg: 115, minOrderKg: 10, deliveryCharge: 120, status: "open", orders: [],
  },
  {
    key: "B03", operator: "karim", crop: "Litchi", title: "Dinajpur Bombai litchi, boxed", photo: "lychee_box.jpg",
    description: "Bombai litchi from Dinajpur, picked at dawn and boxed in ventilated cartons on the same day.",
    district: "Dinajpur", harvestInDays: 12, totalKg: 300, pricePerKg: 260, minOrderKg: 5, deliveryCharge: 100, status: "open",
    orders: [{ buyer: "rafi", kg: 180, daysAgo: 6 }, { buyer: "mitu", kg: 120, daysAgo: 5 }], // sold out (0 kg left)
  },
  {
    key: "B04", operator: "karim", crop: "Chinigura Rice", title: "Naogaon Chinigura aromatic rice", photo: "rice_farmer.jpg",
    description: "New-crop Chinigura from Naogaon, sun-dried and husked at a village mill. Sealed 20 kg bags.",
    district: "Naogaon", harvestInDays: -12, totalKg: 1000, pricePerKg: 140, minOrderKg: 20, deliveryCharge: 150, status: "dispatched",
    orders: [{ buyer: "rafi", kg: 50, daysAgo: 40 }, { buyer: "mitu", kg: 30, daysAgo: 36 }],
  },
  {
    key: "B05", operator: "karim", crop: "Guava", title: "Thai guava from Rajshahi", photo: "guava.jpg",
    description: "Large, crunchy Thai guava from a pesticide-light orchard in Godagari. Packed in 5 kg nets.",
    district: "Rajshahi", harvestInDays: 8, totalKg: 400, pricePerKg: 70, minOrderKg: 10, deliveryCharge: 80, status: "open", orders: [],
  },
  {
    key: "B06", operator: "karim", crop: "Green Chilli", title: "Bogura green chilli, fresh pick", photo: "chili.jpg",
    description: "Hot green chilli from char land near Sariakandi, picked and shipped the same day.",
    district: "Bogura", harvestInDays: -45, totalKg: 200, pricePerKg: 160, minOrderKg: 5, deliveryCharge: 80, status: "delivered",
    orders: [{ buyer: "rafi", kg: 20, daysAgo: 70 }],
  },
  {
    key: "B07", operator: "nasrin", crop: "Hilsa", title: "Bhola river hilsa, iced at the ghat", photo: "hilsa.jpg",
    description: "Meghna river hilsa (900 g–1.2 kg) from licensed fishers in Bhola, iced at the landing ghat and shipped in insulated boxes.",
    district: "Bhola", harvestInDays: 15, totalKg: 500, pricePerKg: 1100, minOrderKg: 2, deliveryCharge: 200, status: "open",
    orders: [{ buyer: "mitu", kg: 6, daysAgo: 4 }, { buyer: "rafi", kg: 4, daysAgo: 3, attempt: "cancelled" }],
  },
  {
    key: "B08", operator: "nasrin", crop: "Sundarbans Honey", title: "Sundarbans khalisha flower honey", photo: "honey.jpg",
    description: "Raw khalisha honey collected by licensed mouals in Shyamnagar. Unheated, filtered once, in 1 kg glass jars.",
    district: "Satkhira", harvestInDays: 25, totalKg: 150, pricePerKg: 900, minOrderKg: 1, deliveryCharge: 120, status: "open",
    orders: [{ buyer: "rafi", kg: 3, daysAgo: 1 }],
  },
  {
    key: "B09", operator: "nasrin", crop: "Jackfruit", title: "Sylhet hill jackfruit", photo: "jackfruit.jpg",
    description: "Firm-fleshed khaja jackfruit from the hill gardens of Jaintiapur, 6–10 kg each, sold by weight.",
    district: "Sylhet", harvestInDays: 30, totalKg: 700, pricePerKg: 60, minOrderKg: 20, deliveryCharge: 150, status: "open", orders: [],
  },
  {
    key: "B10", operator: "nasrin", crop: "Brinjal", title: "Jashore long brinjal (begun)", photo: "eggplant.jpg",
    description: "Long purple brinjal from Jashore growers using pheromone traps instead of heavy spraying.",
    district: "Jashore", harvestInDays: -10, totalKg: 300, pricePerKg: 45, minOrderKg: 10, deliveryCharge: 80, status: "delivered",
    orders: [{ buyer: "mitu", kg: 40, daysAgo: 30 }],
  },
  {
    key: "B11", operator: "nasrin", crop: "Chinigura Rice", title: "Sherpur aromatic rice, small lot", photo: "rice_grain.jpg",
    description: "A small lot of hand-threshed aromatic rice from Jhenaigati. Only a few bags this season.",
    district: "Sherpur", harvestInDays: 18, totalKg: 120, pricePerKg: 150, minOrderKg: 20, deliveryCharge: 150, status: "open",
    orders: [{ buyer: "rafi", kg: 110, daysAgo: 7 }], // 10 kg left < 20 kg minimum → sold out
  },
  {
    key: "B12", operator: "nasrin", crop: "Green Chilli", title: "Sylhet hill green chilli", photo: "farmer_field.jpg",
    description: "Small, very hot hill chilli from Sylhet, harvested to order and packed in breathable bags.",
    district: "Sylhet", harvestInDays: 10, totalKg: 250, pricePerKg: 140, minOrderKg: 5, deliveryCharge: 90, status: "open", orders: [],
  },
  {
    key: "B13", operator: "nasrin", crop: "Brinjal", title: "Khulna round brinjal, flood-hit lot", photo: "haat_baskets.jpg",
    description: "Round brinjal from Dumuria. The farmer group cancelled this lot after early-monsoon flooding damaged the field.",
    district: "Khulna", harvestInDays: 6, totalKg: 200, pricePerKg: 50, minOrderKg: 10, deliveryCharge: 80, status: "cancelled",
    orders: [{ buyer: "mitu", kg: 15, daysAgo: 9 }], // paid before the cancellation → refund pending
  },
  // More open batches (B14–B35) so /batches fills several pages of 9 and the filters have real variety.
  {
    key: "B14", operator: "karim", crop: "Mango", title: "Fazli mango, late-season Chapainawabganj", photo: "mango_yellow.jpg",
    description: "Large late-season Fazli from Bholahat orchards, picked firm and ripened in straw. Ideal for pickles and juice.",
    district: "Chapainawabganj", harvestInDays: 48, totalKg: 900, pricePerKg: 95, minOrderKg: 10, deliveryCharge: 120, status: "open",
    orders: [{ buyer: "rafi", kg: 30, daysAgo: 2 }],
  },
  {
    key: "B15", operator: "karim", crop: "Mango", title: "Amrapali mango from Naogaon", photo: "mango_tree.jpg",
    description: "Sweet, fibre-free Amrapali from young Sapahar orchards, bagged on the tree to keep the skin clean.",
    district: "Naogaon", harvestInDays: 28, totalKg: 650, pricePerKg: 125, minOrderKg: 10, deliveryCharge: 120, status: "open",
    orders: [],
  },
  {
    key: "B16", operator: "karim", crop: "Mango", title: "Gopalbhog mango, first pick", photo: "mango_market.jpg",
    description: "Early Gopalbhog from Bagha upazila, the first mango of the season. Small lot, 10 kg crates.",
    district: "Rajshahi", harvestInDays: 9, totalKg: 300, pricePerKg: 150, minOrderKg: 10, deliveryCharge: 120, status: "open",
    orders: [{ buyer: "mitu", kg: 20, daysAgo: 1 }],
  },
  {
    key: "B17", operator: "karim", crop: "Litchi", title: "Rangpur China-3 litchi", photo: "lychee_tree.jpg",
    description: "Late-season China-3 litchi from Rangpur: small seed, thick flesh. Picked on the branch and boxed the same morning.",
    district: "Rangpur", harvestInDays: 16, totalKg: 350, pricePerKg: 280, minOrderKg: 5, deliveryCharge: 100, status: "open",
    orders: [],
  },
  {
    key: "B18", operator: "karim", crop: "Litchi", title: "Dinajpur Madrazi litchi, family orchard", photo: "lychee_box.jpg",
    description: "Madrazi litchi from a three-generation family orchard in Birol, picked at dawn and boxed in 5 kg cartons.",
    district: "Dinajpur", harvestInDays: 11, totalKg: 250, pricePerKg: 240, minOrderKg: 5, deliveryCharge: 100, status: "open",
    orders: [{ buyer: "rafi", kg: 15, daysAgo: 1 }],
  },
  {
    key: "B19", operator: "karim", crop: "Guava", title: "Swarupkathi guava from the floating gardens", photo: "guava.jpg",
    description: "Local guava from the canal-side gardens of Swarupkathi, brought out by boat and packed in 5 kg nets.",
    district: "Pirojpur", harvestInDays: 14, totalKg: 500, pricePerKg: 60, minOrderKg: 10, deliveryCharge: 80, status: "open",
    orders: [],
  },
  {
    key: "B20", operator: "karim", crop: "Guava", title: "Natore Kazi guava", photo: "farmer_field.jpg",
    description: "Kazi guava from Natore, crisp and lightly sweet. Graded by size and packed without wax.",
    district: "Natore", harvestInDays: 19, totalKg: 450, pricePerKg: 65, minOrderKg: 10, deliveryCharge: 80, status: "open",
    orders: [],
  },
  {
    key: "B21", operator: "karim", crop: "Chinigura Rice", title: "Dinajpur Kataribhog aromatic rice", photo: "rice_grain.jpg",
    description: "Kataribhog-style aromatic rice from Dinajpur, husked at a village mill after the new harvest. 20 kg sealed bags.",
    district: "Dinajpur", harvestInDays: 40, totalKg: 1200, pricePerKg: 135, minOrderKg: 20, deliveryCharge: 150, status: "open",
    orders: [{ buyer: "mitu", kg: 40, daysAgo: 3 }],
  },
  {
    key: "B22", operator: "karim", crop: "Chinigura Rice", title: "Thakurgaon Chinigura, new crop", photo: "rice_farmer.jpg",
    description: "New-crop Chinigura from Thakurgaon, sun-dried on the farm yard and cleaned twice before bagging.",
    district: "Thakurgaon", harvestInDays: 45, totalKg: 800, pricePerKg: 145, minOrderKg: 20, deliveryCharge: 150, status: "open",
    orders: [],
  },
  {
    key: "B23", operator: "karim", crop: "Green Chilli", title: "Kushtia green chilli, field fresh", photo: "chili.jpg",
    description: "Bright green chilli from Kushtia's riverside chars, picked in the morning and shipped by evening.",
    district: "Kushtia", harvestInDays: 7, totalKg: 220, pricePerKg: 150, minOrderKg: 5, deliveryCharge: 80, status: "open",
    orders: [],
  },
  {
    key: "B24", operator: "karim", crop: "Brinjal", title: "Bogura round brinjal", photo: "eggplant.jpg",
    description: "Glossy round brinjal from Shibganj (Bogura), good for begun bhaja. Packed in ventilated crates.",
    district: "Bogura", harvestInDays: 13, totalKg: 280, pricePerKg: 48, minOrderKg: 10, deliveryCharge: 80, status: "open",
    orders: [],
  },
  {
    key: "B25", operator: "karim", crop: "Jackfruit", title: "Gazipur khaja jackfruit", photo: "jackfruit.jpg",
    description: "Firm khaja jackfruit from Kapasia's red-soil gardens, 5–9 kg each, cut-tested before dispatch.",
    district: "Gazipur", harvestInDays: 26, totalKg: 600, pricePerKg: 55, minOrderKg: 20, deliveryCharge: 150, status: "open",
    orders: [],
  },
  {
    key: "B26", operator: "nasrin", crop: "Hilsa", title: "Chandpur Padma–Meghna hilsa", photo: "hilsa.jpg",
    description: "Hilsa from the Padma–Meghna confluence at Chandpur, 1 kg size class, iced at the ghat in insulated boxes.",
    district: "Chandpur", harvestInDays: 22, totalKg: 400, pricePerKg: 1250, minOrderKg: 2, deliveryCharge: 200, status: "open",
    orders: [{ buyer: "rafi", kg: 5, daysAgo: 2 }],
  },
  {
    key: "B27", operator: "nasrin", crop: "Hilsa", title: "Barishal river hilsa, medium size", photo: "river_field.jpg",
    description: "Medium hilsa (600–800 g) from licensed fishers on the Kirtankhola, iced within the hour.",
    district: "Barishal", harvestInDays: 17, totalKg: 350, pricePerKg: 950, minOrderKg: 2, deliveryCharge: 200, status: "open",
    orders: [],
  },
  {
    key: "B28", operator: "nasrin", crop: "Sundarbans Honey", title: "Sundarbans goran flower honey", photo: "honey.jpg",
    description: "Goran flower honey from the Koyra edge of the Sundarbans, slightly darker and less sweet. 1 kg glass jars.",
    district: "Khulna", harvestInDays: 33, totalKg: 120, pricePerKg: 850, minOrderKg: 1, deliveryCharge: 120, status: "open",
    orders: [{ buyer: "mitu", kg: 2, daysAgo: 4 }],
  },
  {
    key: "B29", operator: "nasrin", crop: "Sundarbans Honey", title: "Bagerhat mustard-season honey", photo: "haat_baskets.jpg",
    description: "Light mustard-flower honey from Bagerhat apiaries, cold-filtered and jarred on the farm.",
    district: "Bagerhat", harvestInDays: 21, totalKg: 180, pricePerKg: 650, minOrderKg: 1, deliveryCharge: 120, status: "open",
    orders: [],
  },
  {
    key: "B30", operator: "nasrin", crop: "Jackfruit", title: "Moulvibazar tea-garden jackfruit", photo: "jackfruit.jpg",
    description: "Jackfruit from the edges of the Srimangal tea gardens, naturally ripened, sold by weight.",
    district: "Moulvibazar", harvestInDays: 31, totalKg: 500, pricePerKg: 58, minOrderKg: 20, deliveryCharge: 150, status: "open",
    orders: [],
  },
  {
    key: "B31", operator: "nasrin", crop: "Green Chilli", title: "Sunamganj haor green chilli", photo: "chili.jpg",
    description: "Hot green chilli from the raised fields around the Sunamganj haors, picked to order.",
    district: "Sunamganj", harvestInDays: 8, totalKg: 200, pricePerKg: 135, minOrderKg: 5, deliveryCharge: 90, status: "open",
    orders: [],
  },
  {
    key: "B32", operator: "nasrin", crop: "Brinjal", title: "Narsingdi long brinjal", photo: "eggplant.jpg",
    description: "Long purple brinjal from Shibpur (Narsingdi), grown with pheromone traps and little spraying.",
    district: "Narsingdi", harvestInDays: 12, totalKg: 260, pricePerKg: 46, minOrderKg: 10, deliveryCharge: 80, status: "open",
    orders: [],
  },
  {
    key: "B33", operator: "nasrin", crop: "Guava", title: "Habiganj hill guava", photo: "guava.jpg",
    description: "Small, fragrant hill guava from Chunarughat, picked half-ripe so it travels well.",
    district: "Habiganj", harvestInDays: 24, totalKg: 300, pricePerKg: 72, minOrderKg: 10, deliveryCharge: 80, status: "open",
    orders: [],
  },
  {
    key: "B34", operator: "nasrin", crop: "Mango", title: "Khagrachhari hill Amrapali", photo: "mango_tree.jpg",
    description: "Amrapali grown on terraced hill orchards in Khagrachhari, very sweet and nearly fibre-free.",
    district: "Khagrachhari", harvestInDays: 37, totalKg: 500, pricePerKg: 120, minOrderKg: 10, deliveryCharge: 140, status: "open",
    orders: [],
  },
  {
    key: "B35", operator: "nasrin", crop: "Litchi", title: "Moulvibazar hill litchi", photo: "lychee_tree.jpg",
    description: "Early hill litchi from Moulvibazar slopes, bright red and juicy. 5 kg cartons.",
    district: "Moulvibazar", harvestInDays: 10, totalKg: 200, pricePerKg: 250, minOrderKg: 5, deliveryCharge: 100, status: "open",
    orders: [],
  },
];
