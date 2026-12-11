import {
  type CanActivate,
  type ExecutionContext,
  Injectable,
} from "@nestjs/common";
import { ForbiddenError } from "../../../shared/errors";
import type { CatalogActorContext } from "../application";

export interface CatalogHttpRequest {
  headers: Record<string, string | string[] | undefined>;
  user?: {
    id?: string;
    role?: string;
  };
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

export function extractCatalogActor(
  request: CatalogHttpRequest,
): CatalogActorContext {
  // TODO(auth): Replace header fallback once Student 1's JwtAuthGuard populates request.user
  const allowHeaderFallback = isNonProductionEnvironment();

  const actorId =
    request.user?.id ??
    (allowHeaderFallback
      ? readHeader(request.headers, "x-actor-id")
      : undefined) ??
    "admin";
  const actorRole = (
    request.user?.role ??
    (allowHeaderFallback
      ? readHeader(request.headers, "x-user-role")
      : undefined) ??
    "ADMIN"
  )
    .trim()
    .toUpperCase();

  return { actorId, actorRole };
}

@Injectable()
export class AdminRoleGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<CatalogHttpRequest>();

    // Prefer authenticated request.user.role; allow x-user-role fallback only outside production.
    // TODO(auth): Remove non-production header fallback once Student 1's JwtAuthGuard is wired globally.
    const authenticatedRole = request.user?.role?.trim().toUpperCase();
    const headerRole = isNonProductionEnvironment()
      ? readHeader(request.headers, "x-user-role")?.trim().toUpperCase()
      : undefined;

    const role = authenticatedRole || headerRole || "";

    if (role !== "ADMIN") {
      throw new ForbiddenError(
        "Administrator privileges are required to modify biller catalog configuration",
        "ADMIN_ROLE_REQUIRED",
      );
    }

    return true;
  }
}
