import { ValidationError } from "../../../shared/errors";
import { Money } from "../../../shared/money";

export type RefundStatus = "REQUESTED" | "APPROVED" | "REJECTED" | "COMPLETED";

export class RefundRequest {
  private constructor(
    readonly id: string,
    readonly paymentId: string,
    readonly requestedBy: string,
    readonly amount: Money,
    readonly reason: string,
    private status: RefundStatus,
  ) {}

  static create(props: {
    id: string;
    paymentId: string;
    requestedBy: string;
    amount: Money;
    reason: string;
  }): RefundRequest {
    if (!props.reason.trim()) {
      throw new ValidationError("Refund reason is required", "REFUND_REASON_REQUIRED");
    }
    if (!props.amount.isPositive()) {
      throw new ValidationError("Refund amount must be positive", "INVALID_REFUND_AMOUNT");
    }
    return new RefundRequest(
      props.id,
      props.paymentId,
      props.requestedBy,
      props.amount,
      props.reason,
      "REQUESTED",
    );
  }

  approve(reviewerId: string): void {
    if (!reviewerId.trim()) {
      throw new ValidationError("Reviewer ID is required", "REFUND_REVIEWER_REQUIRED");
    }
    if (this.status !== "REQUESTED") {
      throw new ValidationError(
        "Only requested refunds can be approved",
        "INVALID_REFUND_TRANSITION",
      );
    }
    this.status = "APPROVED";
  }

  reject(): void {
    if (this.status !== "REQUESTED") {
      throw new ValidationError(
        "Only requested refunds can be rejected",
        "INVALID_REFUND_TRANSITION",
      );
    }
    this.status = "REJECTED";
  }

  complete(): void {
    if (this.status !== "APPROVED") {
      throw new ValidationError(
        "Only approved refunds can be completed",
        "INVALID_REFUND_TRANSITION",
      );
    }
    this.status = "COMPLETED";
  }

  get statusValue(): RefundStatus {
    return this.status;
  }
}
