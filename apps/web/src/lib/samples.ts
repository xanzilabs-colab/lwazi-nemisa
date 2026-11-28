export interface PosterSample {
  id: string;
  label: string;
  text: string;
}

export const samples: PosterSample[] = [
  {
    id: "hostess",
    label: "Overseas hostess job",
    text: "HOSTESS JOBS DUBAI. Free flight + accommodation. Salary $2000/month. No experience needed. Pay R350 registration fee and WhatsApp your ID copy to 073 555 0101. Limited spots!!",
  },
  {
    id: "retail",
    label: "Retail learnership",
    text: "Learnership: Retail Operations NQF 3 at Sunrise Retail Holdings. Open to unemployed youth aged 18-30 with matric. Apply at https://careers.sunriseyouth.gov.za/apply . No fee is charged at any stage. Closing date 30 November 2026.",
  },
  {
    id: "unknown",
    label: "Bursary from an unknown employer",
    text: "Shop assistant needed in Mamelodi. Send your CV on WhatsApp to 082 555 0107. Interviews on Friday at the shop.",
  },
  {
    id: "nsfas",
    label: "NSFAS fee request",
    text: "NSFAS 2027 applications OPEN. Pay R200 admin fee to secure your funding. Send ID and proof of residence on WhatsApp 061 555 0102. 100% guaranteed approval.",
  },
  {
    id: "impersonation",
    label: "Fictional issuer impersonation",
    text: "Sunrise Youth Fund bursary 2027! Pay R200 admin fee to secure funding. Send ID on WhatsApp 061 555 0102.",
  },
];

export const studySubjects = [
  "Mathematics",
  "Mathematical Literacy",
  "English",
  "Physical Sciences",
  "Life Sciences",
  "Geography",
  "Information Technology",
  "Business Studies",
  "Accounting",
  "History",
  "Economics",
  "Agricultural Sciences",
  "Life Orientation",
];

export const subjectFields = [
  "Mathematics",
  "Mathematical Literacy",
  "English",
  "Physical Sciences",
  "Life Sciences",
  "Geography",
];

export const provinces = [
  "Eastern Cape",
  "Free State",
  "Gauteng",
  "KwaZulu-Natal",
  "Limpopo",
  "Mpumalanga",
  "Northern Cape",
  "North West",
  "Western Cape",
];
