import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { Type } from "class-transformer";
import {
  IsArray,
  IsBoolean,
  IsIn,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  ValidateNested,
} from "class-validator";
import type { BillerCategory } from "../application";

export class InputFieldSchemaItemDto {
  @ApiProperty({ example: "meter_number" })
  @IsString()
  @IsNotEmpty()
  field!: string;

  @ApiProperty({ example: "regex" })
  @IsString()
  @IsNotEmpty()
  type!: string;

  @ApiPropertyOptional({ example: "^[0-9]{10}$" })
  @IsOptional()
  @IsString()
  pattern?: string;

  @ApiProperty({ example: true })
  @IsBoolean()
  required!: boolean;

  @ApiPropertyOptional({ example: "Meter Number" })
  @IsOptional()
  @IsString()
  label?: string;
}

export class CreateBillerDto {
  @ApiProperty({ example: "ELECTROCO" })
  @IsString()
  @IsNotEmpty()
  code!: string;

  @ApiProperty({ example: "ElectroCo" })
  @IsString()
  @IsNotEmpty()
  name!: string;

  @ApiProperty({ example: "REST_JSON" })
  @IsString()
  @IsNotEmpty()
  protocol!: string;

  @ApiPropertyOptional({ example: true, default: true })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class UpdateBillerDto {
  @ApiPropertyOptional({ example: "ElectroCo Egypt" })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  name?: string;

  @ApiPropertyOptional({ example: "REST_JSON" })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  protocol?: string;
}

export class ToggleBillerStatusDto {
  @ApiProperty({ example: false })
  @IsBoolean()
  isActive!: boolean;

  @ApiPropertyOptional({ example: "Scheduled upstream maintenance" })
  @IsOptional()
  @IsString()
  reason?: string;
}

export class CreateBillerServiceDto {
  @ApiProperty({ example: "ELECTRICITY" })
  @IsString()
  @IsNotEmpty()
  serviceCode!: string;

  @ApiProperty({ example: "Electricity Bill Payment" })
  @IsString()
  @IsNotEmpty()
  name!: string;

  @ApiProperty({
    enum: ["ELECTRICITY", "WATER", "MOBILE_TOPUP", "INTERNET"],
    example: "ELECTRICITY",
  })
  @IsIn(["ELECTRICITY", "WATER", "MOBILE_TOPUP", "INTERNET"])
  category!: BillerCategory;

  @ApiProperty({ example: "5.00" })
  @IsString()
  @IsNotEmpty()
  minAmount!: string;

  @ApiProperty({ example: "10000.00" })
  @IsString()
  @IsNotEmpty()
  maxAmount!: string;

  @ApiProperty({ type: [InputFieldSchemaItemDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => InputFieldSchemaItemDto)
  inputFields!: InputFieldSchemaItemDto[];

  @ApiPropertyOptional({ example: true, default: true })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class UpdateBillerServiceDto {
  @ApiPropertyOptional({ example: "Electricity Bill Payment v2" })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  name?: string;

  @ApiPropertyOptional({
    enum: ["ELECTRICITY", "WATER", "MOBILE_TOPUP", "INTERNET"],
  })
  @IsOptional()
  @IsIn(["ELECTRICITY", "WATER", "MOBILE_TOPUP", "INTERNET"])
  category?: BillerCategory;

  @ApiPropertyOptional({ example: "10.00" })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  minAmount?: string;

  @ApiPropertyOptional({ example: "5000.00" })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  maxAmount?: string;

  @ApiPropertyOptional({ type: [InputFieldSchemaItemDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => InputFieldSchemaItemDto)
  inputFields?: InputFieldSchemaItemDto[];

  @ApiPropertyOptional({ example: true })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class ValidatePaymentInputBodyDto {
  @ApiProperty({ example: { meter_number: "1234567890" } })
  @IsObject()
  inputs!: Record<string, string>;

  @ApiPropertyOptional({ example: "350.00" })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  amount?: string;
}
