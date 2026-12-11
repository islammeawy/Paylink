import { ServiceUnavailableError, ValidationError } from "../../../shared/errors";
import { Money, type MoneyInput } from "../../../shared/money";
import { Biller } from "./biller.entity";

export type BillerCategory =
  | "ELECTRICITY"
  | "WATER"
  | "MOBILE_TOPUP"
  | "INTERNET";

export interface InputFieldSchema {
  field: string;
  type: string;
  pattern?: string;
  required: boolean;
  label?: string;
}

export interface InputValidationError {
  field: string;
  message: string;
}

export interface InputValidationOutcome {
  valid: boolean;
  errors: InputValidationError[];
}

export interface BillerServiceProps {
  id: string;
  billerId: string;
  serviceCode: string;
  name: string;
  category: BillerCategory;
  minAmount: MoneyInput;
  maxAmount: MoneyInput;
  inputFields: InputFieldSchema[];
  isActive: boolean;
  createdAt?: Date;
  updatedAt?: Date;
}

export interface UpdateBillerServiceProps {
  name?: string;
  category?: BillerCategory;
  minAmount?: MoneyInput;
  maxAmount?: MoneyInput;
  inputFields?: InputFieldSchema[];
  isActive?: boolean;
}

const ALLOWED_CATEGORIES: ReadonlySet<BillerCategory> = new Set([
  "ELECTRICITY",
  "WATER",
  "MOBILE_TOPUP",
  "INTERNET",
]);

export class BillerServiceEntity {
  private readonly _id: string;
  private readonly _billerId: string;
  private readonly _serviceCode: string;
  private _name: string;
  private _category: BillerCategory;
  private _minAmount: Money;
  private _maxAmount: Money;
  private _inputFields: InputFieldSchema[];
  private _isActive: boolean;
  private readonly _createdAt: Date;
  private _updatedAt: Date;

  private constructor(props: {
    id: string;
    billerId: string;
    serviceCode: string;
    name: string;
    category: BillerCategory;
    minAmount: Money;
    maxAmount: Money;
    inputFields: InputFieldSchema[];
    isActive: boolean;
    createdAt?: Date;
    updatedAt?: Date;
  }) {
    this._id = props.id;
    this._billerId = props.billerId;
    this._serviceCode = props.serviceCode;
    this._name = props.name;
    this._category = props.category;
    this._minAmount = props.minAmount;
    this._maxAmount = props.maxAmount;
    this._inputFields = props.inputFields;
    this._isActive = props.isActive;
    this._createdAt = props.createdAt ?? new Date();
    this._updatedAt = props.updatedAt ?? new Date();
  }

  static create(props: BillerServiceProps): BillerServiceEntity {
    if (typeof props.serviceCode !== "string" || props.serviceCode.trim().length === 0) {
      throw new ValidationError("Service code cannot be empty", "INVALID_SERVICE_DATA");
    }
    if (typeof props.name !== "string" || props.name.trim().length === 0) {
      throw new ValidationError("Service name cannot be empty", "INVALID_SERVICE_DATA");
    }
    if (!ALLOWED_CATEGORIES.has(props.category)) {
      throw new ValidationError(
        `Unsupported biller category: ${String(props.category)}`,
        "INVALID_SERVICE_DATA",
      );
    }

    const { minAmount, maxAmount } = BillerServiceEntity.validateBounds(
      props.minAmount,
      props.maxAmount,
    );
    const inputFields = BillerServiceEntity.validateSchemas(props.inputFields);

    return new BillerServiceEntity({
      id: props.id,
      billerId: props.billerId,
      serviceCode: props.serviceCode.trim().toUpperCase(),
      name: props.name.trim(),
      category: props.category,
      minAmount,
      maxAmount,
      inputFields,
      isActive: props.isActive,
      createdAt: props.createdAt,
      updatedAt: props.updatedAt,
    });
  }

