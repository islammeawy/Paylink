import { SettlementMatcher } from "../../../src/modules/reconciliation/domain/settlement-matcher";
import { Money } from "../../../src/shared/money";

describe("SettlementMatcher", () => {
  it("matches equal biller reference, amount, and status", () => {
    expect(
      SettlementMatcher.match({
        billerReference: "ELEC-7788",
        billerAmount: "352.50",
        billerStatus: "CONFIRMED",
        paylinkPaymentId: "PAY-1",
        paylinkAmount: "352.50",
        paylinkStatus: "COMPLETED",
      }),
    ).toEqual({
      status: "MATCHED",
      paylinkPaymentId: "PAY-1",
      notes: "Settlement record matched",
    });
  });

  it("flags a biller-only or PayLink-only difference", () => {
    expect(
      SettlementMatcher.match({
        billerReference: "ELEC-7788",
        billerAmount: "352.50",
        billerStatus: "CONFIRMED",
      }),
    ).toMatchObject({ status: "BILLER_ONLY" });

    expect(
      SettlementMatcher.match({
        billerReference: "ELEC-7788",
        billerAmount: "352.50",
        billerStatus: "CONFIRMED",
        paylinkPaymentId: "PAY-1",
        paylinkAmount: "352.50",
        paylinkStatus: "FAILED",
      }),
    ).toMatchObject({ status: "STATUS_MISMATCH" });
  });

  it("uses exact money for amount mismatches", () => {
    const biller = Money.of("352.50");
    expect(
      SettlementMatcher.match({
        billerReference: "ELEC-7788",
        billerAmount: biller.toFixedString(),
        billerStatus: "CONFIRMED",
        paylinkPaymentId: "PAY-1",
        paylinkAmount: "352.49",
        paylinkStatus: "COMPLETED",
      }),
    ).toMatchObject({ status: "AMOUNT_MISMATCH" });
  });
});
