import { Biller } from "../domain/biller.entity";
import { BillerServiceEntity } from "../domain/biller-service.entity";

export const BILLER_CATALOG_REPOSITORY = Symbol("BILLER_CATALOG_REPOSITORY");

export interface BillerWithServicesRecord {
  biller: Biller;
  services: BillerServiceEntity[];
}

export interface BillerServiceWithParentRecord {
  biller: Biller;
  service: BillerServiceEntity;
}

export interface BillerCatalogRepositoryPort {
  findAllBillers(options?: {
    activeOnly?: boolean;
  }): Promise<BillerWithServicesRecord[]>;
  findBillerById(id: string): Promise<Biller | null>;
  findBillerByCode(code: string): Promise<Biller | null>;
  saveBiller(biller: Biller): Promise<Biller>;
  findServiceById(
    serviceId: string,
  ): Promise<BillerServiceWithParentRecord | null>;
  findServiceByCode(
    billerCode: string,
    serviceCode: string,
  ): Promise<BillerServiceWithParentRecord | null>;
  findServiceByBillerAndCode(
    billerId: string,
    serviceCode: string,
  ): Promise<BillerServiceEntity | null>;
  saveService(service: BillerServiceEntity): Promise<BillerServiceEntity>;
}
