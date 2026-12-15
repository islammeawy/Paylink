import { GUARDS_METADATA } from "@nestjs/common/constants";
import type { ExecutionContext } from "@nestjs/common";
import { ForbiddenError } from "../../../src/shared/errors";
import { AdminRoleGuard } from "../../../src/shared/security";
import { PaymentController } from "../../../src/modules/payment-processing/api/payment.controller";

describe("PaymentController manual resolution access", () => {
  it("protects manual Unknown resolution with AdminRoleGuard", () => {
    const guards = Reflect.getMetadata(
      GUARDS_METADATA,
      PaymentController.prototype.resolve,
    ) as unknown[];

    expect(guards).toContain(AdminRoleGuard);
  });

  it("rejects requests without an admin identity", () => {
    const guard = new AdminRoleGuard();
    const context = {
      switchToHttp: () => ({
        getRequest: () => ({ headers: {}, user: undefined }),
      }),
    } as ExecutionContext;

    expect(() => guard.canActivate(context)).toThrow(ForbiddenError);
  });

  it("accepts the local nonproduction admin header used by the Compose demo", () => {
    const guard = new AdminRoleGuard();
    const context = {
      switchToHttp: () => ({
        getRequest: () => ({ headers: { "x-user-role": "ADMIN" } }),
      }),
    } as ExecutionContext;

    expect(guard.canActivate(context)).toBe(true);
  });
});
