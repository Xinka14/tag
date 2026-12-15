export type Phase = "ready" | "running" | "paused" | "won";
export type CharacterId = "mom" | "dad" | "sister" | "brother";
export type ActorKind = CharacterId | "clone";

export type Actor = {
  kind: ActorKind;
  x: number;
  y: number;
  radius: number;
  speed: number;
  element: HTMLDivElement;
  cooldown: number;
  wander: number;
  expiresAt: number;
  alive: boolean;
};

export type Item = {
  kind: "money" | "ball";
  x: number;
  y: number;
  element: HTMLDivElement;
  alive: boolean;
};
