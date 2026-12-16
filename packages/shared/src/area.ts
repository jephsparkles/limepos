/** Tiles are bought by area but sold in whole boxes. */
export function boxesForArea(areaM2: number, m2PerBox: number, wastePct = 0): { boxes: number; coveredM2: number } | null {
  if (!(areaM2 > 0) || !(m2PerBox > 0) || wastePct < 0) return null;
  const need = areaM2 * (1 + wastePct / 100);
  const boxes = Math.ceil(need / m2PerBox - 1e-9);
  return { boxes, coveredM2: Math.round(boxes * m2PerBox * 100) / 100 };
}
export const pricePerM2 = (pricePerBox: number, m2PerBox?: number): number | null => m2PerBox && m2PerBox > 0 ? Math.round(pricePerBox / m2PerBox * 100) / 100 : null;
