import {
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AccessTokenGuard } from '../auth/guards/access-token.guard.js';
import { UnitMembershipGuard } from '../memberships/guards/unit-membership.guard.js';
import { ListAuditEventsQueryDto } from './dto/list-audit-events-query.dto.js';
import { ListMediaQueryDto } from './dto/list-media-query.dto.js';
import { AuditService } from './audit.service.js';

@ApiTags('audit')
@ApiBearerAuth()
@UseGuards(AccessTokenGuard, UnitMembershipGuard)
@Controller('units/:unitId')
export class AuditController {
  constructor(private readonly auditService: AuditService) {}

  @Get('audit/events')
  @ApiOperation({
    summary: 'Lista eventos da auditoria global da unidade.',
    description:
      'Contrato reservado para OWNER. Ainda não implementada e retorna 501.',
  })
  listEvents(
    @Param('unitId', new ParseUUIDPipe()) unitId: string,
    @Query() query: ListAuditEventsQueryDto,
  ) {
    return this.auditService.listEvents(unitId, query);
  }

  @Get('audit/events/:eventId')
  @ApiOperation({
    summary: 'Lê o detalhe de um evento da auditoria.',
    description:
      'Contrato reservado para OWNER. Ainda não implementada e retorna 501.',
  })
  getEvent(
    @Param('unitId', new ParseUUIDPipe()) unitId: string,
    @Param('eventId', new ParseUUIDPipe()) eventId: string,
  ) {
    return this.auditService.getEvent(unitId, eventId);
  }

  @Get('media')
  @ApiOperation({
    summary: 'Lista mídias disponíveis para auditoria.',
    description:
      'Contrato reservado para OWNER. Ainda não implementada e retorna 501.',
  })
  listMedia(
    @Param('unitId', new ParseUUIDPipe()) unitId: string,
    @Query() query: ListMediaQueryDto,
  ) {
    return this.auditService.listMedia(unitId, query);
  }
}
