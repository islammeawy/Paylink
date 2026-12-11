import { ValidationError } from "../../../shared/errors";
import { Money, type MoneyInput } from "../../../shared/money";

export type FeeStrategyType = "FIXED" | "PERCENTAGE_MIN" | "TIERED";

export interface FeeConfigurationProps {
  id: string;
  serviceId: string;
  strategyType: FeeStrategyType;
  fixedFee?: MoneyInput | null;
  percentageRate?: MoneyInput | null;
  minFee?: MoneyInput | null;
  tierThreshold?: MoneyInput | null;
  feeUpToThreshold?: MoneyInput | null;
  feeAboveThreshold?: MoneyInput | null;
  isActive: boolean;
  createdAt?: Date;
  updatedAt?: Date;
}

const ALLOWED_STRATEGIES: ReadonlySet<FeeStrategyType> = new Set([
  "FIXED",
  "PERCENTAGE_MIN",
  "TIERED",
]);

export class FeeConfiguration {
  private readonly _id: string;
  private readonly _serviceId: string;
  private _strategyType: FeeStrategyType;
  private _fixedFee: Money | null;
  private _percentageRate: Money | null;
  private _minFee: Money | null;
  private _tierThreshold: Money | null;
  private _feeUpToThreshold: Money | null;
  private _feeAboveThreshold: Money | null;
  private _isActive: boolean;
  private readonly _createdAt: Date;
  private _updatedAt: Date;

  private constructor(props: {
    id: string;
    serviceId: string;
    strategyType: FeeStrategyType;
    fixedFee: Money | null;
    percentageRate: Money | null;
    minFee: Money | null;
    tierThreshold: Money | null;
    feeUpToThreshold: Money | null;
    feeAboveThreshold: Money | null;
    isActive: boolean;
    createdAt?: Date;
    updatedAt?: Date;
  }) {
    this._id = props.id;
    this._serviceId = props.serviceId;
    this._strategyType = props.strategyType;
    this._fixedFee = props.fixedFee;
    this._percentageRate = props.percentageRate;
    this._minFee = props.minFee;
    this._tierThreshold = props.tierThreshold;
    this._feeUpToThreshold = props.feeUpToThreshold;
    this._feeAboveThreshold = props.feeAboveThreshold;
    this._isActive = props.isActive;
    this._createdAt = props.createdAt ?? new Date();
    this._updatedAt = props.updatedAt ?? new Date();
  }

  static create(props: FeeConfigurationProps): FeeConfiguration {
    if (typeof props.serviceId !== "string" || props.serviceId.trim().length === 0) {
      throw new ValidationError("serviceId cannot be empty", "INVALID_FEE_CONFIG");
    }
    if (!ALLOWED_STRATEGIES.has(props.strategyType)) {
      throw new ValidationError(
        `Unsupported fee strategy type: ${String(props.strategyType)}`,
        "INVALID_FEE_CONFIG",
      );
    }

    const fixedFee = FeeConfiguration.parseOptionalNonNegative(
      props.fixedFee,
      "fixedFee",
    );
    const percentageRate = FeeConfiguration.parseOptionalNonNegative(
      props.percentageRate,
      "percentageRate",
    );
    const minFee = FeeConfiguration.parseOptionalNonNegative(
      props.minFee,
      "minFee",
    );
    const tierThreshold = FeeConfiguration.parseOptionalNonNegative(
      props.tierThreshold,
      "tierThreshold",
    );
    const feeUpToThreshold = FeeConfiguration.parseOptionalNonNegative(
      props.feeUpToThreshold,
      "feeUpToThreshold",
    );
    const feeAboveThreshold = FeeConfiguration.parseOptionalNonNegative(
      props.feeAboveThreshold,
      "feeAboveThreshold",
    );

    FeeConfiguration.assertStrategyFields({
      strategyType: props.strategyType,
      fixedFee,
      percentageRate,
      minFee,
      tierThreshold,
      feeUpToThreshold,
      feeAboveThreshold,
    });

    return new FeeConfiguration({
      id: props.id,
      serviceId: props.serviceId.trim(),
      strategyType: props.strategyType,
      fixedFee,
      percentageRate,
      minFee,
      tierThreshold,
      feeUpToThreshold,
      feeAboveThreshold,
      isActive: props.isActive,
      createdAt: props.createdAt,
      updatedAt: props.updatedAt,
    });
  }

