import { ArrayMinSize, IsArray, IsInt, IsString, Min, ValidateNested, MinLength, IsIn } from 'class-validator';
import { Type } from 'class-transformer';

export class OrderItemDto {
  @IsInt() @Min(1) productId!: number;
  @IsInt() @Min(1) quantity!: number;
}

export class PlaceOrderDto {
  @IsInt() @Min(1) merchantId!: number;
  @IsString() @MinLength(5) address!: string;
  @IsArray() @ArrayMinSize(1) @ValidateNested({ each: true }) @Type(() => OrderItemDto)
  items!: OrderItemDto[];
}

export class UpdateStatusDto {
  @IsIn(['ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELLED', 'REJECTED'])
  status!: string;
}
