import { ConflictError, ValidationError } from "../../../src/shared/errors";
import { IdempotencyRecord } from "../../../src/modules/payment-processing/domain/idempotency.entity";

function createRecord(overrides: Record<string, unknown> = {}) {
  return new IdempotencyRecord({
    customerId: "customer-1",
    idempotencyKey: "key-1",
    requestHash: "request-hash",
    status: "COMPLETED",
    responsePayload: { paymentId: "payment-1" },
    expiresAt: new Date(Date.now() + 60_000),
    ...overrides,
  });
}

describe("IdempotencyRecord", () => {
  it("replays the stored response for the same unexpired request", () => {
    const response = { paymentId: "payment-1" };
    expect(createRecord({ responsePayload: response }).replayOrConflict("request-hash")).toBe(response);
  });

  it("returns no response while the request is processing", () => {
    expect(createRecord({ status: "PROCESSING" }).replayOrConflict("request-hash")).toBeUndefined();
  });

  it("rejects reuse of a key with a different request", () => {
    expect(() => createRecord().replayOrConflict("different-hash")).toThrow(ConflictError);
  });

  it("rejects an expired key", () => {
    expect(() => createRecord({ expiresAt: new Date(0) }).replayOrConflict("request-hash")).toThrow(ValidationError);
  });
});
