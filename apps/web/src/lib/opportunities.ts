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
  curation?: ListingCuration;
}

export interface ListingCuration {
  fields: string[];
  goals: string[];
  region: "za" | "africa" | "abroad";
  countries?: string[];
  minimumAverage: number;
  subjectMinimums?: Record<string, number>;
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
  { id: "demo-nsfas", name: "NSFAS", domain: "nsfas.org.za", title: "NSFAS Bursary 2027", blurb: "Financial support for eligible South African students pursuing engineering at a public university.", deadline: "2026-12-31", daysUntilClose: 12, kind: "Bursary", apply_url: "/mock-funder", source_url: null, requirements: ["Certified copy of your ID", "Latest matric or academic results", "Proof of household income", "Proof of registration or acceptance"], curation: { fields: ["Engineering"], goals: ["Get a degree"], region: "za", minimumAverage: 50, subjectMinimums: { Mathematics: 50 } } },
  { id: "demo-funza", name: "Funza Lushaka", domain: "education.gov.za", title: "Funza Lushaka Teaching Bursary", blurb: "Full-cost bursary for students training to teach at public schools in priority subjects.", deadline: "2027-02-28", daysUntilClose: 77, kind: "Bursary", apply_url: "/mock-funder", source_url: null, requirements: ["Certified copy of your ID", "Latest matric or academic results", "Proof of registration or acceptance"], curation: { fields: ["Teaching and education"], goals: ["Get a degree", "Become a teacher"], region: "za", minimumAverage: 45 } },
  { id: "demo-eskom", name: "Eskom", domain: "eskom.co.za", title: "Eskom Engineering Bursary", blurb: "Study electrical, mechanical or civil engineering with guaranteed vacation work.", deadline: "2026-11-30", daysUntilClose: 4, kind: "Bursary", apply_url: "/mock-funder", source_url: null, requirements: ["Certified copy of your ID", "Matric results", "Proof of university acceptance"], curation: { fields: ["Engineering", "Energy and mining"], goals: ["Get a degree", "Learn a trade"], region: "za", minimumAverage: 60, subjectMinimums: { Mathematics: 60, "Physical Sciences": 55 } } },
  { id: "demo-standard-bank", name: "Standard Bank", domain: "standardbank.co.za", title: "Standard Bank Bursary", blurb: "Tuition, accommodation and a book allowance for top-achieving students in finance and IT.", deadline: "2026-12-20", daysUntilClose: 24, kind: "Bursary", apply_url: "/mock-funder", source_url: null, requirements: ["Certified copy of your ID", "Academic results", "Proof of registration"], curation: { fields: ["Finance and accounting", "IT and computer science"], goals: ["Get a degree", "Work in tech"], region: "za", minimumAverage: 60 } },
  { id: "demo-absa", name: "Absa", domain: "absa.co.za", title: "Absa Actuarial Bursary", blurb: "Support for matriculants with strong maths results heading into actuarial science.", deadline: "2027-01-31", daysUntilClose: 49, kind: "Bursary", apply_url: "/mock-funder", source_url: null, requirements: ["Certified copy of your ID", "Matric results", "Proof of university acceptance"], curation: { fields: ["Finance and accounting"], goals: ["Get a degree"], region: "za", minimumAverage: 65, subjectMinimums: { Mathematics: 70 } } },
  { id: "demo-telkom", name: "Telkom", domain: "telkom.co.za", title: "Telkom Tech Scholarship", blurb: "Covers fees for ICT and data science degrees, plus a laptop and data allowance.", deadline: "2026-12-10", daysUntilClose: 14, kind: "Bursary", apply_url: "/mock-funder", source_url: null, requirements: ["Certified copy of your ID", "Academic results", "Proof of registration"], curation: { fields: ["IT and computer science", "Science and research"], goals: ["Get a degree", "Work in tech"], region: "za", minimumAverage: 55 } },
  { id: "demo-mtn", name: "MTN Foundation", domain: "mtn.com", title: "MTN Foundation Bursary", blurb: "Bursary for learners from low-income households studying science and technology.", deadline: "2026-12-18", daysUntilClose: 22, kind: "Bursary", apply_url: "/mock-funder", source_url: null, requirements: ["Certified copy of your ID", "Academic results", "Proof of household income"], curation: { fields: ["Science and research", "IT and computer science", "Engineering"], goals: ["Get a degree", "Work in tech"], region: "za", minimumAverage: 50 } },
  { id: "demo-sasol-study", name: "Sasol", domain: "sasol.com", title: "Sasol Bursary Programme", blurb: "Full funding for chemical, mechanical and process engineering students.", deadline: "2026-12-31", daysUntilClose: 3, kind: "Bursary", apply_url: "/mock-funder", source_url: null, requirements: ["Certified copy of your ID", "Matric results", "Proof of university acceptance"], curation: { fields: ["Engineering", "Energy and mining"], goals: ["Get a degree"], region: "za", minimumAverage: 65, subjectMinimums: { Mathematics: 60, "Physical Sciences": 60 } } },
  { id: "demo-sasol-work", name: "Sasol", domain: "sasol.com", title: "Sasol Learnership", blurb: "Gain hands-on experience and skills in energy and chemicals. Build your career with Sasol.", deadline: "2026-12-31", daysUntilClose: 3, kind: "Learnership", apply_url: "/mock-funder", source_url: null, requirements: ["Certified copy of your ID", "Matric certificate or results", "Updated CV", "Proof of address"], curation: { fields: ["Energy and mining", "Trades and artisan"], goals: ["Learn a trade", "Get my first job"], region: "za", minimumAverage: 45 } },
  { id: "demo-transnet", name: "Transnet", domain: "transnet.net", title: "Transnet Artisan Learnership", blurb: "Train as a fitter, welder or electrician on South Africa's rail and port network.", deadline: "2026-12-12", daysUntilClose: 16, kind: "Learnership", apply_url: "/mock-funder", source_url: null, requirements: ["Certified copy of your ID", "Matric with Mathematics", "Proof of address"], curation: { fields: ["Trades and artisan", "Construction and built environment", "Engineering"], goals: ["Learn a trade", "Get my first job"], region: "za", minimumAverage: 45, subjectMinimums: { Mathematics: 40 } } },
  { id: "demo-capitec", name: "Capitec", domain: "capitec.co.za", title: "Capitec Client Care Learnership", blurb: "12-month paid learnership in banking and client service. Matric required.", deadline: "2027-01-08", daysUntilClose: 43, kind: "Learnership", apply_url: "/mock-funder", source_url: null, requirements: ["Certified copy of your ID", "Matric certificate", "Updated CV"], curation: { fields: ["Business and management", "Finance and accounting"], goals: ["Get my first job"], region: "za", minimumAverage: 40 } },
  { id: "demo-shoprite", name: "Shoprite", domain: "shoprite.co.za", title: "Shoprite Retail Learnership", blurb: "Paid on-the-job training in store operations, with a path to supervisor.", deadline: "2027-01-20", daysUntilClose: 55, kind: "Learnership", apply_url: "/mock-funder", source_url: null, requirements: ["Certified copy of your ID", "Matric or Grade 11 results", "Proof of address"], curation: { fields: ["Hospitality and tourism", "Business and management"], goals: ["Get my first job"], region: "za", minimumAverage: 40 } },
  { id: "demo-discovery", name: "Discovery", domain: "discovery.co.za", title: "Discovery Business Analyst Learnership", blurb: "Learn analytics and process design in a paid, structured 12-month learnership.", deadline: "2027-01-10", daysUntilClose: 45, kind: "Learnership", apply_url: "/mock-funder", source_url: null, requirements: ["Certified copy of your ID", "Matric with Mathematics", "Updated CV"], curation: { fields: ["IT and computer science", "Business and management", "Finance and accounting"], goals: ["Get my first job", "Work in tech"], region: "za", minimumAverage: 55 } },
  { id: "demo-anglo", name: "Anglo American", domain: "angloamerican.com", title: "Anglo American Mining Learnership", blurb: "Technical and safety training at a working mine, with full stipend.", deadline: "2026-12-02", daysUntilClose: 6, kind: "Learnership", apply_url: "/mock-funder", source_url: null, requirements: ["Certified copy of your ID", "Matric with Mathematics and Physical Sciences", "Proof of community address"], curation: { fields: ["Energy and mining", "Engineering", "Trades and artisan"], goals: ["Learn a trade", "Get my first job"], region: "za", minimumAverage: 50 } },
];

