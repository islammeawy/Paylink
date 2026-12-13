export { type DomainEventConsumer } from "./domain-events";

export {
  PAYMENT_EVENT_TYPES,
  type DomainEventEnvelope,
  type PaymentCompletedEventPayload,
  type PaymentDomainEvent,
  type PaymentEventType,
  type PaymentFailedEventPayload,
  type PaymentFundsHeldEventPayload,
  type PaymentInitiatedEventPayload,
  type PaymentRefundedEventPayload,
  type PaymentRejectedEventPayload,
  type PaymentSentToBillerEventPayload,
  type PaymentUnknownEventPayload,
} from "./payment.events";

export {
  NOTIFICATION_EVENT_TYPES,
  type NotificationChannel,
  type NotificationDeliveryOutcomePayload,
  type NotificationDomainEvent,
  type NotificationEventType,
  type NotificationRequestedEventPayload,
  type NotificationTemplateType,
} from "./notification.events";

export {
  BILLER_EVENT_TYPES,
  type BillerCallbackReceivedEventPayload,
  type BillerEventType,
  type BillerIntegrationDomainEvent,
  type ReconciliationPaymentResolvedEventPayload,
} from "./biller.events";

import type { BillerIntegrationDomainEvent } from "./biller.events";
import type { NotificationDomainEvent } from "./notification.events";
import type { PaymentDomainEvent } from "./payment.events";

export type PayLinkDomainEvent =
  | PaymentDomainEvent
  | NotificationDomainEvent
  | BillerIntegrationDomainEvent;
