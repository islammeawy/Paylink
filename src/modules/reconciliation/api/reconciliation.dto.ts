import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { IsArray, IsNotEmpty, IsOptional, IsString, ValidateNested } from "class-validator";
import { Type } from "class-transformer";

export class SettlementRecordDto {
  @ApiProperty({ example: "ELEC-7788" })
  @IsString()
  @IsNotEmpty()
  billerReference!: string;

  @ApiPropertyOptional({ example: "EXT-7788" })
  @IsOptional()
  @IsString()
  externalPaymentId?: string;

  @ApiProperty({ example: "352.50" })
  @IsString()
  @IsNotEmpty()
  amount!: string;

  @ApiProperty({ example: "CONFIRMED" })
  @IsString()
  @IsNotEmpty()
  billerStatus!: string;
}

export class ImportSettlementDto {
  @ApiProperty({ example: "ELECTROCO" })
  @IsString()
  @IsNotEmpty()
  billerCode!: string;

  @ApiProperty({ example: "2026-12-12" })
  @IsString()
  @IsNotEmpty()
  settlementDate!: string;

  @ApiProperty({ example: "electroco-2026-12-12.csv" })
  @IsString()
  @IsNotEmpty()
  fileName!: string;

  @ApiPropertyOptional({ example: "biller_reference,amount,biller_status" })
  @IsOptional()
  @IsString()
  fileContent?: string;

  @ApiPropertyOptional({ type: [SettlementRecordDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => SettlementRecordDto)
  records?: SettlementRecordDto[];
}