export const curatedMockListings: Listing[] = [
  { id: "demo-curated-health-za", name: "Lwazi Demo Fund", domain: "demo.lwazi.local", title: "Community Health Sciences Award (Demo)", blurb: "A sample South African health-sciences bursary for learners exploring community health and life sciences.", deadline: "2026-12-15", daysUntilClose: 16, kind: "Bursary", apply_url: "/mock-funder", source_url: null, requirements: ["Sample academic results", "Proof of study application"], curation: { fields: ["Health and medicine", "Science and research", "Social work and community"], goals: ["Get a degree", "Work in healthcare"], region: "za", minimumAverage: 55, subjectMinimums: { "Life Sciences": 55 } } },
  { id: "demo-curated-teaching-africa", name: "Lwazi Demo Fund", domain: "demo.lwazi.local", title: "Regional Future Teachers Grant (Demo)", blurb: "A sample teacher-training grant open to learners across the African region.", deadline: "2027-01-14", daysUntilClose: 46, kind: "Bursary", apply_url: "/mock-funder", source_url: null, requirements: ["Sample academic results", "Teaching-interest statement"], curation: { fields: ["Teaching and education", "Social work and community"], goals: ["Become a teacher", "Get a degree"], region: "africa", minimumAverage: 45 } },
  { id: "demo-curated-tech-uk", name: "Lwazi Demo Fund", domain: "demo.lwazi.local", title: "UK Future Technology Scholarship (Demo)", blurb: "A sample international technology scholarship for learners planning degree study in the United Kingdom.", deadline: "2027-01-25", daysUntilClose: 57, kind: "Bursary", apply_url: "/mock-funder", source_url: null, requirements: ["Sample academic results", "Passport or travel document"], curation: { fields: ["IT and computer science", "Engineering", "Science and research"], goals: ["Study abroad", "Get a degree", "Work in tech"], region: "abroad", countries: ["UK"], minimumAverage: 60, subjectMinimums: { Mathematics: 55 } } },
  { id: "demo-curated-trades-germany", name: "Lwazi Demo Fund", domain: "demo.lwazi.local", title: "German Skills and Trades Placement (Demo)", blurb: "A sample international technical-training placement for trade and energy interests.", deadline: "2027-02-10", daysUntilClose: 73, kind: "Learnership", apply_url: "/mock-funder", source_url: null, requirements: ["Sample academic results", "Passport or travel document"], curation: { fields: ["Trades and artisan", "Energy and mining", "Construction and built environment"], goals: ["Study abroad", "Learn a trade", "Get my first job"], region: "abroad", countries: ["Germany"], minimumAverage: 40 } },
  { id: "demo-curated-business-za", name: "Lwazi Demo Fund", domain: "demo.lwazi.local", title: "Small Business and Finance Bursary (Demo)", blurb: "A sample local award for learners interested in accounting, business or entrepreneurship.", deadline: "2026-12-22", daysUntilClose: 23, kind: "Bursary", apply_url: "/mock-funder", source_url: null, requirements: ["Sample academic results", "Short business-interest statement"], curation: { fields: ["Finance and accounting", "Business and management"], goals: ["Start a business", "Get a degree"], region: "za", minimumAverage: 45 } },
  { id: "demo-curated-agriculture-africa", name: "Lwazi Demo Fund", domain: "demo.lwazi.local", title: "African Agriculture Futures Award (Demo)", blurb: "A sample regional award for agriculture, food systems and environmental science study.", deadline: "2027-01-05", daysUntilClose: 37, kind: "Bursary", apply_url: "/mock-funder", source_url: null, requirements: ["Sample academic results", "Agriculture or science interest"], curation: { fields: ["Agriculture", "Science and research"], goals: ["Get a degree", "Start a business"], region: "africa", minimumAverage: 45 } },
  { id: "demo-curated-design-canada", name: "Lwazi Demo Fund", domain: "demo.lwazi.local", title: "Canada Creative Design Scholarship (Demo)", blurb: "A sample international scholarship for visual arts, product design and creative technology.", deadline: "2027-02-16", daysUntilClose: 79, kind: "Bursary", apply_url: "/mock-funder", source_url: null, requirements: ["Sample academic results", "Portfolio of creative work", "Passport or travel document"], curation: { fields: ["Arts and design", "IT and computer science"], goals: ["Study abroad", "Get a degree"], region: "abroad", countries: ["Canada"], minimumAverage: 45 } },
  { id: "demo-curated-health-canada", name: "Lwazi Demo Fund", domain: "demo.lwazi.local", title: "Canada Community Health Scholarship (Demo)", blurb: "A sample international award for learners interested in medicine, public health and care.", deadline: "2027-02-24", daysUntilClose: 87, kind: "Bursary", apply_url: "/mock-funder", source_url: null, requirements: ["Sample academic results", "Passport or travel document"], curation: { fields: ["Health and medicine", "Science and research"], goals: ["Study abroad", "Get a degree", "Work in healthcare"], region: "abroad", countries: ["Canada"], minimumAverage: 55, subjectMinimums: { "Life Sciences": 50 } } },
  { id: "demo-curated-finance-uk", name: "Lwazi Demo Fund", domain: "demo.lwazi.local", title: "UK Finance and Enterprise Scholarship (Demo)", blurb: "A sample international award for finance, accounting and business-management degrees.", deadline: "2027-03-02", daysUntilClose: 93, kind: "Bursary", apply_url: "/mock-funder", source_url: null, requirements: ["Sample academic results", "Passport or travel document"], curation: { fields: ["Finance and accounting", "Business and management", "Law"], goals: ["Study abroad", "Get a degree", "Start a business"], region: "abroad", countries: ["UK"], minimumAverage: 55 } },
  { id: "demo-curated-engineering-africa", name: "Lwazi Demo Fund", domain: "demo.lwazi.local", title: "African Engineering Pathways Award (Demo)", blurb: "A sample regional award for engineering and infrastructure study across Africa.", deadline: "2027-01-30", daysUntilClose: 62, kind: "Bursary", apply_url: "/mock-funder", source_url: null, requirements: ["Sample academic results", "Mathematics results"], curation: { fields: ["Engineering", "Construction and built environment", "Trades and artisan"], goals: ["Get a degree", "Learn a trade"], region: "africa", minimumAverage: 50, subjectMinimums: { Mathematics: 50 } } },
  { id: "demo-curated-hospitality-za", name: "Lwazi Demo Fund", domain: "demo.lwazi.local", title: "Hospitality Starter Learnership (Demo)", blurb: "A sample paid South African learnership in guest services, tourism and hospitality.", deadline: "2027-01-18", daysUntilClose: 50, kind: "Learnership", apply_url: "/mock-funder", source_url: null, requirements: ["Sample academic results", "CV"], curation: { fields: ["Hospitality and tourism", "Business and management"], goals: ["Get my first job"], region: "za", minimumAverage: 35 } },
  { id: "demo-curated-law-za", name: "Lwazi Demo Fund", domain: "demo.lwazi.local", title: "Youth Justice and Law Bursary (Demo)", blurb: "A sample local study award for law, social justice and community advocacy.", deadline: "2027-02-04", daysUntilClose: 67, kind: "Bursary", apply_url: "/mock-funder", source_url: null, requirements: ["Sample academic results", "Motivation letter"], curation: { fields: ["Law", "Social work and community"], goals: ["Get a degree", "Get my first job"], region: "za", minimumAverage: 55 } },
  { id: "demo-curated-business-usa", name: "Lwazi Demo Fund", domain: "demo.lwazi.local", title: "US Social Enterprise Fellowship (Demo)", blurb: "A sample international business fellowship for learners interested in starting a social enterprise.", deadline: "2027-02-28", daysUntilClose: 91, kind: "Bursary", apply_url: "/mock-funder", source_url: null, requirements: ["Sample academic results", "Short enterprise idea", "Passport or travel document"], curation: { fields: ["Business and management", "Finance and accounting", "Social work and community"], goals: ["Study abroad", "Start a business"], region: "abroad", countries: ["USA"], minimumAverage: 45 } },
  { id: "demo-curated-agriculture-australia", name: "Lwazi Demo Fund", domain: "demo.lwazi.local", title: "Australia Sustainable Agriculture Award (Demo)", blurb: "A sample international award for agriculture, food production and environmental research.", deadline: "2027-03-10", daysUntilClose: 101, kind: "Bursary", apply_url: "/mock-funder", source_url: null, requirements: ["Sample academic results", "Passport or travel document"], curation: { fields: ["Agriculture", "Science and research"], goals: ["Study abroad", "Get a degree", "Start a business"], region: "abroad", countries: ["Australia"], minimumAverage: 45 } },
  { id: "demo-curated-arts-za", name: "Lwazi Demo Fund", domain: "demo.lwazi.local", title: "South African Arts and Design Grant (Demo)", blurb: "A sample local study grant for arts, design and creative-sector pathways.", deadline: "2027-02-12", daysUntilClose: 75, kind: "Bursary", apply_url: "/mock-funder", source_url: null, requirements: ["Sample academic results", "Portfolio of creative work"], curation: { fields: ["Arts and design", "Hospitality and tourism"], goals: ["Get a degree", "Get my first job"], region: "za", minimumAverage: 40 } },
  { id: "demo-flex-open-award-za", name: "Lwazi Demo Fund", domain: "demo.lwazi.local", title: "Open Pathways Study Award (Demo)", blurb: "A broad sample award for testing profile-based discovery across study interests in South Africa.", deadline: "2027-01-03", daysUntilClose: 35, kind: "Bursary", apply_url: "/mock-funder", source_url: null, requirements: ["Sample academic results"], curation: { fields: ["*"], goals: ["Get a degree", "Learn a trade", "Get my first job", "Become a teacher", "Start a business", "Work in tech", "Work in healthcare"], region: "za", minimumAverage: 0 } },
  { id: "demo-flex-open-work-za", name: "Lwazi Demo Fund", domain: "demo.lwazi.local", title: "Open Skills Starter Learnership (Demo)", blurb: "A broad sample work-readiness opportunity for testing local career-interest matching.", deadline: "2027-01-12", daysUntilClose: 44, kind: "Learnership", apply_url: "/mock-funder", source_url: null, requirements: ["Sample academic results", "CV"], curation: { fields: ["*"], goals: ["Learn a trade", "Get my first job", "Become a teacher", "Start a business", "Work in tech", "Work in healthcare"], region: "za", minimumAverage: 0 } },
  { id: "demo-flex-open-award-africa", name: "Lwazi Demo Fund", domain: "demo.lwazi.local", title: "Africa Open Study Access Award (Demo)", blurb: "A broad sample regional award for testing study and career matching across African locations.", deadline: "2027-01-22", daysUntilClose: 54, kind: "Bursary", apply_url: "/mock-funder", source_url: null, requirements: ["Sample academic results"], curation: { fields: ["*"], goals: ["Get a degree", "Learn a trade", "Get my first job", "Become a teacher", "Study abroad", "Start a business", "Work in tech", "Work in healthcare"], region: "africa", minimumAverage: 0 } },
  { id: "demo-flex-open-work-africa", name: "Lwazi Demo Fund", domain: "demo.lwazi.local", title: "Africa Open Career Skills Placement (Demo)", blurb: "A broad sample regional placement for testing work-goal and field matching across Africa.", deadline: "2027-02-01", daysUntilClose: 64, kind: "Learnership", apply_url: "/mock-funder", source_url: null, requirements: ["Sample academic results", "CV"], curation: { fields: ["*"], goals: ["Get a degree", "Learn a trade", "Get my first job", "Become a teacher", "Study abroad", "Start a business", "Work in tech", "Work in healthcare"], region: "africa", minimumAverage: 0 } },
  { id: "demo-flex-open-award-abroad", name: "Lwazi Demo Fund", domain: "demo.lwazi.local", title: "Global Open Study Access Award (Demo)", blurb: "A broad sample award across the countries in Lwazi’s demo selector for testing overseas study preferences.", deadline: "2027-02-14", daysUntilClose: 77, kind: "Bursary", apply_url: "/mock-funder", source_url: null, requirements: ["Sample academic results", "Passport or travel document"], curation: { fields: ["*"], goals: ["Get a degree", "Learn a trade", "Get my first job", "Become a teacher", "Study abroad", "Start a business", "Work in tech", "Work in healthcare"], region: "abroad", countries: ["UK", "USA", "Germany", "Canada", "Australia", "China", "Other"], minimumAverage: 0 } },
  { id: "demo-flex-open-work-abroad", name: "Lwazi Demo Fund", domain: "demo.lwazi.local", title: "Global Open Career Skills Placement (Demo)", blurb: "A broad sample overseas placement across Lwazi’s demo countries for testing career-goal matching.", deadline: "2027-02-21", daysUntilClose: 84, kind: "Learnership", apply_url: "/mock-funder", source_url: null, requirements: ["Sample academic results", "Passport or travel document", "CV"], curation: { fields: ["*"], goals: ["Get a degree", "Learn a trade", "Get my first job", "Become a teacher", "Study abroad", "Start a business", "Work in tech", "Work in healthcare"], region: "abroad", countries: ["UK", "USA", "Germany", "Canada", "Australia", "China", "Other"], minimumAverage: 0 } },
];

export const allDemoListings = [...demoListings, ...curatedMockListings];

export function listingLocationLabel(listing: Listing): string {
  const curation = listing.curation;
  if (!curation) return "Location not listed";
  if (curation.region === "za") return "South Africa";
  if (curation.region === "africa") return "Africa";
  return curation.countries?.length === 1 ? curation.countries[0] : "Abroad";
}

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
