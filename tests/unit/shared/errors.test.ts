import {
  ConflictError,
  DomainError,
  ForbiddenError,
  NotFoundError,
  ServiceUnavailableError,
  ValidationError,
} from "../../../src/shared/errors";

describe("DomainError hierarchy", () => {
  it("maps each error subclass to its canonical HTTP status code", () => {
    expect(new DomainError("boom").statusCode).toBe(400);
    expect(new ValidationError("invalid").statusCode).toBe(422);
    expect(new ValidationError("bad input", "BAD_INPUT", { field: "amount" }, 400).statusCode).toBe(400);
    expect(new ForbiddenError().statusCode).toBe(403);
    expect(new NotFoundError().statusCode).toBe(404);
    expect(new ConflictError().statusCode).toBe(409);
    expect(new ServiceUnavailableError().statusCode).toBe(503);
  });

  it("preserves Error inheritance and optional details", () => {
    const err = new ValidationError("Too small", "BELOW_MIN", { min: "5.00" });
    expect(err).toBeInstanceOf(Error);
    expect(err).toBeInstanceOf(DomainError);
    expect(err).toBeInstanceOf(ValidationError);
    expect(err.code).toBe("BELOW_MIN");
    expect(err.details).toEqual({ min: "5.00" });
  });
});
