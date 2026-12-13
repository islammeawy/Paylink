import { ReconciliationServiceImpl } from "../../../src/modules/reconciliation/application/reconciliation.service";
import type { ReconciliationRepositoryPort } from "../../../src/modules/reconciliation/application/reconciliation.repository.port";
import type { PaymentService } from "../../../src/modules/payment-processing/application/payment.port";

describe("ReconciliationServiceImpl", () => {
  const createMocks = () => {
    const repository: jest.Mocked<ReconciliationRepositoryPort> = {
      importFile: jest.fn().mockResolvedValue({
        fileId: "file-1",
        billerCode: "ELECTROCO",
        settlementDate: "2026-12-13",
        totalRecords: 2,
        matchedCount: 1,
        discrepancyCount: 1,
        records: [],
      }),
    };
    const payments = {
      findByBillerReference: jest.fn(),
      resolveUnknown: jest.fn().mockResolvedValue({}),
    } as unknown as jest.Mocked<PaymentService>;

    return {
      service: new ReconciliationServiceImpl(repository, payments),
      repository,
      payments,
    };
  };

  it("rejects empty billerCode or empty settlement file", async () => {
    const { service } = createMocks();

    await expect(
      service.importSettlement({
        billerCode: "   ",
        settlementDate: "2026-12-13",
        fileName: "empty.csv",
        fileContent: "a,b\n1,2",
        records: [],
        uploadedBy: "ADMIN",
      }),
    ).rejects.toThrow("Biller code is required");

    await expect(
      service.importSettlement({
        billerCode: "ELECTROCO",
        settlementDate: "2026-12-13",
        fileName: "empty.csv",
        fileContent: "   ",
        records: [],
        uploadedBy: "ADMIN",
      }),
    ).rejects.toThrow("Settlement file is empty");
  });

  it("parses CSV settlements and resolves UNKNOWN payments on confirmation or refusal", async () => {
    const { service, repository, payments } = createMocks();

    payments.findByBillerReference
      .mockResolvedValueOnce({
        id: "pay-1",
        totalAmount: "352.50",
        state: "UNKNOWN",
      } as never)
      .mockResolvedValueOnce({
        id: "pay-2",
        totalAmount: "100.00",
        state: "UNKNOWN",
      } as never);

    const csv = [
      'biller_reference,external_payment_id,amount,biller_status',
      '"ELEC-1",ext-1,352.50,CONFIRMED',
      'ELEC-2,ext-2,100.00,NOT_FOUND',
    ].join("\n");

    const report = await service.importSettlement({
      billerCode: "ELECTROCO",
      settlementDate: "2026-12-13",
      fileName: "electroco-2026-12-13.csv",
      fileContent: csv,
      records: [],
      uploadedBy: "ADMIN",
    });

    expect(report).toBeDefined();
    expect(payments.resolveUnknown).toHaveBeenNthCalledWith(
      1,
      "pay-1",
      "CONFIRMED",
      "ELEC-1",
    );
    expect(payments.resolveUnknown).toHaveBeenNthCalledWith(
      2,
      "pay-2",
      "REFUSED",
      "ELEC-2",
      "Settlement proves no successful payment: NOT_FOUND",
    );
    expect(repository.importFile).toHaveBeenCalledTimes(1);
  });

  it("returns empty array when CSV has fewer than 2 lines", () => {
    const { service } = createMocks();
    expect(service.parseCsv("biller_reference,amount")).toEqual([]);
  });
});
