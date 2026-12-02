import { MAX_DESIGNS, type Design } from "../save.ts";

export function withFreeDesign(
  designs: readonly Design[],
  design: Design,
  replace: number | null,
  confirmedOrder: boolean
): { designs: Design[]; index: number } | null {
  const free = { ...design, free: true };
  if (designs.length < MAX_DESIGNS) return { designs: [...designs, free], index: designs.length };
  if (replace === null || !Number.isInteger(replace) || replace < 0 || replace >= MAX_DESIGNS) return null;
  if (replace === 0 && !designs[0].free && !confirmedOrder) return null;
  return { designs: designs.map((old, i) => i === replace ? free : old), index: replace };
}
