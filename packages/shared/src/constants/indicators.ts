export interface Indicators {
  economy: number;
  wellbeing: number;
  stability: number;
  popularSupport: number;
}

export type IndicatorKey = keyof Indicators;

export const INDICATOR_LABELS: Record<IndicatorKey, string> = {
  economy: "Economia",
  wellbeing: "Bem-estar",
  stability: "Estabilidade",
  popularSupport: "Apoio Popular"
};

export const DEFAULT_INDICATORS: Indicators = {
  economy: 60,
  wellbeing: 55,
  stability: 55,
  popularSupport: 55
};
