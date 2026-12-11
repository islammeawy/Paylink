import { ValidationError } from "../../../shared/errors";
import { Money, type MoneyInput } from "../../../shared/money";

export interface CommissionDomainResult {
  feeAmount: Money;
  commissionRate: string;
  commissionAmount: Money;
}

export const DEFAULT_AGENT_COMMISSION_RATE = "40";

export class CommissionCalculator {
  calculate(
    feeInput: MoneyInput,
    commissionRatePercent = DEFAULT_AGENT_COMMISSION_RATE,
  ): CommissionDomainResult {
    const feeAmount = Money.of(feeInput);
    if (feeAmount.isNegative()) {
      throw new ValidationError(
        "Service fee cannot be negative when calculating commission",
        "INVALID_FEE_AMOUNT",
      );
    }

    const rate = Money.of(commissionRatePercent);
    if (rate.isNegative()) {
      throw new ValidationError(
        "Commission rate cannot be negative",
        "INVALID_COMMISSION_RATE",
      );
    }

    const commissionAmount = feeAmount.isZero()
      ? Money.zero()
      : feeAmount.percentage(rate.toDecimal(), 2);

    return {
      feeAmount,
      commissionRate: String(commissionRatePercent).trim(),
      commissionAmount,
    };
  }
}
