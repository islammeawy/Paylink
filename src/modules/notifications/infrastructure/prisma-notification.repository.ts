import { Inject, Injectable } from "@nestjs/common";
import { Prisma, type NotificationChannel } from "@prisma/client";
import { PrismaService } from "../../../infrastructure/database/prisma.service";
import { PAYMENT_EVENT_TYPES } from "../../../shared/events";
import type {
  NotificationLogInput,
  NotificationLogRecord,
  NotificationRepositoryPort,
  PaymentOutboxRecord,
} from "../application/notification.port";

@Injectable()
export class PrismaNotificationRepository implements NotificationRepositoryPort {
  constructor(
    @Inject(PrismaService)
    private readonly prisma: PrismaService,
  ) {}

  async listPendingPaymentEvents(limit: number): Promise<PaymentOutboxRecord[]> {
    return this.prisma.outboxEvent.findMany({
      where: {
        status: "PENDING",
        aggregateType: "Payment",
        eventType: {
          in: [
            PAYMENT_EVENT_TYPES.COMPLETED,
            PAYMENT_EVENT_TYPES.FAILED,
            PAYMENT_EVENT_TYPES.REJECTED,
          ],
        },
      },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      take: limit,
      select: { id: true, aggregateId: true, eventType: true, payload: true, createdAt: true },
    });
  }

  async markPaymentEventPublished(eventId: string): Promise<void> {
    await this.prisma.outboxEvent.updateMany({
      where: { id: eventId, status: "PENDING" },
      data: { status: "PUBLISHED", publishedAt: new Date() },
    });
  }

  async prepareNotification(input: NotificationLogInput): Promise<boolean> {
    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.notificationLog.findUnique({
        where: { id: input.notificationId },
      });
      const payload = {
        ...input.variables,
        eventId: input.eventId,
        eventOccurredAt: input.eventOccurredAt,
      };
      if (existing) {
        const previous = existing.payload as unknown as Record<string, unknown>;
        const previousTime = typeof previous.eventOccurredAt === "string"
          ? Date.parse(previous.eventOccurredAt)
          : 0;
        if (previousTime >= Date.parse(input.eventOccurredAt)) return false;
        await tx.notificationLog.update({
          where: { id: input.notificationId },
          data: {
            template: input.template,
            recipient: input.recipient,
            payload: payload as Prisma.InputJsonValue,
            status: "PENDING",
            attempts: 0,
            lastError: null,
          },
        });
        return true;
      }
      await tx.notificationLog.create({
        data: {
          id: input.notificationId,
          paymentId: input.paymentId,
          channel: input.channel as NotificationChannel,
          recipient: input.recipient,
          template: input.template,
          payload: payload as Prisma.InputJsonValue,
          status: "PENDING",
          attempts: 0,
        },
      });
      return true;
    });
  }

  async claimDueNotifications(
    now: Date,
    retryDelayMs: number,
    limit: number,
  ): Promise<NotificationLogRecord[]> {
    const retryBefore = new Date(now.getTime() - retryDelayMs);
    const due = await this.prisma.notificationLog.findMany({
      where: {
        OR: [
          { status: "PENDING", attempts: 0, updatedAt: { lte: now } },
          { status: "PENDING", attempts: { gt: 0, lt: 3 }, updatedAt: { lte: retryBefore } },
          { status: "FAILED", attempts: { lt: 3 }, updatedAt: { lte: retryBefore } },
        ],
      },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      take: limit,
    });
    const claimed: NotificationLogRecord[] = [];
    for (const row of due) {
      const update = await this.prisma.notificationLog.updateMany({
        where: { id: row.id, status: row.status, attempts: row.attempts, updatedAt: row.updatedAt },
        data: { attempts: { increment: 1 } },
      });
      if (update.count !== 1) continue;
      const payload = row.payload as unknown as Record<string, unknown>;
      const variables = Object.fromEntries(
        Object.entries(payload).filter(([key, value]) =>
          !["eventId", "eventOccurredAt"].includes(key) && typeof value === "string",
        ),
      ) as Record<string, string>;
      claimed.push({
        notificationId: row.id,
        paymentId: row.paymentId ?? "",
        channel: row.channel,
        recipient: row.recipient,
        template: row.template as NotificationLogRecord["template"],
        variables,
        attempts: row.attempts + 1,
        status: row.status,
        lastError: row.lastError ?? undefined,
      });
    }
    await this.prisma.notificationLog.updateMany({
      where: {
        status: "PENDING",
        attempts: { gte: 3 },
        updatedAt: { lte: retryBefore },
      },
      data: {
        status: "UNDELIVERED",
        lastError: "Delivery worker did not record the result of the third attempt",
      },
    });
    return claimed;
  }

  async finishNotification(
    notificationId: string,
    status: "SENT" | "FAILED" | "UNDELIVERED",
    error?: string,
  ): Promise<void> {
    await this.prisma.notificationLog.update({
      where: { id: notificationId },
      data: { status, lastError: error ?? null },
    });
  }

  async listNotifications(filter?: {
    recipient?: string;
    paymentId?: string;
  }): Promise<NotificationLogRecord[]> {
    const rows = await this.prisma.notificationLog.findMany({
      where: {
        ...(filter?.recipient ? { recipient: filter.recipient } : {}),
        ...(filter?.paymentId ? { paymentId: filter.paymentId } : {}),
      },
      orderBy: [{ createdAt: "desc" }],
      take: 50,
    });
    return rows.map((row) => this.toRecord(row));
  }

  async findNotification(notificationId: string): Promise<NotificationLogRecord | null> {
    const row = await this.prisma.notificationLog.findUnique({
      where: { id: notificationId },
    });
    return row ? this.toRecord(row) : null;
  }

  private toRecord(row: {
    id: string;
    paymentId: string | null;
    channel: NotificationChannel;
    recipient: string;
    template: string;
    payload: Prisma.JsonValue;
    attempts: number;
    status: NotificationLogRecord["status"];
    lastError: string | null;
  }): NotificationLogRecord {
    const rawPayload = (row.payload ?? {}) as Record<string, unknown>;
    const variables: Record<string, string> = {};
    for (const [k, v] of Object.entries(rawPayload)) {
      if (k !== "eventId" && k !== "eventOccurredAt" && v !== undefined && v !== null) {
        variables[k] = String(v);
      }
    }
    return {
      notificationId: row.id,
      paymentId: row.paymentId ?? "",
      channel: row.channel,
      recipient: row.recipient,
      template: row.template as NotificationLogRecord["template"],
      variables,
      attempts: row.attempts,
      status: row.status,
      lastError: row.lastError ?? undefined,
    };
  }
}
