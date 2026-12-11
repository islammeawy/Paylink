import type { ArgumentsHost } from "@nestjs/common";
import { DomainExceptionFilter } from "../../../src/infrastructure/http/domain-exception.filter";
import { NotFoundError, ValidationError } from "../../../src/shared/errors";

describe("DomainExceptionFilter", () => {
  it("formats DomainError instances with details into structured HTTP JSON responses", () => {
    const json = jest.fn();
    const status = jest.fn().mockReturnValue({ json });
    const host = {
      switchToHttp: () => ({
        getResponse: () => ({ status }),
      }),
    } as unknown as ArgumentsHost;

    const filter = new DomainExceptionFilter();
    filter.catch(
      new ValidationError("Amount below minimum", "BELOW_MINIMUM_PAYMENT_AMOUNT", {
        minimum: "5.00",
      }),
      host,
    );

    expect(status).toHaveBeenCalledWith(422);
    expect(json).toHaveBeenCalledWith({
      statusCode: 422,
      errorCode: "BELOW_MINIMUM_PAYMENT_AMOUNT",
      message: "Amount below minimum",
      details: { minimum: "5.00" },
    });
  });

  it("omits details property when DomainError has no details", () => {
    const json = jest.fn();
    const status = jest.fn().mockReturnValue({ json });
    const host = {
      switchToHttp: () => ({
        getResponse: () => ({ status }),
      }),
    } as unknown as ArgumentsHost;

    const filter = new DomainExceptionFilter();
    filter.catch(new NotFoundError("Biller not found", "BILLER_NOT_FOUND"), host);

    expect(status).toHaveBeenCalledWith(404);
    expect(json).toHaveBeenCalledWith({
      statusCode: 404,
      errorCode: "BILLER_NOT_FOUND",
      message: "Biller not found",
    });
  });
});
