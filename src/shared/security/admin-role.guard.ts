import {
  type CanActivate,
  type ExecutionContext,
  Injectable,
} from "@nestjs/common";
import { ForbiddenError } from "../errors";

export interface AuthenticatedHttpRequest {
  headers: Record<string, string | string[] | undefined>;
  user?: {
    id?: string;
    role?: string;
  };
}

export interface HttpActorContext {
  actorId: string;
  actorRole: string;
}

function readHeader(
  headers: Record<string, string | string[] | undefined>,
  name: string,
): string | undefined {
  const value = headers[name.toLowerCase()];
  if (Array.isArray(value)) {
    return value[0];
  }
  return value;
}

function isNonProductionEnvironment(): boolean {
  return process.env.NODE_ENV !== "production";
}

export function extractActorContext(
  request: AuthenticatedHttpRequest,
  defaultRole = "ADMIN",
): HttpActorContext {
  // TODO(auth): Remove non-production header fallback once Student 1's JwtAuthGuard populates request.user
  const allowHeaderFallback = isNonProductionEnvironment();

  const actorId =
    request.user?.id ??
    (allowHeaderFallback
      ? readHeader(request.headers, "x-actor-id")
      : undefined) ??
    defaultRole.toLowerCase();
  const actorRole = (
    request.user?.role ??
    (allowHeaderFallback
      ? readHeader(request.headers, "x-user-role")
      : undefined) ??
    defaultRole
  )
    .trim()
    .toUpperCase();

  return { actorId, actorRole };
}

@Injectable()
export class AdminRoleGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context
      .switchToHttp()
      .getRequest<AuthenticatedHttpRequest>();

    // Prefer authenticated request.user.role; allow x-user-role fallback only outside production.
    // TODO(auth): Remove non-production header fallback once Student 1's JwtAuthGuard is wired globally.
    const authenticatedRole = request.user?.role?.trim().toUpperCase();
    const headerRole = isNonProductionEnvironment()
      ? readHeader(request.headers, "x-user-role")?.trim().toUpperCase()
      : undefined;

    const role = authenticatedRole || headerRole || "";

    if (role !== "ADMIN") {
      throw new ForbiddenError(
        "Administrator privileges are required",
        "ADMIN_ROLE_REQUIRED",
      );
    }

    return true;
  }
}
