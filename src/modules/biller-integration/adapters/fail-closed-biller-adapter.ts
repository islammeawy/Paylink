import { Injectable } from "@nestjs/common";
import type {
  BillerAdapterPort,
  BillerPaymentOutcome,
  BillerPaymentRequest,
} from "../ports";

@Injectable()
export class FailClosedBillerAdapter implements BillerAdapterPort {
  async pay(request: BillerPaymentRequest): Promise<BillerPaymentOutcome> {
    return {
      status: "UNKNOWN",
      billerReference: request.billerReference,
      message: "Biller adapter integration is not configured",
    };
  }

  async queryStatus(
    billerCode: string,
    paymentReference: string,
  ): Promise<BillerPaymentOutcome> {
    return {
      status: "UNKNOWN",
      message: `No biller status integration for ${billerCode} / ${paymentReference}`,
    };
  }
}
