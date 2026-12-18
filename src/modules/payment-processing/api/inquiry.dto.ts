import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { IsObject, IsOptional, IsString, MinLength } from "class-validator";

export class CreateInquiryDto {
  @ApiProperty({ example: "cust-123" })
  @IsString()
  @MinLength(1)
  customerId!: string;

  @ApiProperty({ example: "ELECTROCO" })
  @IsString()
  @MinLength(1)
  billerCode!: string;

  @ApiProperty({ example: "ELECTRICITY" })
  @IsString()
  @MinLength(1)
  serviceCode!: string;

  @ApiProperty({ example: "1234567890" })
  @IsString()
  @MinLength(1)
  billReference!: string;

  @ApiProperty({ example: { meter_number: "1234567890" } })
  @IsObject()
  inputs!: Record<string, string>;

  @ApiPropertyOptional({ example: "150.00" })
  @IsOptional()
  @IsString()
  amount?: string;
}
