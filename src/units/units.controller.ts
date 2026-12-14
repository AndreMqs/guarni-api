import { Body, Controller, Get, Patch, UseGuards } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiOkResponse,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import { AccessTokenGuard } from '../auth/guards/access-token.guard.js';
import { CurrentMembership } from '../memberships/decorators/current-membership.decorator.js';
import { Membership } from '../memberships/entities/membership.entity.js';
import { UnitMembershipGuard } from '../memberships/guards/unit-membership.guard.js';
import { UnitContextResponseDto } from './dto/unit-context-response.dto.js';
import { UnitSettingsResponseDto } from './dto/unit-settings-response.dto.js';
import { UpdateUnitSettingsDto } from './dto/update-unit-settings.dto.js';
import { UnitsService } from './units.service.js';
import { openApiExampleIds } from '../openapi/openapi-examples.js';

@ApiTags('units')
@ApiBearerAuth()
@UseGuards(AccessTokenGuard, UnitMembershipGuard)
@Controller('units/:unitId')
export class UnitsController {
  constructor(private readonly unitsService: UnitsService) {}

  @ApiParam({
    name: 'unitId',
    type: String,
    format: 'uuid',
    example: openApiExampleIds.unit,
  })
  @ApiOperation({
    summary: 'Lê o contexto operacional da unidade.',
    description:
      'Qualquer membership ativa. Informa o dia operacional e permissões da pessoa autenticada.',
  })
  @ApiOkResponse({ type: UnitContextResponseDto })
  @Get('context')
  getContext(
    @CurrentMembership() membership: Membership,
  ): Promise<UnitContextResponseDto> {
    return this.unitsService.getContext(membership);
  }

  @ApiParam({
    name: 'unitId',
    type: String,
    format: 'uuid',
    example: openApiExampleIds.unit,
  })
  @ApiOperation({
    summary: 'Lê as configurações da unidade.',
    description:
      'Qualquer membership ativa. Timezone e horário de fechamento usados nas regras operacionais.',
  })
  @ApiOkResponse({ type: UnitSettingsResponseDto })
  @Get('settings')
  getSettings(
    @CurrentMembership() membership: Membership,
  ): Promise<UnitSettingsResponseDto> {
    return this.unitsService.getSettings(membership.unitId);
  }

  @ApiParam({
    name: 'unitId',
    type: String,
    format: 'uuid',
    example: openApiExampleIds.unit,
  })
  @ApiOperation({
    summary: 'Atualiza as configurações operacionais da unidade.',
    description:
      'Somente OWNER ou MANAGER. Exige expectedVersion e não altera dias operacionais já persistidos.',
  })
  @ApiOkResponse({ type: UnitSettingsResponseDto })
  @Patch('settings')
  updateSettings(
    @CurrentMembership() membership: Membership,
    @Body() dto: UpdateUnitSettingsDto,
  ): Promise<UnitSettingsResponseDto> {
    return this.unitsService.updateSettings(membership, dto);
  }
}
