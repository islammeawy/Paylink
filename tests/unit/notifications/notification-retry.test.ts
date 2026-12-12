import { NotificationRetryPolicy } from "../../../src/modules/notifications/domain/notification-retry.policy";

describe("NotificationRetryPolicy", () => {
  it("allows exactly three delivery attempts", () => {
    expect(NotificationRetryPolicy.shouldRetry(0)).toBe(true);
    expect(NotificationRetryPolicy.shouldRetry(1)).toBe(true);
    expect(NotificationRetryPolicy.shouldRetry(2)).toBe(true);
    expect(NotificationRetryPolicy.shouldRetry(3)).toBe(false);
  });

  it("returns UNDELIVERED after the third failed attempt", () => {
    expect(NotificationRetryPolicy.statusAfterFailure(1)).toBe("FAILED");
    expect(NotificationRetryPolicy.statusAfterFailure(2)).toBe("FAILED");
    expect(NotificationRetryPolicy.statusAfterFailure(3)).toBe("UNDELIVERED");
  });
});
