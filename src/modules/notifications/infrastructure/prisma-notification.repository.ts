import { randomUUID } from "node:crypto";
import { Injectable } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../../../infrastructure/database/prisma.service";
import type {
  NotificationLogDto,
  NotificationChannel,
  NotificationRepositoryPort,
} from "../application";

@Injectable()
export class PrismaNotificationRepository implements NotificationRepositoryPort {
  constructor(private readonly prisma: PrismaService) {}

  async create(notification: {
    paymentId?: string;
    channel: NotificationChannel;
    recipient: string;
    template: string;
    payload: Record<string, unknown>;
  }): Promise<NotificationLogDto> {
    if (notification.paymentId) {
      const duplicate = await this.prisma.notificationLog.findFirst({
        where: {
          paymentId: notification.paymentId,
          channel: notification.channel,
          template: notification.template,
          status: { in: ["PENDING", "FAILED", "SENT"] },
        },
      });
      if (duplicate) {
        return this.toDto(duplicate);
      }
    }
    const row = await this.prisma.notificationLog.create({
      data: {
        id: randomUUID(),
        paymentId: notification.paymentId,
        channel: notification.channel,
        recipient: notification.recipient,
        template: notification.template,
        payload: this.toJson(notification.payload),
        status: "PENDING",
        attempts: 0,
      },
    });
    return this.toDto(row);
  }

  async findPending(limit: number): Promise<NotificationLogDto[]> {
    const rows = await this.prisma.notificationLog.findMany({
      where: { status: { in: ["PENDING", "FAILED"] } },
      orderBy: { createdAt: "asc" },
      take: limit,
    });
    return rows.map((row) => this.toDto(row));
  }

  async markSent(id: string): Promise<void> {
    await this.prisma.notificationLog.update({
      where: { id },
      data: { status: "SENT", lastError: null },
    });
  }

  async markFailure(
    id: string,
    attempts: number,
    lastError: string,
    undelivered: boolean,
  ): Promise<void> {
    await this.prisma.notificationLog.update({
      where: { id },
      data: {
        attempts,
        lastError,
        status: undelivered ? "UNDELIVERED" : "FAILED",
      },
    });
  }

  async findOutboxEvent(id: string): Promise<{ id: string; payload: unknown } | null> {
    const event = await this.prisma.outboxEvent.findUnique({ where: { id } });
    return event ? { id: event.id, payload: event.payload } : null;
  }

  async consumeOutbox(limit: number): Promise<Array<{
    id: string;
    eventType: string;
    aggregateId: string;
    payload: unknown;
  }>> {
    const events = await this.prisma.outboxEvent.findMany({
      where: {
        status: "PENDING",
        availableAt: { lte: new Date() },
        eventType: {
          in: ["PaymentCompleted", "PaymentFailed", "PaymentRefunded", "PaymentUnknown"],
        },
      },
      orderBy: { createdAt: "asc" },
      take: limit,
    });

    for (const event of events) {
      await this.prisma.outboxEvent.update({
        where: { id: event.id },
        data: { attempts: { increment: 1 } },
      });
    }
    return events.map((event) => ({
      id: event.id,
      eventType: event.eventType,
      aggregateId: event.aggregateId,
      payload: event.payload,
    }));
  }

  async markOutboxPublished(id: string): Promise<void> {
    await this.prisma.outboxEvent.update({
      where: { id },
      data: { status: "PUBLISHED", publishedAt: new Date() },
    });
  }

  private toDto(row: {
    id: string;
    paymentId: string | null;
    channel: "SMS" | "PUSH" | "EMAIL";
    recipient: string;
    template: string;
    status: "PENDING" | "SENT" | "FAILED" | "UNDELIVERED";
    attempts: number;
    lastError: string | null;
    payload: Prisma.JsonValue;
  }): NotificationLogDto {
    return {
      id: row.id,
      paymentId: row.paymentId ?? undefined,
      channel: row.channel,
      recipient: row.recipient,
      template: row.template,
      status: row.status,
      attempts: row.attempts,
      lastError: row.lastError ?? undefined,
      payload:
        row.payload && typeof row.payload === "object"
          ? row.payload as Record<string, unknown>
          : {},
    };
  }

  private toJson(value: unknown): Prisma.InputJsonValue {
    return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
  }
}
