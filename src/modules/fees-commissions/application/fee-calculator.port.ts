export const FEE_CALCULATOR = Symbol("FEE_CALCULATOR");

export type FeeStrategyType = "FIXED" | "PERCENTAGE_MIN" | "TIERED";

export type RoundingMode = "HALF_UP";

export interface CalculateFeeCommand {
  billerId: string;
  serviceId: string;
  billAmount: string;
  at?: Date;
}

export interface FeeCalculationResult {
  billAmount: string;
  feeAmount: string;
  totalAmount: string;
  strategyType: FeeStrategyType;
  promotionApplied: boolean;
  promotionId?: string;
  roundingMode: RoundingMode;
}

export interface CalculateCommissionCommand {
  feeAmount: string;
}

export interface AgentCommissionResult {
  feeAmount: string;
  commissionRate: string;
  commissionAmount: string;
  roundingMode: RoundingMode;
}

/**
 * Public application port exported by FeesCommissionsModule
 * for consumption by PaymentProcessing (Student 3).
 */
export interface FeeCalculator {
  calculateFee(command: CalculateFeeCommand): Promise<FeeCalculationResult>;
  calculateAgentCommission(
    command: CalculateCommissionCommand,
  ): Promise<AgentCommissionResult>;
}
