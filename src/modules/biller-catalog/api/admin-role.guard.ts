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

export function extractCatalogActor(
  request: CatalogHttpRequest,
): CatalogActorContext {
  const actorId =
    request.user?.id ?? readHeader(request.headers, "x-actor-id") ?? "admin";
  const actorRole = (
    request.user?.role ??
    readHeader(request.headers, "x-user-role") ??
    "ADMIN"
  ).toUpperCase();

  return { actorId, actorRole };
}

@Injectable()
export class AdminRoleGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<CatalogHttpRequest>();
    const role = (
      request.user?.role ??
      readHeader(request.headers, "x-user-role") ??
      ""
    )
      .trim()
      .toUpperCase();

    if (role !== "ADMIN") {
      throw new ForbiddenError(
        "Administrator privileges are required to modify biller catalog configuration",
        "ADMIN_ROLE_REQUIRED",
      );
    }

    return true;
  }
}
