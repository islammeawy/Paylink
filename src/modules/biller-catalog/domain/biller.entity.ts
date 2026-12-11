import { ServiceUnavailableError, ValidationError } from "../../../shared/errors";

export interface BillerProps {
  id: string;
  code: string;
  name: string;
  protocol: string;
  isActive: boolean;
  createdAt?: Date;
  updatedAt?: Date;
}

export interface UpdateBillerProps {
  name?: string;
  protocol?: string;
  isActive?: boolean;
}

export class Biller {
  private readonly _id: string;
  private readonly _code: string;
  private _name: string;
  private _protocol: string;
  private _isActive: boolean;
  private readonly _createdAt: Date;
  private _updatedAt: Date;

  private constructor(props: BillerProps) {
    this._id = props.id;
    this._code = props.code;
    this._name = props.name;
    this._protocol = props.protocol;
    this._isActive = props.isActive;
    this._createdAt = props.createdAt ?? new Date();
    this._updatedAt = props.updatedAt ?? new Date();
  }

  static create(props: BillerProps): Biller {
    const code = Biller.requireNonEmpty(props.code, "Biller code").toUpperCase();
    const name = Biller.requireNonEmpty(props.name, "Biller name");
    const protocol = Biller.requireNonEmpty(props.protocol, "Biller protocol").toUpperCase();

    return new Biller({
      ...props,
      code,
      name,
      protocol,
    });
  }

  static reconstitute(props: BillerProps): Biller {
    return new Biller(props);
  }

  get id(): string {
    return this._id;
  }

  get code(): string {
    return this._code;
  }

  get name(): string {
    return this._name;
  }

  get protocol(): string {
    return this._protocol;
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

  assertActive(): void {
    if (!this._isActive) {
      throw new ServiceUnavailableError(
        `Biller "${this._code}" is currently disabled`,
        "BILLER_DISABLED",
        { billerCode: this._code },
      );
    }
  }

  activate(): void {
    this._isActive = true;
    this._updatedAt = new Date();
  }

  disable(): void {
    this._isActive = false;
    this._updatedAt = new Date();
  }

  update(changes: UpdateBillerProps): void {
    if (changes.name !== undefined) {
      this._name = Biller.requireNonEmpty(changes.name, "Biller name");
    }
    if (changes.protocol !== undefined) {
      this._protocol = Biller.requireNonEmpty(
        changes.protocol,
        "Biller protocol",
      ).toUpperCase();
    }
    if (changes.isActive !== undefined) {
      this._isActive = changes.isActive;
    }
    this._updatedAt = new Date();
  }

  private static requireNonEmpty(value: string, fieldLabel: string): string {
    if (typeof value !== "string" || value.trim().length === 0) {
      throw new ValidationError(
        `${fieldLabel} cannot be empty`,
        "INVALID_BILLER_DATA",
        { field: fieldLabel },
      );
    }
    return value.trim();
  }
}
