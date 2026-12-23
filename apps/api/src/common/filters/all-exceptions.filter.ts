import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus, Logger } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import type { Request, Response } from "express";
import { randomUUID } from "node:crypto";

type ErrorBody = { statusCode: number; error: string; message: string | string[]; requestId: string; details?: unknown };

/**
 * One response shape for every error. Unexpected errors are logged with their
 * stack and a request id, but never with the request body, headers or cookies,
 * which can carry passwords or session tokens.
 */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger("Exceptions");

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const request = ctx.getRequest<Request>();
    const response = ctx.getResponse<Response>();
    const requestId = randomUUID();

    const body = this.toBody(exception, requestId);
    if (body.statusCode >= 500) {
      const detail = exception instanceof Error ? (exception.stack ?? exception.message) : String(exception);
      this.logger.error(`[${requestId}] ${request.method} ${request.path} failed: ${detail}`);
    }
    response.status(body.statusCode).json(body);
  }

  private toBody(exception: unknown, requestId: string): ErrorBody {
    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const res = exception.getResponse();
      const message =
        typeof res === "string" ? res : ((res as { message?: string | string[] }).message ?? exception.message);
      // "details" carries structured, value-free data, e.g. secret-scan findings (kind and line only).
      const details = typeof res === "object" ? (res as { details?: unknown }).details : undefined;
      return { statusCode: status, error: HttpStatus[status] ?? "Error", message, requestId, ...(details !== undefined && { details }) };
    }
    if (exception instanceof Prisma.PrismaClientKnownRequestError) {
      if (exception.code === "P2002") {
        return { statusCode: 409, error: "CONFLICT", message: "A record with this value already exists.", requestId };
      }
      if (exception.code === "P2025") {
        return { statusCode: 404, error: "NOT_FOUND", message: "The record was not found.", requestId };
      }
    }
    return {
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      error: "INTERNAL_SERVER_ERROR",
      message: "Something went wrong. Quote the request id if you report this.",
      requestId,
    };
  }
}
