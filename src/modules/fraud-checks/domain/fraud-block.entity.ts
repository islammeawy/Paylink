import { ValidationError } from "../../../shared/errors";

export type AccountTier = "BASIC" | "VERIFIED";
export type FraudBlockType = "MANUAL" | "VELOCITY";
export type FraudRejectionReason =
  | "ACCOUNT_BLOCKED"
  | "VELOCITY_LIMIT_EXCEEDED"
  | "BELOW_MINIMUM_PAYMENT_AMOUNT"
  | "EXCEEDS_MAXIMUM_PAYMENT_LIMIT"
  | "DAILY_LIMIT_EXCEEDED";

export interface FraudBlockProps {
  id: string;
  customerId: string;
  blockType: FraudBlockType;
  reason: string;
  blockedBy?: string | null;
  blockedUntil?: Date | null;
  isActive: boolean;
  createdAt?: Date;
  updatedAt?: Date;
}

/**
 * Pure domain entity representing a manual support/admin block or a temporary
 * automated velocity block on a customer account.
 */
export class FraudBlock {
  public readonly id: string;
  public readonly customerId: string;
  public readonly blockType: FraudBlockType;
  public readonly reason: string;
  public readonly blockedBy: string | null;
  public readonly blockedUntil: Date | null;
  public readonly isActive: boolean;
  public readonly createdAt: Date;
  public readonly updatedAt: Date;

  private constructor(props: {
    id: string;
    customerId: string;
    blockType: FraudBlockType;
    reason: string;
    blockedBy: string | null;
    blockedUntil: Date | null;
    isActive: boolean;
    createdAt: Date;
    updatedAt: Date;
  }) {
    this.id = props.id;
    this.customerId = props.customerId;
    this.blockType = props.blockType;
    this.reason = props.reason;
    this.blockedBy = props.blockedBy;
    this.blockedUntil = props.blockedUntil;
    this.isActive = props.isActive;
    this.createdAt = props.createdAt;
    this.updatedAt = props.updatedAt;
  }

  static create(props: FraudBlockProps): FraudBlock {
    const id = props.id?.trim();
    if (!id) {
      throw new ValidationError("FraudBlock id is required", "INVALID_FRAUD_BLOCK");
    }

    const customerId = props.customerId?.trim();
    if (!customerId) {
      throw new ValidationError(
        "FraudBlock customerId is required",
        "INVALID_FRAUD_BLOCK",
      );
    }

    if (props.blockType !== "MANUAL" && props.blockType !== "VELOCITY") {
      throw new ValidationError(
        `Unsupported fraud block type: ${String(props.blockType)}`,
        "INVALID_FRAUD_BLOCK",
      );
    }

    const reason = props.reason?.trim();
    if (!reason) {
      throw new ValidationError("FraudBlock reason is required", "INVALID_FRAUD_BLOCK");
    }

    let blockedUntil: Date | null = null;
    if (props.blockedUntil !== undefined && props.blockedUntil !== null) {
      if (Number.isNaN(props.blockedUntil.getTime())) {
        throw new ValidationError(
          "FraudBlock blockedUntil must be a valid Date",
          "INVALID_FRAUD_BLOCK",
        );
      }
      blockedUntil = new Date(props.blockedUntil.getTime());
    }

    const now = new Date();
    return new FraudBlock({
      id,
      customerId,
      blockType: props.blockType,
      reason,
      blockedBy: props.blockedBy?.trim() || null,
      blockedUntil,
      isActive: Boolean(props.isActive),
      createdAt: props.createdAt ? new Date(props.createdAt.getTime()) : now,
      updatedAt: props.updatedAt ? new Date(props.updatedAt.getTime()) : now,
    });
  }

  static reconstitute(props: FraudBlockProps): FraudBlock {
    return FraudBlock.create(props);
  }

  /**
   * Returns true if the block is active and not yet expired at `now`.
   * Expiration boundary is inclusive (`now >= blockedUntil` means expired).
   */
  isEffectiveAt(now: Date): boolean {
    if (Number.isNaN(now.getTime())) {
      throw new ValidationError("Evaluation timestamp must be valid", "INVALID_TIMESTAMP");
    }

    if (!this.isActive) {
      return false;
    }

    if (this.blockedUntil !== null && now.getTime() >= this.blockedUntil.getTime()) {
      return false;
    }

    return true;
  }

  deactivate(at: Date = new Date()): FraudBlock {
    return new FraudBlock({
      id: this.id,
      customerId: this.customerId,
      blockType: this.blockType,
      reason: this.reason,
      blockedBy: this.blockedBy,
      blockedUntil: this.blockedUntil ? new Date(this.blockedUntil.getTime()) : null,
      isActive: false,
      createdAt: new Date(this.createdAt.getTime()),
      updatedAt: new Date(at.getTime()),
    });
  }
}
