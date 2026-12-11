import type { ExecutionContext } from "@nestjs/common";
import { ForbiddenError } from "../../../src/shared/errors";
import {
  AdminRoleGuard,
  extractActorContext,
  type AuthenticatedHttpRequest,
} from "../../../src/shared/security";

function createExecutionContext(req: AuthenticatedHttpRequest): ExecutionContext {
  return {
    switchToHttp: () => ({
      getRequest: () => req,
    }),
  } as unknown as ExecutionContext;
}

describe("Shared AdminRoleGuard & actor extraction", () => {
  const originalNodeEnv = process.env.NODE_ENV;
  let guard: AdminRoleGuard;

  beforeEach(() => {
    guard = new AdminRoleGuard();
  });

  afterEach(() => {
    process.env.NODE_ENV = originalNodeEnv;
  });

  it("allows authenticated request.user.role === ADMIN in production and non-production", () => {
    process.env.NODE_ENV = "production";
    const ctx = createExecutionContext({
      headers: {},
      user: { id: "jwt-admin-1", role: "ADMIN" },
    });

    expect(guard.canActivate(ctx)).toBe(true);
    expect(
      extractActorContext({
        headers: { "x-actor-id": "spoofed", "x-user-role": "CUSTOMER" },
        user: { id: "jwt-admin-1", role: "ADMIN" },
      }),
    ).toEqual({ actorId: "jwt-admin-1", actorRole: "ADMIN" });
  });

  it("rejects non-admin request.user.role with ForbiddenError (403)", () => {
    process.env.NODE_ENV = "production";
    const ctx = createExecutionContext({
      headers: { "x-user-role": "ADMIN" },
      user: { id: "cust-1", role: "CUSTOMER" },
    });

    expect(() => guard.canActivate(ctx)).toThrow(ForbiddenError);
  });

  it("allows x-user-role header fallback (string or array) when NODE_ENV !== production", () => {
    process.env.NODE_ENV = "test";
    const req: AuthenticatedHttpRequest = {
      headers: { "x-user-role": "admin", "x-actor-id": "dev-admin-1" },
    };

    expect(guard.canActivate(createExecutionContext(req))).toBe(true);
    expect(extractActorContext(req)).toEqual({
      actorId: "dev-admin-1",
      actorRole: "ADMIN",
    });

    const arrayReq: AuthenticatedHttpRequest = {
      headers: { "x-user-role": ["admin"], "x-actor-id": ["dev-admin-2"] },
    };
    expect(guard.canActivate(createExecutionContext(arrayReq))).toBe(true);
    expect(extractActorContext(arrayReq)).toEqual({
      actorId: "dev-admin-2",
      actorRole: "ADMIN",
    });
  });

  it("rejects x-user-role: ADMIN header fallback when NODE_ENV === production", () => {
    process.env.NODE_ENV = "production";
    const req: AuthenticatedHttpRequest = {
      headers: { "x-user-role": "ADMIN", "x-actor-id": "spoofed-admin" },
    };

    try {
      guard.canActivate(createExecutionContext(req));
      throw new Error("Expected ForbiddenError to be thrown");
    } catch (error) {
      expect(error).toBeInstanceOf(ForbiddenError);
      expect((error as ForbiddenError).statusCode).toBe(403);
    }

    expect(extractActorContext(req)).toEqual({
      actorId: "admin",
      actorRole: "ADMIN",
    });
  });
});