  static reconstitute(props: FeeConfigurationProps): FeeConfiguration {
    return new FeeConfiguration({
      id: props.id,
      serviceId: props.serviceId,
      strategyType: props.strategyType,
      fixedFee: props.fixedFee != null ? Money.of(props.fixedFee) : null,
      percentageRate:
        props.percentageRate != null ? Money.of(props.percentageRate) : null,
      minFee: props.minFee != null ? Money.of(props.minFee) : null,
      tierThreshold:
        props.tierThreshold != null ? Money.of(props.tierThreshold) : null,
      feeUpToThreshold:
        props.feeUpToThreshold != null
          ? Money.of(props.feeUpToThreshold)
          : null,
      feeAboveThreshold:
        props.feeAboveThreshold != null
          ? Money.of(props.feeAboveThreshold)
          : null,
      isActive: props.isActive,
      createdAt: props.createdAt,
      updatedAt: props.updatedAt,
    });
  }

  get id(): string {
    return this._id;
  }

  get serviceId(): string {
    return this._serviceId;
  }

  get strategyType(): FeeStrategyType {
    return this._strategyType;
  }

  get fixedFee(): Money | null {
    return this._fixedFee;
  }

  get percentageRate(): Money | null {
    return this._percentageRate;
  }

  get minFee(): Money | null {
    return this._minFee;
  }

  get tierThreshold(): Money | null {
    return this._tierThreshold;
  }

  get feeUpToThreshold(): Money | null {
    return this._feeUpToThreshold;
  }

  get feeAboveThreshold(): Money | null {
    return this._feeAboveThreshold;
  }

  get isActive(): boolean {
    return this._isActive;
  }

  get createdAt(): Date {
    return this._createdAt;
  }

  get updatedAt(): Date {
    return this._updatedAt;
  }

  private static parseOptionalNonNegative(
    input: MoneyInput | null | undefined,
    fieldName: string,
  ): Money | null {
    if (input === undefined || input === null) {
      return null;
    }
    const parsed = Money.of(input);
    if (parsed.isNegative()) {
      throw new ValidationError(
        `${fieldName} cannot be negative`,
        "NEGATIVE_FEE_CONFIG",
        { field: fieldName },
      );
    }
    return parsed;
  }

  private static assertStrategyFields(params: {
    strategyType: FeeStrategyType;
    fixedFee: Money | null;
    percentageRate: Money | null;
    minFee: Money | null;
    tierThreshold: Money | null;
    feeUpToThreshold: Money | null;
    feeAboveThreshold: Money | null;
  }): void {
    if (params.strategyType === "FIXED" && params.fixedFee === null) {
      throw new ValidationError(
        "fixedFee is required for FIXED fee strategy",
        "INVALID_FEE_CONFIG",
      );
    }
    if (
      params.strategyType === "PERCENTAGE_MIN" &&
      (params.percentageRate === null || params.minFee === null)
    ) {
      throw new ValidationError(
        "percentageRate and minFee are required for PERCENTAGE_MIN strategy",
        "INVALID_FEE_CONFIG",
      );
    }
    if (
      params.strategyType === "TIERED" &&
      (params.tierThreshold === null ||
        !params.tierThreshold.isPositive() ||
        params.feeUpToThreshold === null ||
        params.feeAboveThreshold === null)
    ) {
      throw new ValidationError(
        "tierThreshold (> 0), feeUpToThreshold, and feeAboveThreshold are required for TIERED strategy",
        "INVALID_FEE_CONFIG",
      );
    }
  }
}
