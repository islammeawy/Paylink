import { Module } from "@nestjs/common";
import { DatabaseModule } from "../../infrastructure/database/database.module";
import { MessagingModule } from "../../infrastructure/messaging";
import { NotificationController } from "./api/notification.controller";
import {
  NOTIFICATION_DELIVERY_PORT,
  NOTIFICATION_REPOSITORY,
  NOTIFICATION_SERVICE,
} from "./application/notification.port";
import { NotificationServiceImpl } from "./application/notification.service";
import { NotificationWorker } from "./application/notification.worker";
import { BrokerNotificationConsumer } from "./infrastructure/broker-notification-consumer";
import { ConsoleNotificationDelivery } from "./infrastructure/console-notification-delivery";
import { PrismaNotificationRepository } from "./infrastructure/prisma-notification.repository";

@Module({
  controllers: [NotificationController],
  imports: [DatabaseModule, MessagingModule],
  providers: [
    PrismaNotificationRepository,
    { provide: NOTIFICATION_REPOSITORY, useExisting: PrismaNotificationRepository },
    ConsoleNotificationDelivery,
    { provide: NOTIFICATION_DELIVERY_PORT, useExisting: ConsoleNotificationDelivery },
    NotificationServiceImpl,
    { provide: NOTIFICATION_SERVICE, useExisting: NotificationServiceImpl },
    NotificationWorker,
    BrokerNotificationConsumer,
  ],
  exports: [NOTIFICATION_SERVICE],
})
export class NotificationsModule {}
