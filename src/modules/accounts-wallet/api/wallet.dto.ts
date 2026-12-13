import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { IsIn, IsNotEmpty, IsOptional, IsString } from "class-validator";

export class RegisterAccountDto {
  @ApiProperty({ example: "+201012345678" })
  @IsString()
  @IsNotEmpty()
  phoneNumber!: string;

  @ApiProperty({ example: "Sara Ahmed" })
  @IsString()
  @IsNotEmpty()
  fullName!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  nationalId?: string;

  @ApiPropertyOptional({ enum: ["CUSTOMER", "AGENT"], default: "CUSTOMER" })
  @IsOptional()
  @IsIn(["CUSTOMER", "AGENT"])
  role?: "CUSTOMER" | "AGENT";
}

export class VerifyAccountDto {
  @ApiProperty({ example: "29801011234567" })
  @IsString()
  @IsNotEmpty()
  nationalId!: string;
}

export class TopUpWalletDto {
  @ApiProperty({ example: "wallet-1" })
  @IsString()
  @IsNotEmpty()
  walletId!: string;

  @ApiProperty({ example: "500.00" })
  @IsString()
  @IsNotEmpty()
  amount!: string;

  @ApiProperty({ example: "TOP-UP-001" })
  @IsString()
  @IsNotEmpty()
  reference!: string;

  @ApiProperty({ enum: ["SIMULATED_CARD", "AGENT_CASH"] })
  @IsIn(["SIMULATED_CARD", "AGENT_CASH"])
  source!: "SIMULATED_CARD" | "AGENT_CASH";
}

export class RefundRequestDto {
  @ApiProperty({ example: "payment-1" })
  @IsString()
  @IsNotEmpty()
  paymentId!: string;

  @ApiProperty({ example: "customer-1" })
  @IsString()
  @IsNotEmpty()
  requestedBy!: string;

  @ApiProperty({ example: "352.50" })
  @IsString()
  @IsNotEmpty()
  amount!: string;

  @ApiProperty({ example: "Biller did not provide the service" })
  @IsString()
  @IsNotEmpty()
  reason!: string;
}

export class RefundDecisionDto {
  @ApiProperty({ example: "refund-1" })
  @IsString()
  @IsNotEmpty()
  refundRequestId!: string;

  @ApiProperty({ example: "Approved after settlement review" })
  @IsString()
  @IsNotEmpty()
  reason!: string;
}
