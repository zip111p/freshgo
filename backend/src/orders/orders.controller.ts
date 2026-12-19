import { Body, Controller, Get, Headers, HttpCode, Param, ParseIntPipe, Patch, Post, UnauthorizedException } from '@nestjs/common';
import { OrdersService, Actor, Role } from './orders.service';
import { PlaceOrderDto, UpdateStatusDto } from './dto';
import { OrderStatus } from './order-status';

/**
 * PoC authentication stub: the actor comes from the headers x-user-id and x-role.
 * It is NOT secure and is replaced by session authentication + RBAC guards in sprint 1 (requirement NFR-04, ADR-03, backlog item B-03).
 */
function actorFrom(id?: string, role?: string): Actor {
  const n = Number(id);
  if (!Number.isInteger(n) || n < 1 || !['customer', 'merchant', 'admin'].includes(role ?? '')) {
    throw new UnauthorizedException('Missing or invalid x-user-id / x-role');
  }
  return { id: n, role: role as Role };
}

@Controller('orders')
export class OrdersController {
  constructor(private readonly orders: OrdersService) {}

  @Post() @HttpCode(201)
  place(@Headers('x-user-id') uid: string, @Headers('x-role') role: string, @Body() dto: PlaceOrderDto) {
    return this.orders.placeOrder(actorFrom(uid, role), dto);
  }

  @Get(':id')
  get(@Headers('x-user-id') uid: string, @Headers('x-role') role: string, @Param('id', ParseIntPipe) id: number) {
    return this.orders.getOrder(actorFrom(uid, role), id);
  }

  @Patch(':id/status')
  status(@Headers('x-user-id') uid: string, @Headers('x-role') role: string,
         @Param('id', ParseIntPipe) id: number, @Body() dto: UpdateStatusDto) {
    return this.orders.updateStatus(actorFrom(uid, role), id, dto.status as OrderStatus);
  }
}
