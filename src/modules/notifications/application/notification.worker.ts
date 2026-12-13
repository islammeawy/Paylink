import { Inject, Injectable, OnModuleDestroy, OnModuleInit } from "@nestjs/common";
import { NOTIFICATION_SERVICE, type NotificationService } from "./notification.port";

@Injectable()
export class NotificationWorker implements OnModuleInit, OnModuleDestroy {
  private timer?: ReturnType<typeof setInterval>;
  private running = false;

  constructor(@Inject(NOTIFICATION_SERVICE) private readonly notifications: NotificationService) {}

  onModuleInit(): void {
    const interval = this.readInterval(process.env.NOTIFICATION_POLL_MS, 1000, 250);
    this.timer = setInterval(() => void this.run(), interval);
    this.timer.unref?.();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  private async run(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      await this.notifications.poll();
    } catch {
      // The outbox and notification logs remain persisted for a later poll.
    } finally {
      this.running = false;
    }
  }

  private readInterval(value: string | undefined, fallback: number, minimum: number): number {
    const parsed = Number(value ?? fallback);
    return Number.isFinite(parsed) && parsed >= minimum ? parsed : fallback;
  }
}
