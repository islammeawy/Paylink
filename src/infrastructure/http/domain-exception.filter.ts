import { ArgumentsHost, Catch, ExceptionFilter, HttpException } from "@nestjs/common";
import { DomainError } from "../../shared/errors/domain-error";

interface HttpResponseLike {
  status(statusCode: number): {
    json(body: unknown): void;
  };
}

@Catch()
export class DomainExceptionFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<HttpResponseLike>();
    const httpContext = ctx as unknown as {
      getRequest?: () => { url?: string };
    };
    const request = httpContext.getRequest?.() ?? {};

    if (exception instanceof DomainError) {
      response.status(exception.statusCode).json({
        type: "https://paylink.local/problems/domain-error",
        title: exception.name,
        status: exception.statusCode,
        detail: exception.message,
        errorCode: exception.code,
        path: request.url,
        ...(exception.details ? { details: exception.details } : {}),
      });
      return;
    }

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const exceptionResponse = exception.getResponse();
      const detail =
        typeof exceptionResponse === "string"
          ? exceptionResponse
          : typeof exceptionResponse === "object" &&
              "message" in exceptionResponse
            ? String(
                Array.isArray(exceptionResponse.message)
                  ? exceptionResponse.message.join("; ")
                  : exceptionResponse.message,
              )
            : exception.message;
      response.status(status).json({
        type: "https://paylink.local/problems/http-error",
        title: exception.name,
        status,
        detail,
        path: request.url,
      });
      return;
    }

    if (exception instanceof Error) {
      console.error("Unhandled exception in DomainExceptionFilter:", {
        message: exception.message,
        stack: exception.stack,
        cause: exception.cause,
        path: request.url,
      });
    } else {
      console.error("Unhandled non-Error exception in DomainExceptionFilter:", {
        exception,
        path: request.url,
      });
    }

    response.status(500).json({
      type: "https://paylink.local/problems/internal-error",
      title: "Internal Server Error",
      status: 500,
      detail: "An unexpected error occurred",
      path: request.url,
    });
  }
}
