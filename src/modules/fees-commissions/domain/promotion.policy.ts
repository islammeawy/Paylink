import type { Promotion } from "./promotion.entity";

export interface PromotionEvaluation {
  applied: boolean;
  promotionId?: string;
}

export class PromotionPolicy {
  evaluate(
    billerId: string,
    promotion?: Promotion | null,
    at: Date = new Date(),
  ): PromotionEvaluation {
    if (!promotion) {
      return { applied: false };
    }

    if (promotion.isEffectiveForBiller(billerId, at)) {
      return {
        applied: true,
        promotionId: promotion.id,
      };
    }

    return { applied: false };
  }
}
