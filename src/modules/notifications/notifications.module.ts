import { Module } from "@nestjs/common";
import {
  NOTIFICATION_PROVIDER,
  NOTIFICATION_REPOSITORY,
  NOTIFICATION_SERVICE,
  NotificationServiceImpl,
} from "./application";
import {
  ConsoleNotificationProvider,
  PrismaNotificationRepository,
} from "./infrastructure";

@Module({
  providers: [
    PrismaNotificationRepository,
    {
      provide: NOTIFICATION_REPOSITORY,
      useExisting: PrismaNotificationRepository,
    },
    ConsoleNotificationProvider,
    {
      provide: NOTIFICATION_PROVIDER,
      useExisting: ConsoleNotificationProvider,
    },
    NotificationServiceImpl,
    {
      provide: NOTIFICATION_SERVICE,
      useExisting: NotificationServiceImpl,
    },
  ],
  exports: [NOTIFICATION_SERVICE],
})
export class NotificationsModule {}
