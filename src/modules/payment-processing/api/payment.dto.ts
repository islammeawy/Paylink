import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { IsObject, IsOptional, IsString, IsNotEmpty } from "class-validator";

export class PayBillDto {
  @ApiProperty({ example: "customer-1" })
  @IsString()
  @IsNotEmpty()
  customerId!: string;

  @ApiProperty({ example: "wallet-1" })
  @IsString()
  @IsNotEmpty()
  walletId!: string;

  @ApiProperty({ example: "inquiry-1" })
  @IsString()
  @IsNotEmpty()
  inquiryId!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  agentId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  agentWalletId?: string;

  @ApiProperty({ example: "1234567890" })
  @IsString()
  @IsNotEmpty()
  billReference!: string;

  @ApiProperty({ example: { meter_number: "1234567890" } })
  @IsObject()
  inputs!: Record<string, string>;
}
