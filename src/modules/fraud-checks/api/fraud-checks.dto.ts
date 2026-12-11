import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import {
  IsDateString,
  IsIn,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
} from "class-validator";
import type { FraudBlockType } from "../application";

export class UpdateFraudLimitsDto {
  @ApiPropertyOptional({ example: "5000.00" })
  @IsOptional()
  @IsString()
  basicDailyLimit?: string;

  @ApiPropertyOptional({ example: "30000.00" })
  @IsOptional()
  @IsString()
  verifiedDailyLimit?: string;

  @ApiPropertyOptional({ example: "5.00" })
  @IsOptional()
  @IsString()
  minPaymentAmount?: string;

  @ApiPropertyOptional({ example: "10000.00" })
  @IsOptional()
  @IsString()
  maxPaymentAmount?: string;

  @ApiPropertyOptional({ example: 5 })
  @IsOptional()
  @IsNumber()
  velocityMaxAttempts?: number;

  @ApiPropertyOptional({ example: 60 })
  @IsOptional()
  @IsNumber()
  velocityWindowSeconds?: number;

  @ApiPropertyOptional({ example: 10 })
  @IsOptional()
  @IsNumber()
  velocityBlockMinutes?: number;

  @ApiPropertyOptional({ example: "Holiday fraud threshold adjustment" })
  @IsOptional()
  @IsString()
  reason?: string;
}

export class CreateFraudBlockDto {
  @ApiProperty({ example: "cust-123" })
  @IsString()
  @IsNotEmpty()
  customerId!: string;

  @ApiPropertyOptional({
    enum: ["MANUAL", "VELOCITY"],
    default: "MANUAL",
    example: "MANUAL",
  })
  @IsOptional()
  @IsIn(["MANUAL", "VELOCITY"])
  blockType?: FraudBlockType;

  @ApiProperty({ example: "Manual fraud hold pending customer verification" })
  @IsString()
  @IsNotEmpty()
  reason!: string;

  @ApiPropertyOptional({
    example: "2026-12-12T00:00:00.000Z",
    description: "Optional expiration timestamp (omit for indefinite manual block)",
  })
  @IsOptional()
  @IsDateString()
  blockedUntil?: string;
}
