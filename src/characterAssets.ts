import momNormal from "./assets/mom-normal.jpg";
import momTransformed from "./assets/mom-transformed.jpg";
import momHappy from "./assets/mom-happy.jpg";
import dadNormal from "./assets/dad-normal.png";
import dadScared from "./assets/dad-scared.png";
import sisterNormal from "./assets/sister-normal.png";
import sisterScared from "./assets/sister-scared.png";
import brotherNormal from "./assets/brother-normal.png";
import brotherScared from "./assets/brother-scared.png";

export const CHARACTER_ASSETS = {
  mom: { normal: momNormal, transformed: momTransformed, happy: momHappy },
  dad: { normal: dadNormal, scared: dadScared },
  sister: { normal: sisterNormal, scared: sisterScared },
  brother: { normal: brotherNormal, scared: brotherScared },
} as const;
