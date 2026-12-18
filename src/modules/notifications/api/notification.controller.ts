import { Controller, Get, Inject, Param, Query } from "@nestjs/common";
import { ApiOperation, ApiQuery, ApiTags } from "@nestjs/swagger";
import {
  NOTIFICATION_SERVICE,
  type NotificationService,
} from "../application/notification.port";

@ApiTags("Notifications")
@Controller("api/v1/notifications")
export class NotificationController {
  constructor(
    @Inject(NOTIFICATION_SERVICE)
    private readonly notifications: NotificationService,
  ) {}

  @Get()
  @ApiOperation({ summary: "List recent notification delivery logs" })
  @ApiQuery({ name: "recipient", required: false })
  @ApiQuery({ name: "paymentId", required: false })
  list(
    @Query("recipient") recipient?: string,
    @Query("paymentId") paymentId?: string,
  ) {
    return this.notifications.listNotifications?.({ recipient, paymentId }) ?? [];
  }

  @Get(":id")
  @ApiOperation({ summary: "Get a notification log entry by ID" })
  getOne(@Param("id") id: string) {
    return this.notifications.getNotification?.(id);
  }
}
