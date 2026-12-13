export type NotificationStatus =
  | "PENDING"
  | "SENT"
  | "FAILED"
  | "UNDELIVERED";

export class NotificationRetryPolicy {
  static readonly MAX_ATTEMPTS = 3;

  static shouldRetry(attemptCount: number): boolean {
    return attemptCount < NotificationRetryPolicy.MAX_ATTEMPTS;
  }

  static statusAfterFailure(attemptCount: number): NotificationStatus {
    return attemptCount >= NotificationRetryPolicy.MAX_ATTEMPTS
      ? "UNDELIVERED"
      : "FAILED";
  }

  static nextAttempt(attemptCount: number): number {
    return attemptCount + 1;
  }
}
