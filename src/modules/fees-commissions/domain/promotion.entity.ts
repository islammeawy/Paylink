import { ValidationError } from "../../../shared/errors";

export interface PromotionProps {
  id: string;
  billerId: string;
  startDate: Date;
  endDate: Date;
  isActive: boolean;
  createdAt?: Date;
  updatedAt?: Date;
}

export class Promotion {
  private readonly _id: string;
  private readonly _billerId: string;
  private readonly _startDate: Date;
  private readonly _endDate: Date;
  private readonly _isActive: boolean;
  private readonly _createdAt: Date;
  private readonly _updatedAt: Date;

  private constructor(props: PromotionProps) {
    this._id = props.id;
    this._billerId = props.billerId;
    this._startDate = props.startDate;
    this._endDate = props.endDate;
    this._isActive = props.isActive;
    this._createdAt = props.createdAt ?? new Date();
    this._updatedAt = props.updatedAt ?? new Date();
  }

  static create(props: PromotionProps): Promotion {
    if (typeof props.billerId !== "string" || props.billerId.trim().length === 0) {
      throw new ValidationError(
        "billerId is required for a promotion",
        "INVALID_PROMOTION",
      );
    }

    const start = new Date(props.startDate);
    const end = new Date(props.endDate);

    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
      throw new ValidationError(
        "Promotion startDate and endDate must be valid timestamps",
        "INVALID_PROMOTION_DATES",
      );
    }

    if (start.getTime() >= end.getTime()) {
      throw new ValidationError(
        "Promotion startDate must be strictly before endDate",
        "INVALID_PROMOTION_WINDOW",
        {
          startDate: start.toISOString(),
          endDate: end.toISOString(),
        },
      );
    }

    return new Promotion({
      id: props.id,
      billerId: props.billerId.trim(),
      startDate: start,
      endDate: end,
      isActive: props.isActive,
      createdAt: props.createdAt,
      updatedAt: props.updatedAt,
    });
  }

  static reconstitute(props: PromotionProps): Promotion {
    return new Promotion(props);
  }

  get id(): string {
    return this._id;
  }

  get billerId(): string {
    return this._billerId;
  }

  get startDate(): Date {
    return this._startDate;
  }

  get endDate(): Date {
    return this._endDate;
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

  isEffectiveForBiller(billerId: string, at: Date): boolean {
    if (!this._isActive || this._billerId !== billerId) {
      return false;
    }

    const atMs = at.getTime();
    return atMs >= this._startDate.getTime() && atMs <= this._endDate.getTime();
  }

  overlaps(otherStart: Date, otherEnd: Date): boolean {
    return (
      this._startDate.getTime() <= otherEnd.getTime() &&
      otherStart.getTime() <= this._endDate.getTime()
    );
  }
}
