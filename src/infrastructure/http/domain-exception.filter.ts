import { ArgumentsHost, Catch, ExceptionFilter } from "@nestjs/common";
import { DomainError } from "../../shared/errors/domain-error";

interface HttpResponseLike {
  status(statusCode: number): {
    json(body: unknown): void;
  };
}

@Catch(DomainError)
export class DomainExceptionFilter implements ExceptionFilter {
  catch(exception: DomainError, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<HttpResponseLike>();

    response.status(exception.statusCode).json({
      statusCode: exception.statusCode,
      errorCode: exception.code,
      message: exception.message,
      ...(exception.details ? { details: exception.details } : {}),
    });
  }
}
