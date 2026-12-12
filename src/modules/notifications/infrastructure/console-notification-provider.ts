import { Injectable } from "@nestjs/common";
import type { NotificationProvider } from "../application";

@Injectable()
export class ConsoleNotificationProvider implements NotificationProvider {
  async send(command: {
    channel: "SMS" | "PUSH" | "EMAIL";
    recipient: string;
    template: string;
    payload: Record<string, unknown>;
  }): Promise<void> {
    void command;
  }
}
