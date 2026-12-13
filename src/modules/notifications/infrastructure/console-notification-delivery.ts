import { Injectable } from "@nestjs/common";
import { renderNotification } from "../domain/message-templates";
import type {
  NotificationDeliveryPort,
  NotificationDeliveryRequest,
} from "../application/notification.port";

/** Container-safe provider placeholder; replace with SMS/push/email adapters when credentials exist. */
@Injectable()
export class ConsoleNotificationDelivery implements NotificationDeliveryPort {
  async deliver(request: NotificationDeliveryRequest): Promise<void> {
    const message = renderNotification(request.template, request.variables);
    console.info(JSON.stringify({
      type: "notification.delivery.stub",
      notificationId: request.notificationId,
      channel: request.channel,
      recipient: request.recipient,
      subject: message.subject,
      body: message.body,
    }));
  }
}
