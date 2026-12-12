import { Injectable } from "@nestjs/common";
import { ServiceUnavailableError } from "../../../shared/errors";
import type {
  BillerDispatchRequest,
  BillerDispatchResult,
  BillerGatewayPort,
  BillerInquiryRequest,
  BillerInquiryResponse,
  BillerStatusQueryRequest,
  BillerStatusQueryResult,
} from "../application";

/**
 * Phase 1 stub for Student 4's Biller Integration gateway.
 * Fails loudly when invoked until BillerIntegrationModule and mock billers
 * are wired in later phases.
 *
 * TODO(student4): Replace with Student 4's BillerIntegrationModule gateway.
 */
@Injectable()
export class StubBillerGatewayAdapter implements BillerGatewayPort {
  async inquire(request: BillerInquiryRequest): Promise<BillerInquiryResponse> {
    throw new ServiceUnavailableError(
      `Biller gateway stub cannot inquire biller "${request.billerCode}" until Student 4 BillerIntegrationModule is implemented`,
      "BILLER_GATEWAY_NOT_IMPLEMENTED",
    );
  }

  async dispatchPayment(
    request: BillerDispatchRequest,
  ): Promise<BillerDispatchResult> {
    throw new ServiceUnavailableError(
      `Biller gateway stub cannot dispatch payment "${request.paymentId}" until Student 4 BillerIntegrationModule is implemented`,
      "BILLER_GATEWAY_NOT_IMPLEMENTED",
    );
  }

  async queryPaymentStatus(
    request: BillerStatusQueryRequest,
  ): Promise<BillerStatusQueryResult> {
    throw new ServiceUnavailableError(
      `Biller gateway stub cannot query payment "${request.paymentId}" until Student 4 BillerIntegrationModule is implemented`,
      "BILLER_GATEWAY_NOT_IMPLEMENTED",
    );
  }
}
