import { Inject, Injectable } from "@nestjs/common";
import { AUDIT_LOGGER_PORT, type AuditLoggerPort } from "../../../shared/audit";
import {
  BILLER_CATALOG_SERVICE,
  type BillerCatalogService,
} from "../../biller-catalog/application";
import {
  FEE_CALCULATOR,
  type FeeCalculator,
} from "../../fees-commissions/application";
import {
  FRAUD_CHECKER,
  type FraudChecker,
} from "../../fraud-checks/application";
import {
  BILLER_GATEWAY_PORT,
  type BillerGatewayPort,
} from "./biller-gateway.port";
import {
  PAYMENT_EVENT_PUBLISHER_PORT,
  type PaymentEventPublisherPort,
} from "./payment-event-publisher.port";
import {
  WALLET_GATEWAY_PORT,
  type WalletGatewayPort,
} from "./wallet-gateway.port";

export interface PaymentModuleWiringSnapshot {
  billerCatalogWired: boolean;
  feeCalculatorWired: boolean;
  fraudCheckerWired: boolean;
  walletGatewayWired: boolean;
  billerGatewayWired: boolean;
  eventPublisherWired: boolean;
  auditLoggerWired: boolean;
}

/**
 * Phase 1 application service shell for PaymentProcessing.
 * Wires Student 2's public ports and Student 1/4 outbound port contracts.
 */
@Injectable()
export class PaymentProcessingService {
  constructor(
    @Inject(BILLER_CATALOG_SERVICE)
    private readonly billerCatalog: BillerCatalogService,
    @Inject(FEE_CALCULATOR)
    private readonly feeCalculator: FeeCalculator,
    @Inject(FRAUD_CHECKER)
    private readonly fraudChecker: FraudChecker,
    @Inject(WALLET_GATEWAY_PORT)
    private readonly walletGateway: WalletGatewayPort,
    @Inject(BILLER_GATEWAY_PORT)
    private readonly billerGateway: BillerGatewayPort,
    @Inject(PAYMENT_EVENT_PUBLISHER_PORT)
    private readonly eventPublisher: PaymentEventPublisherPort,
    @Inject(AUDIT_LOGGER_PORT)
    private readonly auditLogger: AuditLoggerPort,
  ) {}

  getWiringSnapshot(): PaymentModuleWiringSnapshot {
    return {
      billerCatalogWired: Boolean(this.billerCatalog),
      feeCalculatorWired: Boolean(this.feeCalculator),
      fraudCheckerWired: Boolean(this.fraudChecker),
      walletGatewayWired: Boolean(this.walletGateway),
      billerGatewayWired: Boolean(this.billerGateway),
      eventPublisherWired: Boolean(this.eventPublisher),
      auditLoggerWired: Boolean(this.auditLogger),
    };
  }
}
