import type { components } from '../api/generated/types.ts';

export type CoverType = components['schemas']['CoverType'];

const RATE: Record<CoverType, number> = {
  property: 0.0018,
  liability: 0.0025,
  motor: 0.032,
  cyber: 0.0065,
};

export const MINIMUM_PREMIUM = 250;

/** Indicative yearly premium. Sample rates, not real pricing. */
export function estimatePremium(coverType: CoverType, sumInsured: number): number {
  if (!Number.isFinite(sumInsured) || sumInsured <= 0) return 0;
  return Math.max(MINIMUM_PREMIUM, Math.round(sumInsured * RATE[coverType]));
}
