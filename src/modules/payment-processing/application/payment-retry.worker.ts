import { Inject, Injectable, OnModuleDestroy, OnModuleInit } from "@nestjs/common";
import { PAYMENT_SERVICE, type PaymentService } from "./payment.port";

/** Polls persisted retry schedules inside the API container; status queries never resubmit payments. */
@Injectable()
export class PaymentRetryWorker implements OnModuleInit, OnModuleDestroy {
  private timer?: ReturnType<typeof setInterval>;
  private running = false;

  constructor(@Inject(PAYMENT_SERVICE) private readonly payments: PaymentService) {}

  onModuleInit(): void {
    const configured = Number(process.env.PAYMENT_RETRY_POLL_MS ?? "1000");
    const interval = Number.isFinite(configured) && configured >= 250 ? configured : 1000;
    this.timer = setInterval(() => void this.poll(), interval);
    this.timer.unref?.();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  private async poll(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      await this.payments.processDueRetries();
    } catch {
      // A failed poll leaves pending database attempts eligible for the next pass.
    } finally {
      this.running = false;
    }
  }
}
