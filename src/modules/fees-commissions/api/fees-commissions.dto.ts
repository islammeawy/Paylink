import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import {
  IsBoolean,
  IsDateString,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
} from "class-validator";
import type { FeeStrategyType } from "../application";

export class UpsertFeeConfigDto {
  @ApiProperty({
    enum: ["FIXED", "PERCENTAGE_MIN", "TIERED"],
    example: "FIXED",
  })
  @IsIn(["FIXED", "PERCENTAGE_MIN", "TIERED"])
  strategyType!: FeeStrategyType;

  @ApiPropertyOptional({ example: "2.50" })
  @IsOptional()
  @IsString()
  fixedFee?: string;

  @ApiPropertyOptional({ example: "1.5" })
  @IsOptional()
  @IsString()
  percentageRate?: string;

  @ApiPropertyOptional({ example: "1.00" })
  @IsOptional()
  @IsString()
  minFee?: string;

  @ApiPropertyOptional({ example: "200.00" })
  @IsOptional()
  @IsString()
  tierThreshold?: string;

  @ApiPropertyOptional({ example: "2.00" })
  @IsOptional()
  @IsString()
  feeUpToThreshold?: string;

  @ApiPropertyOptional({ example: "4.00" })
  @IsOptional()
  @IsString()
  feeAboveThreshold?: string;

  @ApiPropertyOptional({ example: "Updated quarterly service fee tariff" })
  @IsOptional()
  @IsString()
  reason?: string;
}

export class SetPromotionDto {
  @ApiPropertyOptional({
    description: "Existing promotion ID to update or deactivate",
  })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  id?: string;

  @ApiProperty({ example: "11111111-1111-4111-8111-111111111111" })
  @IsString()
  @IsNotEmpty()
  billerId!: string;

  @ApiProperty({ example: "2026-12-01T00:00:00.000Z" })
  @IsDateString()
  startDate!: string;

  @ApiProperty({ example: "2026-12-31T23:59:59.000Z" })
  @IsDateString()
  endDate!: string;

  @ApiPropertyOptional({ example: true, default: true })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @ApiPropertyOptional({ example: "December zero-fee electricity campaign" })
  @IsOptional()
  @IsString()
  reason?: string;
}
