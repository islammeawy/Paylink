import { ConflictError, ValidationError } from "../../../shared/errors";

export type IdempotencyStatus = "PROCESSING" | "COMPLETED" | "FAILED";

export interface IdempotencyRecordProps {
  customerId: string;
  idempotencyKey: string;
  requestHash: string;
  status: IdempotencyStatus;
  responsePayload?: unknown;
  paymentId?: string;
  expiresAt: Date;
}

export class IdempotencyRecord {
  constructor(private readonly props: IdempotencyRecordProps) {}

  replayOrConflict(incomingRequestHash: string): unknown | undefined {
    if (this.props.requestHash !== incomingRequestHash) {
      throw new ConflictError(
        "Idempotency key was already used with a different request",
        "IDEMPOTENCY_KEY_REUSED",
        { idempotencyKey: this.props.idempotencyKey },
      );
    }

    if (this.props.expiresAt.getTime() <= Date.now()) {
      throw new ValidationError(
        "Idempotency key has expired",
        "IDEMPOTENCY_KEY_EXPIRED",
      );
    }

    if (this.props.status === "PROCESSING") {
      return undefined;
    }
    return this.props.responsePayload;
  }
}