  static reconstitute(props: BillerServiceProps): BillerServiceEntity {
    return new BillerServiceEntity({
      id: props.id,
      billerId: props.billerId,
      serviceCode: props.serviceCode,
      name: props.name,
      category: props.category,
      minAmount: Money.of(props.minAmount),
      maxAmount: Money.of(props.maxAmount),
      inputFields: props.inputFields,
      isActive: props.isActive,
      createdAt: props.createdAt,
      updatedAt: props.updatedAt,
    });
  }

  get id(): string {
    return this._id;
  }

  get billerId(): string {
    return this._billerId;
  }

  get serviceCode(): string {
    return this._serviceCode;
  }

  get name(): string {
    return this._name;
  }

  get category(): BillerCategory {
    return this._category;
  }

  get minAmount(): Money {
    return this._minAmount;
  }

  get maxAmount(): Money {
    return this._maxAmount;
  }

  get inputFields(): InputFieldSchema[] {
    return [...this._inputFields];
  }

  get isActive(): boolean {
    return this._isActive;
  }

  get createdAt(): Date {
    return this._createdAt;
  }

  get updatedAt(): Date {
    return this._updatedAt;
  }

  ensureAvailable(biller: Biller): void {
    biller.assertActive();
    if (!this._isActive) {
      throw new ServiceUnavailableError(
        `Service "${this._serviceCode}" for biller "${biller.code}" is currently disabled`,
        "BILLER_SERVICE_DISABLED",
        { billerCode: biller.code, serviceCode: this._serviceCode },
      );
    }
  }

  validateAmount(amount: MoneyInput): void {
    const parsed = Money.of(amount);
    if (parsed.lessThan(this._minAmount)) {
      throw new ValidationError(
        `Amount ${parsed.toFixedString()} EGP is below service minimum ${this._minAmount.toFixedString()} EGP`,
        "AMOUNT_BELOW_SERVICE_MINIMUM",
        {
          amount: parsed.toFixedString(),
          minAmount: this._minAmount.toFixedString(),
        },
      );
    }
    if (parsed.greaterThan(this._maxAmount)) {
      throw new ValidationError(
        `Amount ${parsed.toFixedString()} EGP exceeds service maximum ${this._maxAmount.toFixedString()} EGP`,
        "AMOUNT_EXCEEDS_SERVICE_MAXIMUM",
        {
          amount: parsed.toFixedString(),
          maxAmount: this._maxAmount.toFixedString(),
        },
      );
    }
  }

  validateInputs(inputs: unknown): InputValidationError[] {
    if (inputs === null || typeof inputs !== "object" || Array.isArray(inputs)) {
      return [{ field: "inputs", message: "Inputs must be a key-value object" }];
    }

    const inputMap = inputs as Record<string, unknown>;
    const errors: InputValidationError[] = [];

    for (const schema of this._inputFields) {
      const rawValue = inputMap[schema.field];
      const isMissing =
        rawValue === undefined ||
        rawValue === null ||
        (typeof rawValue === "string" && rawValue.trim().length === 0);

      if (isMissing) {
        if (schema.required) {
          errors.push({
            field: schema.field,
            message: `${schema.label ?? schema.field} is required`,
          });
        }
        continue;
      }

      if (schema.type === "number") {
        if (
          typeof rawValue !== "number" &&
          (typeof rawValue !== "string" || Number.isNaN(Number(rawValue)))
        ) {
          errors.push({
            field: schema.field,
            message: `${schema.label ?? schema.field} must be numeric`,
          });
          continue;
        }
      } else if (schema.type === "boolean") {
        if (typeof rawValue !== "boolean") {
          errors.push({
            field: schema.field,
            message: `${schema.label ?? schema.field} must be a boolean`,
          });
          continue;
        }
      } else if (typeof rawValue !== "string") {
        errors.push({
          field: schema.field,
          message: `${schema.label ?? schema.field} must be a string`,
        });
        continue;
      }

      if (schema.pattern && typeof rawValue === "string") {
        const regex = new RegExp(schema.pattern);
        if (!regex.test(rawValue.trim())) {
          errors.push({
            field: schema.field,
            message: `${schema.label ?? schema.field} does not match required format`,
          });
        }
      }
    }

    return errors;
  }

