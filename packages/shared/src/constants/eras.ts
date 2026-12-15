export const ERAS = ["MEDIEVAL", "MODERN", "CYBERPUNK"] as const;

export type Era = (typeof ERAS)[number];

export const ERA_LABELS: Record<Era, string> = {
  MEDIEVAL: "Idade Medieval",
  MODERN: "Tempos Modernos",
  CYBERPUNK: "Cyberpunk"
};
