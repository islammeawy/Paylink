import { ValidationError } from "../../../shared/errors";

export type AccountVerificationLevel = "BASIC" | "VERIFIED";
export type AccountStatus = "ACTIVE" | "BLOCKED" | "CLOSED";
export type AccountRole = "CUSTOMER" | "AGENT" | "SUPPORT" | "ADMIN";

export interface AccountProps {
  id: string;
  phoneNumber: string;
  fullName: string;
  nationalId?: string;
  tier: AccountVerificationLevel;
  status: AccountStatus;
  role: AccountRole;
}

export class Account {
  private constructor(private props: AccountProps) {}

  static create(props: AccountProps): Account {
    if (!props.phoneNumber.trim()) {
      throw new ValidationError("Phone number is required", "PHONE_NUMBER_REQUIRED");
    }
    if (!props.fullName.trim()) {
      throw new ValidationError("Full name is required", "FULL_NAME_REQUIRED");
    }
    return new Account(props);
  }

  verify(nationalId: string): void {
    if (!nationalId.trim()) {
      throw new ValidationError("National ID is required", "NATIONAL_ID_REQUIRED");
    }
    if (this.props.status === "CLOSED") {
      throw new ValidationError("A closed account cannot be verified", "ACCOUNT_CLOSED");
    }
    this.props.nationalId = nationalId.trim();
    this.props.tier = "VERIFIED";
  }

  get id(): string {
    return this.props.id;
  }

  get phoneNumber(): string {
    return this.props.phoneNumber;
  }

  get fullName(): string {
    return this.props.fullName;
  }

  get nationalId(): string | undefined {
    return this.props.nationalId;
  }

  get tier(): AccountVerificationLevel {
    return this.props.tier;
  }

  get status(): AccountStatus {
    return this.props.status;
  }

  get role(): AccountRole {
    return this.props.role;
  }
}
