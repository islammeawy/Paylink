import type { NotificationTemplateType } from "../../../shared/events";

export interface NotificationMessage {
  subject?: string;
  body: string;
}

export interface NotificationVariables {
  billerCode?: string;
  totalAmount?: string;
  billerReference?: string;
  failureReason?: string;
  reason?: string;
}

export function renderNotification(
  template: NotificationTemplateType,
  variables: NotificationVariables,
): NotificationMessage {
  const biller = variables.billerCode ?? "your biller";
  const amount = variables.totalAmount ?? "the payment amount";
  const reference = variables.billerReference
    ? ` Reference: ${variables.billerReference}.`
    : "";

  switch (template) {
    case "PAYMENT_COMPLETED":
      return {
        subject: "PayLink payment complete",
        body: `Your ${biller} payment of EGP ${amount} is complete.${reference}`,
      };
    case "PAYMENT_FAILED_REFUNDED":
      return {
        subject: "PayLink payment failed and refunded",
        body: `Your ${biller} payment of EGP ${amount} failed and the held funds were released. Reason: ${variables.failureReason ?? variables.reason ?? "Biller rejected the payment"}.`,
      };
    case "PAYMENT_REJECTED":
      return {
        subject: "PayLink payment rejected",
        body: `Your ${biller} payment of EGP ${amount} was rejected. Reason: ${variables.reason ?? variables.failureReason ?? "Payment policy check failed"}.`,
      };
    case "PAYMENT_PENDING_UNKNOWN":
      return {
        subject: "PayLink payment is being checked",
        body: `Your ${biller} payment is still being checked. The held amount is EGP ${amount}. We will notify you when it is resolved.`,
      };
  }
}
