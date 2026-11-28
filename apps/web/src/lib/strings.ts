export const languages = {
  en: {
    name: "English",
    check: "Check a poster",
    study: "Study",
    prepare: "Prepare",
    journey: "Journey",
    more: "More",
  },
  zu: { name: "isiZulu" },
  xh: { name: "isiXhosa" },
  nso: { name: "Sepedi" },
  st: { name: "Sesotho" },
  tn: { name: "Setswana" },
  af: { name: "Afrikaans" },
} as const;

export type LanguageCode = keyof typeof languages;
