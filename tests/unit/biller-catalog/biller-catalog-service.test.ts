import type { AuditLoggerPort } from "../../../src/shared/audit";
import {
  ConflictError,
  NotFoundError,
  ServiceUnavailableError,
  ValidationError,
} from "../../../src/shared/errors";
import { Biller, BillerServiceEntity } from "../../../src/modules/biller-catalog/domain";
import {
  BillerCatalogServiceImpl,
  type BillerCatalogRepositoryPort,
  type BillerServiceWithParentRecord,
  type BillerWithServicesRecord,
  type CatalogActorContext,
} from "../../../src/modules/biller-catalog/application";

class InMemoryBillerCatalogRepo implements BillerCatalogRepositoryPort {
  public readonly billers = new Map<string, Biller>();
  public readonly services = new Map<string, BillerServiceEntity>();

  async findAllBillers(options?: {
    activeOnly?: boolean;
  }): Promise<BillerWithServicesRecord[]> {
    const result: BillerWithServicesRecord[] = [];
    for (const biller of this.billers.values()) {
      if (options?.activeOnly && !biller.isActive) {
        continue;
      }
      const billerServices = [...this.services.values()].filter(
        (svc) => svc.billerId === biller.id && (!options?.activeOnly || svc.isActive),
      );
      result.push({ biller, services: billerServices });
    }
    return result;
  }

  async findBillerById(id: string): Promise<Biller | null> {
    return this.billers.get(id) ?? null;
  }

  async findBillerByCode(code: string): Promise<Biller | null> {
    for (const biller of this.billers.values()) {
      if (biller.code === code) {
        return biller;
      }
    }
    return null;
  }

  async saveBiller(biller: Biller): Promise<Biller> {
    this.billers.set(biller.id, biller);
    return biller;
  }

  async findServiceById(
    serviceId: string,
  ): Promise<BillerServiceWithParentRecord | null> {
    const service = this.services.get(serviceId);
    if (!service) {
      return null;
    }
    const biller = this.billers.get(service.billerId);
    if (!biller) {
      return null;
    }
    return { biller, service };
  }

  async findServiceByCode(
    billerCode: string,
    serviceCode: string,
  ): Promise<BillerServiceWithParentRecord | null> {
    const biller = await this.findBillerByCode(billerCode);
    if (!biller) {
      return null;
    }
    const service = await this.findServiceByBillerAndCode(biller.id, serviceCode);
    if (!service) {
      return null;
    }
    return { biller, service };
  }

  async findServiceByBillerAndCode(
    billerId: string,
    serviceCode: string,
  ): Promise<BillerServiceEntity | null> {
    for (const svc of this.services.values()) {
      if (svc.billerId === billerId && svc.serviceCode === serviceCode) {
        return svc;
      }
    }
    return null;
  }

  async saveService(service: BillerServiceEntity): Promise<BillerServiceEntity> {
    this.services.set(service.id, service);
    return service;
  }
}

