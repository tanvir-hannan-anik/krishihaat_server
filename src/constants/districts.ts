/**
 * The 64 districts of Bangladesh, grouped by division.
 * Spellings follow the current official English names (e.g. Chattogram, Cumilla, Jashore, Bogura).
 */
export const DISTRICTS_BY_DIVISION = {
  Dhaka: [
    "Dhaka", "Faridpur", "Gazipur", "Gopalganj", "Kishoreganj", "Madaripur", "Manikganj",
    "Munshiganj", "Narayanganj", "Narsingdi", "Rajbari", "Shariatpur", "Tangail",
  ],
  Chattogram: [
    "Bandarban", "Brahmanbaria", "Chandpur", "Chattogram", "Cumilla", "Cox's Bazar", "Feni",
    "Khagrachhari", "Lakshmipur", "Noakhali", "Rangamati",
  ],
  Rajshahi: [
    "Bogura", "Chapainawabganj", "Joypurhat", "Naogaon", "Natore", "Pabna", "Rajshahi", "Sirajganj",
  ],
  Khulna: [
    "Bagerhat", "Chuadanga", "Jashore", "Jhenaidah", "Khulna", "Kushtia", "Magura", "Meherpur",
    "Narail", "Satkhira",
  ],
  Barishal: ["Barguna", "Barishal", "Bhola", "Jhalokati", "Patuakhali", "Pirojpur"],
  Sylhet: ["Habiganj", "Moulvibazar", "Sunamganj", "Sylhet"],
  Rangpur: [
    "Dinajpur", "Gaibandha", "Kurigram", "Lalmonirhat", "Nilphamari", "Panchagarh", "Rangpur",
    "Thakurgaon",
  ],
  Mymensingh: ["Jamalpur", "Mymensingh", "Netrokona", "Sherpur"],
} as const;

export type Division = keyof typeof DISTRICTS_BY_DIVISION;
export type District = (typeof DISTRICTS_BY_DIVISION)[Division][number];

export const DISTRICTS = Object.values(DISTRICTS_BY_DIVISION)
  .flat()
  .sort((a, b) => a.localeCompare(b)) as District[];

export const isDistrict = (value: unknown): value is District =>
  typeof value === "string" && (DISTRICTS as string[]).includes(value);
