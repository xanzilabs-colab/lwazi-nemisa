export interface Listing {
  id: string;
  name: string;
  domain: string;
  title: string;
  blurb: string;
  deadline: string | null;
  kind: string;
  apply_url: string | null;
  source_url: string | null;
  requirements: string[];
  daysUntilClose?: number;
}

const legacyListingIds: Record<string, string> = {
  s0: "demo-nsfas",
  s2: "demo-funza",
  s3: "demo-eskom",
  s4: "demo-standard-bank",
  s5: "demo-absa",
  s6: "demo-telkom",
  s8: "demo-mtn",
  s9: "demo-sasol-study",
  w0: "demo-sasol-work",
  w1: "demo-transnet",
  w2: "demo-capitec",
  w3: "demo-shoprite",
};

export function normalizeListingId(id: string): string {
  return legacyListingIds[id] ?? id;
}

export function normalizeListingIds(ids: string[]): string[] {
  return [...new Set(ids.map(normalizeListingId))];
}

export function normalizeListingProgress(progress: Record<string, number>): Record<string, number> {
  const normalized: Record<string, number> = {};
  for (const [id, step] of Object.entries(progress)) {
    if (!Number.isFinite(step)) continue;
    const normalizedId = normalizeListingId(id);
    normalized[normalizedId] = Math.max(normalized[normalizedId] ?? 0, step);
  }
  return normalized;
}

const listingCovers: Record<string, string> = {
  "demo-nsfas": "1541339907198-e08756dedf3f",
  "demo-funza": "1503676260728-1c00da094a0b",
  "demo-eskom": "1581092160562-40aa08e78837",
  "demo-standard-bank": "1521737604893-d14cc237f11d",
  "demo-absa": "1522202176988-66273c2fd55f",
  "demo-mtn": "1532094349884-543bc11b234d",
  "demo-sasol-study": "1513828583688-c52646db42da",
  "demo-sasol-work": "1513828583688-c52646db42da",
  "demo-transnet": "1474487548417-781cb71f5b22",
  "demo-capitec": "1556742049-0cfed4f6a45d",
  "demo-shoprite": "1604719312566-8912e9227c6a",
  "demo-discovery": "1551288049-bebda4e38f71",
  "demo-anglo": "1578319439584-104c94d37305",
};

const fallbackCovers = [
  "1513828583688-c52646db42da",
  "1541339907198-e08756dedf3f",
  "1517694712202-14dd9538aa97",
  "1581092160562-40aa08e78837",
];

export function getListingCover(listing: Listing, index: number): string {
  const photo = listingCovers[listing.id] ?? fallbackCovers[index % fallbackCovers.length];
  return `https://images.unsplash.com/photo-${photo}?auto=format&fit=crop&w=900&h=450&q=75`;
}

