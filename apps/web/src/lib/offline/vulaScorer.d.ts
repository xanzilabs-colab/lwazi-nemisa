interface VulaModel {
  _stop?: Set<string>;
  _nofee?: RegExp;
  _nofeeG?: RegExp;
  _flags?: [string, RegExp, boolean][];
  stop_words: string[];
  nofee: string;
  flags: [string, string, boolean][];
  terms: Record<string, [number, number]>;
  intercept: number;
  threshold: number;
}

interface VulaScore {
  signal: number;
  flagged: boolean;
  flags: string[];
  toward_scam: [string, number][];
  toward_normal: [string, number][];
}

export function vulaScore(raw: string, model: VulaModel): VulaScore;