  validateRequest(
    biller: Biller,
    inputs: unknown,
    amount?: MoneyInput,
  ): InputValidationOutcome {
    this.ensureAvailable(biller);

    const errors = this.validateInputs(inputs);

    if (amount !== undefined) {
      try {
        this.validateAmount(amount);
      } catch (error) {
        if (error instanceof ValidationError) {
          errors.push({ field: "amount", message: error.message });
        } else {
          throw error;
        }
      }
    }

    return {
      valid: errors.length === 0,
      errors,
    };
  }

  activate(): void {
    this._isActive = true;
    this._updatedAt = new Date();
  }

  disable(): void {
    this._isActive = false;
    this._updatedAt = new Date();
  }

  update(changes: UpdateBillerServiceProps): void {
    if (changes.name !== undefined) {
      if (typeof changes.name !== "string" || changes.name.trim().length === 0) {
        throw new ValidationError("Service name cannot be empty", "INVALID_SERVICE_DATA");
      }
      this._name = changes.name.trim();
    }

    if (changes.category !== undefined) {
      if (!ALLOWED_CATEGORIES.has(changes.category)) {
        throw new ValidationError(
          `Unsupported biller category: ${String(changes.category)}`,
          "INVALID_SERVICE_DATA",
        );
      }
      this._category = changes.category;
    }

    if (changes.minAmount !== undefined || changes.maxAmount !== undefined) {
      const nextMin = changes.minAmount ?? this._minAmount;
      const nextMax = changes.maxAmount ?? this._maxAmount;
      const bounds = BillerServiceEntity.validateBounds(nextMin, nextMax);
      this._minAmount = bounds.minAmount;
      this._maxAmount = bounds.maxAmount;
    }

    if (changes.inputFields !== undefined) {
      this._inputFields = BillerServiceEntity.validateSchemas(changes.inputFields);
    }

    if (changes.isActive !== undefined) {
      this._isActive = changes.isActive;
    }

    this._updatedAt = new Date();
  }

  private static validateBounds(
    minInput: MoneyInput,
    maxInput: MoneyInput,
  ): { minAmount: Money; maxAmount: Money } {
    const minAmount = Money.of(minInput);
    const maxAmount = Money.of(maxInput);

    if (!minAmount.isPositive()) {
      throw new ValidationError(
        "Minimum service amount must be greater than 0.00 EGP",
        "INVALID_SERVICE_BOUNDS",
      );
    }

    if (minAmount.greaterThan(maxAmount)) {
      throw new ValidationError(
        "Minimum service amount cannot exceed maximum service amount",
        "INVALID_SERVICE_BOUNDS",
        {
          minAmount: minAmount.toFixedString(),
          maxAmount: maxAmount.toFixedString(),
        },
      );
    }

    return { minAmount, maxAmount };
  }

  private static validateSchemas(schemas: InputFieldSchema[]): InputFieldSchema[] {
    if (!Array.isArray(schemas)) {
      throw new ValidationError("inputFields must be an array", "INVALID_INPUT_SCHEMA");
    }

    return schemas.map((item) => {
      if (!item || typeof item.field !== "string" || item.field.trim().length === 0) {
        throw new ValidationError("Each input field must have a non-empty field name", "INVALID_INPUT_SCHEMA");
      }
      if (typeof item.type !== "string" || item.type.trim().length === 0) {
        throw new ValidationError(`Input field "${item.field}" must specify a type`, "INVALID_INPUT_SCHEMA");
      }
      if (item.pattern !== undefined) {
        try {
          new RegExp(item.pattern);
        } catch {
          throw new ValidationError(
            `Invalid regex pattern for field "${item.field}"`,
            "INVALID_INPUT_SCHEMA",
          );
        }
      }
      return {
        field: item.field.trim(),
        type: item.type.trim(),
        ...(item.pattern !== undefined ? { pattern: item.pattern } : {}),
        required: Boolean(item.required),
        ...(item.label !== undefined ? { label: item.label.trim() } : {}),
      };
    });
  }
}