export const demoListings: Listing[] = [
  { id: "demo-nsfas", name: "NSFAS", domain: "nsfas.org.za", title: "NSFAS Bursary 2027", blurb: "Financial support for eligible South African students pursuing engineering at a public university.", deadline: "2026-12-31", daysUntilClose: 12, kind: "Bursary", apply_url: "/mock-funder", source_url: null, requirements: ["Certified copy of your ID", "Latest matric or academic results", "Proof of household income", "Proof of registration or acceptance"] },
  { id: "demo-funza", name: "Funza Lushaka", domain: "education.gov.za", title: "Funza Lushaka Teaching Bursary", blurb: "Full-cost bursary for students training to teach at public schools in priority subjects.", deadline: "2027-02-28", daysUntilClose: 77, kind: "Bursary", apply_url: "/mock-funder", source_url: null, requirements: ["Certified copy of your ID", "Latest matric or academic results", "Proof of registration or acceptance"] },
  { id: "demo-eskom", name: "Eskom", domain: "eskom.co.za", title: "Eskom Engineering Bursary", blurb: "Study electrical, mechanical or civil engineering with guaranteed vacation work.", deadline: "2026-11-30", daysUntilClose: 4, kind: "Bursary", apply_url: "/mock-funder", source_url: null, requirements: ["Certified copy of your ID", "Matric results", "Proof of university acceptance"] },
  { id: "demo-standard-bank", name: "Standard Bank", domain: "standardbank.co.za", title: "Standard Bank Bursary", blurb: "Tuition, accommodation and a book allowance for top-achieving students in finance and IT.", deadline: "2026-12-20", daysUntilClose: 24, kind: "Bursary", apply_url: "/mock-funder", source_url: null, requirements: ["Certified copy of your ID", "Academic results", "Proof of registration"] },
  { id: "demo-absa", name: "Absa", domain: "absa.co.za", title: "Absa Actuarial Bursary", blurb: "Support for matriculants with strong maths results heading into actuarial science.", deadline: "2027-01-31", daysUntilClose: 49, kind: "Bursary", apply_url: "/mock-funder", source_url: null, requirements: ["Certified copy of your ID", "Matric results", "Proof of university acceptance"] },
  { id: "demo-telkom", name: "Telkom", domain: "telkom.co.za", title: "Telkom Tech Scholarship", blurb: "Covers fees for ICT and data science degrees, plus a laptop and data allowance.", deadline: "2026-12-10", daysUntilClose: 14, kind: "Bursary", apply_url: "/mock-funder", source_url: null, requirements: ["Certified copy of your ID", "Academic results", "Proof of registration"] },
  { id: "demo-mtn", name: "MTN Foundation", domain: "mtn.com", title: "MTN Foundation Bursary", blurb: "Bursary for learners from low-income households studying science and technology.", deadline: "2026-12-18", daysUntilClose: 22, kind: "Bursary", apply_url: "/mock-funder", source_url: null, requirements: ["Certified copy of your ID", "Academic results", "Proof of household income"] },
  { id: "demo-sasol-study", name: "Sasol", domain: "sasol.com", title: "Sasol Bursary Programme", blurb: "Full funding for chemical, mechanical and process engineering students.", deadline: "2026-12-31", daysUntilClose: 3, kind: "Bursary", apply_url: "/mock-funder", source_url: null, requirements: ["Certified copy of your ID", "Matric results", "Proof of university acceptance"] },
  { id: "demo-sasol-work", name: "Sasol", domain: "sasol.com", title: "Sasol Learnership", blurb: "Gain hands-on experience and skills in energy and chemicals. Build your career with Sasol.", deadline: "2026-12-31", daysUntilClose: 3, kind: "Learnership", apply_url: "/mock-funder", source_url: null, requirements: ["Certified copy of your ID", "Matric certificate or results", "Updated CV", "Proof of address"] },
  { id: "demo-transnet", name: "Transnet", domain: "transnet.net", title: "Transnet Artisan Learnership", blurb: "Train as a fitter, welder or electrician on South Africa's rail and port network.", deadline: "2026-12-12", daysUntilClose: 16, kind: "Learnership", apply_url: "/mock-funder", source_url: null, requirements: ["Certified copy of your ID", "Matric with Mathematics", "Proof of address"] },
  { id: "demo-capitec", name: "Capitec", domain: "capitec.co.za", title: "Capitec Client Care Learnership", blurb: "12-month paid learnership in banking and client service. Matric required.", deadline: "2027-01-08", daysUntilClose: 43, kind: "Learnership", apply_url: "/mock-funder", source_url: null, requirements: ["Certified copy of your ID", "Matric certificate", "Updated CV"] },
  { id: "demo-shoprite", name: "Shoprite", domain: "shoprite.co.za", title: "Shoprite Retail Learnership", blurb: "Paid on-the-job training in store operations, with a path to supervisor.", deadline: "2027-01-20", daysUntilClose: 55, kind: "Learnership", apply_url: "/mock-funder", source_url: null, requirements: ["Certified copy of your ID", "Matric or Grade 11 results", "Proof of address"] },
  { id: "demo-discovery", name: "Discovery", domain: "discovery.co.za", title: "Discovery Business Analyst Learnership", blurb: "Learn analytics and process design in a paid, structured 12-month learnership.", deadline: "2027-01-10", daysUntilClose: 45, kind: "Learnership", apply_url: "/mock-funder", source_url: null, requirements: ["Certified copy of your ID", "Matric with Mathematics", "Updated CV"] },
  { id: "demo-anglo", name: "Anglo American", domain: "angloamerican.com", title: "Anglo American Mining Learnership", blurb: "Technical and safety training at a working mine, with full stipend.", deadline: "2026-12-02", daysUntilClose: 6, kind: "Learnership", apply_url: "/mock-funder", source_url: null, requirements: ["Certified copy of your ID", "Matric with Mathematics and Physical Sciences", "Proof of community address"] },
];

export function isListing(value: unknown): value is Listing {
  if (!value || typeof value !== "object") return false;
  const listing = value as Record<string, unknown>;
  return typeof listing.id === "string" &&
    typeof listing.name === "string" &&
    typeof listing.domain === "string" &&
    typeof listing.title === "string" &&
    typeof listing.blurb === "string" &&
    typeof listing.kind === "string" &&
    (listing.deadline === null || typeof listing.deadline === "string") &&
    (listing.apply_url === null || typeof listing.apply_url === "string") &&
    (listing.source_url === null || typeof listing.source_url === "string") &&
    Array.isArray(listing.requirements) &&
    listing.requirements.every((item) => typeof item === "string");
}
