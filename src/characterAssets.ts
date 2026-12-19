import momNormal from "./assets/mom-normal.jpg";
import momTransformed from "./assets/mom-transformed.jpg";
import momHappy from "./assets/mom-happy.jpg";
import dadNormal from "./assets/dad-normal.png";
import dadScared from "./assets/dad-scared.png";
import dadCrying from "./assets/dad-crying.png";
import sisterNormal from "./assets/sister-normal.jpg";
import sisterScared from "./assets/sister-scared.jpg";
import sisterCrying from "./assets/sister-crying.jpg";
import brotherNormal from "./assets/brother-normal.png";
import brotherScared from "./assets/brother-scared.png";
import brotherCrying from "./assets/brother-crying.png";

export const CHARACTER_ASSETS = {
  mom: { normal: momNormal, transformed: momTransformed, happy: momHappy },
  dad: { normal: dadNormal, scared: dadScared, crying: dadCrying },
  sister: { normal: sisterNormal, scared: sisterScared, crying: sisterCrying },
  brother: { normal: brotherNormal, scared: brotherScared, crying: brotherCrying },
} as const;
