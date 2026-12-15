import momNormal from "./assets/mom-normal.svg";
import momTransformed from "./assets/mom-transformed.svg";
import momHappy from "./assets/mom-happy.svg";
import dadNormal from "./assets/dad-normal.svg";
import dadScared from "./assets/dad-scared.svg";
import sisterNormal from "./assets/sister-normal.svg";
import sisterScared from "./assets/sister-scared.svg";
import brotherNormal from "./assets/brother-normal.svg";
import brotherScared from "./assets/brother-scared.svg";

export const CHARACTER_ASSETS = {
  mom: { normal: momNormal, transformed: momTransformed, happy: momHappy },
  dad: { normal: dadNormal, scared: dadScared },
  sister: { normal: sisterNormal, scared: sisterScared },
  brother: { normal: brotherNormal, scared: brotherScared },
} as const;
