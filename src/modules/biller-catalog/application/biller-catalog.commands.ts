import type {
  BillerCategory,
  InputFieldSchemaDto,
} from "./biller-catalog.port";

export interface CatalogActorContext {
  actorId: string;
  actorRole: string;
  reason?: string;
}

export interface CreateBillerCommand {
  code: string;
  name: string;
  protocol: string;
  isActive?: boolean;
}

export interface UpdateBillerCommand {
  name?: string;
  protocol?: string;
}

export interface CreateBillerServiceCommand {
  serviceCode: string;
  name: string;
  category: BillerCategory;
  minAmount: string;
  maxAmount: string;
  inputFields: InputFieldSchemaDto[];
  isActive?: boolean;
}

export interface UpdateBillerServiceCommand {
  name?: string;
  category?: BillerCategory;
  minAmount?: string;
  maxAmount?: string;
  inputFields?: InputFieldSchemaDto[];
  isActive?: boolean;
}