describe("BillerCatalogServiceImpl (Application Use Cases)", () => {
  let repo: InMemoryBillerCatalogRepo;
  let auditLogger: jest.Mocked<AuditLoggerPort>;
  let service: BillerCatalogServiceImpl;

  const adminActor: CatalogActorContext = {
    actorId: "admin-1",
    actorRole: "ADMIN",
    reason: "Catalog maintenance",
  };

  beforeEach(() => {
    repo = new InMemoryBillerCatalogRepo();
    auditLogger = { record: jest.fn().mockResolvedValue(undefined) };
    service = new BillerCatalogServiceImpl(repo, auditLogger);
  });

  it("creates billers & services, prevents duplicates, and records audit logs", async () => {
    const createdBiller = await service.createBiller(
      {
        code: "electroco",
        name: "ElectroCo",
        protocol: "rest_json",
      },
      adminActor,
    );

    expect(createdBiller.code).toBe("ELECTROCO");
    expect(createdBiller.protocol).toBe("REST_JSON");
    expect(auditLogger.record).toHaveBeenCalledWith(
      expect.objectContaining({
        actorId: "admin-1",
        action: "BILLER_CREATED",
        entityType: "Biller",
        entityId: createdBiller.id,
      }),
    );

    await expect(
      service.createBiller(
        { code: "ELECTROCO", name: "Duplicate", protocol: "REST_JSON" },
        adminActor,
      ),
    ).rejects.toThrow(ConflictError);

    const createdService = await service.createService(
      createdBiller.id,
      {
        serviceCode: "electricity",
        name: "Electricity Bill",
        category: "ELECTRICITY",
        minAmount: "5.00",
        maxAmount: "10000.00",
        inputFields: [
          {
            field: "meter_number",
            type: "regex",
            pattern: "^[0-9]{10}$",
            required: true,
          },
        ],
      },
      adminActor,
    );

    expect(createdService.serviceCode).toBe("ELECTRICITY");
    expect(createdService.minAmount).toBe("5.00");
    expect(auditLogger.record).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "BILLER_SERVICE_CREATED",
        entityType: "BillerService",
        entityId: createdService.serviceId,
      }),
    );

    await expect(
      service.createService(
        createdBiller.id,
        {
          serviceCode: "ELECTRICITY",
          name: "Duplicate Service",
          category: "ELECTRICITY",
          minAmount: "5.00",
          maxAmount: "100.00",
          inputFields: [],
        },
        adminActor,
      ),
    ).rejects.toThrow(ConflictError);
  });

  it("filters inactive billers and services from listActiveBillers and throws 503 on validation", async () => {
    const elec = await service.createBiller(
      { code: "ELECTROCO", name: "ElectroCo", protocol: "REST_JSON" },
      adminActor,
    );
    const aqua = await service.createBiller(
      { code: "AQUACO", name: "AquaCo", protocol: "SOAP_XML" },
      adminActor,
    );

    const elecSvc = await service.createService(
      elec.id,
      {
        serviceCode: "ELECTRICITY",
        name: "Electricity",
        category: "ELECTRICITY",
        minAmount: "5.00",
        maxAmount: "10000.00",
        inputFields: [
          { field: "meter_number", type: "regex", pattern: "^[0-9]{10}$", required: true },
        ],
      },
      adminActor,
    );

    await service.createService(
      aqua.id,
      {
        serviceCode: "WATER",
        name: "Water",
        category: "WATER",
        minAmount: "5.00",
        maxAmount: "10000.00",
        inputFields: [
          { field: "account_number", type: "regex", pattern: "^[0-9]{8}$", required: true },
        ],
      },
      adminActor,
    );

    await service.setBillerStatus(aqua.id, false, adminActor);

    const active = await service.listActiveBillers();
    expect(active).toHaveLength(1);
    expect(active[0].code).toBe("ELECTROCO");

    await expect(
      service.validatePaymentInput({
        billerCode: "AQUACO",
        serviceCode: "WATER",
        inputs: { account_number: "12345678" },
      }),
    ).rejects.toThrow(ServiceUnavailableError);

    await expect(
      service.getActiveServiceSchemaByCode("AQUACO", "WATER"),
    ).rejects.toThrow(ServiceUnavailableError);

    const valid = await service.validatePaymentInput({
      serviceId: elecSvc.serviceId,
      inputs: { meter_number: "1234567890" },
      amount: "350.00",
    });
    expect(valid.valid).toBe(true);
    expect(valid.serviceConfig.billerCode).toBe("ELECTROCO");

    const invalid = await service.validatePaymentInput({
      billerCode: "electroco",
      serviceCode: "electricity",
      inputs: { meter_number: "bad" },
      amount: "2.00",
    });
    expect(invalid.valid).toBe(false);
    expect(invalid.errors).toHaveLength(2);
  });

  it("updates biller & service configuration and records old/new values in audit log", async () => {
    const biller = await service.createBiller(
      { code: "NETCO", name: "NetCo", protocol: "BATCH_CSV" },
      adminActor,
    );
    const svc = await service.createService(
      biller.id,
      {
        serviceCode: "INTERNET",
        name: "Home ADSL",
        category: "INTERNET",
        minAmount: "50.00",
        maxAmount: "2000.00",
        inputFields: [
          { field: "landline_number", type: "regex", pattern: "^0[0-9]{9}$", required: true },
        ],
      },
      adminActor,
    );

    const updatedBiller = await service.updateBiller(
      biller.id,
      { name: "NetCo Fiber" },
      adminActor,
    );
    expect(updatedBiller.name).toBe("NetCo Fiber");

    const updatedSvc = await service.updateService(
      svc.serviceId,
      { maxAmount: "3000.00", isActive: false },
      adminActor,
    );
    expect(updatedSvc.maxAmount).toBe("3000.00");
    expect(updatedSvc.isServiceActive).toBe(false);

    expect(auditLogger.record).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "BILLER_SERVICE_UPDATED",
        oldValue: expect.objectContaining({ maxAmount: "2000.00", isActive: true }),
        newValue: expect.objectContaining({ maxAmount: "3000.00", isActive: false }),
      }),
    );

    await service.setBillerStatus(biller.id, false, adminActor);
    await service.setBillerStatus(biller.id, true, adminActor);
    const fetched = await service.getServiceConfig(svc.serviceId);
    expect(fetched.billerName).toBe("NetCo Fiber");
    const byCode = await service.getServiceConfigByCode("NETCO", "INTERNET");
    expect(byCode.serviceId).toBe(svc.serviceId);
  });

  it("throws NotFoundError and ValidationError for unknown IDs or missing lookup identifiers", async () => {
    await expect(service.getServiceConfig("missing-id")).rejects.toThrow(NotFoundError);
    await expect(
      service.getServiceConfigByCode("NOPE", "NONE"),
    ).rejects.toThrow(NotFoundError);
    await expect(
      service.validatePaymentInput({ inputs: {} }),
    ).rejects.toThrow(ValidationError);
    await expect(
      service.updateBiller("missing-biller", { name: "X" }, adminActor),
    ).rejects.toThrow(NotFoundError);
  });
});
