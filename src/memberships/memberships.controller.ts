import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import { AccessTokenGuard } from '../auth/guards/access-token.guard.js';
import { CreateUnitUserDto } from './dto/create-unit-user.dto.js';
import { DeactivateMembershipDto } from './dto/deactivate-membership.dto.js';
import { ListMembershipsQueryDto } from './dto/list-memberships-query.dto.js';
import { ReactivateMembershipDto } from './dto/reactivate-membership.dto.js';
import { ResetMembershipPasswordDto } from './dto/reset-membership-password.dto.js';
import { UpdateMembershipRoleDto } from './dto/update-membership-role.dto.js';
import { UnitMembershipGuard } from './guards/unit-membership.guard.js';
import { MembershipsService } from './memberships.service.js';
import { CurrentMembership } from './decorators/current-membership.decorator.js';
import { Membership } from './entities/membership.entity.js';
import { UpdateMembershipRoleResponseDto } from './dto/update-membership-role-response.dto.js';
import {
  MembershipResponseDto,
  MembershipListResponseDto,
} from './dto/membership-response.dto.js';
import { openApiExampleIds } from '../openapi/openapi-examples.js';

@ApiTags('memberships')
@ApiBearerAuth()
@UseGuards(AccessTokenGuard, UnitMembershipGuard)
@Controller('units/:unitId')
export class MembershipsController {
  constructor(private readonly membershipsService: MembershipsService) {}

  @Get('memberships')
  @ApiParam({
    name: 'unitId',
    type: String,
    format: 'uuid',
    example: openApiExampleIds.unit,
  })
  @ApiOperation({
    summary: 'Lista os vínculos de equipe da unidade.',
    description:
      'OWNER e MANAGER ativos podem filtrar por papel, atividade e busca por nome ou username.',
  })
  @ApiOkResponse({ type: MembershipListResponseDto })
  list(
    @CurrentMembership() requestingMembership: Membership,
    @Query() query: ListMembershipsQueryDto,
  ): Promise<MembershipListResponseDto> {
    return this.membershipsService.list(requestingMembership, query);
  }

  @Get('memberships/:membershipId')
  @ApiParam({
    name: 'unitId',
    type: String,
    format: 'uuid',
    example: openApiExampleIds.unit,
  })
  @ApiOperation({
    summary: 'Lê um vínculo específico da equipe.',
    description: 'OWNER acessa todos; MANAGER acessa somente EMPLOYEE.',
  })
  @ApiOkResponse({ type: MembershipResponseDto })
  getById(
    @CurrentMembership() requestingMembership: Membership,
    @Param('membershipId', new ParseUUIDPipe()) membershipId: string,
  ): Promise<MembershipResponseDto> {
    return this.membershipsService.getById(requestingMembership, membershipId);
  }

  @Post('users')
  @ApiOperation({
    summary: 'Cria uma conta e seu vínculo na unidade.',
    description:
      'Ainda não implementada: retornará 501 até o checkpoint de gestão transacional da equipe.',
  })
  createUser(
    @Param('unitId', new ParseUUIDPipe()) unitId: string,
    @Body() dto: CreateUnitUserDto,
  ) {
    return this.membershipsService.createUser(unitId, dto);
  }

  @Patch('memberships/:membershipId')
  @ApiParam({
    name: 'unitId',
    type: String,
    format: 'uuid',
    example: openApiExampleIds.unit,
  })
  @ApiOperation({
    summary: 'Altera o papel de um vínculo da equipe.',
    description:
      'OWNER administra todos os papéis; MANAGER só pode manter EMPLOYEE como EMPLOYEE. Exige expectedVersion.',
  })
  @ApiOkResponse({ type: UpdateMembershipRoleResponseDto })
  updateRole(
    @Param('membershipId', new ParseUUIDPipe()) membershipToUpdateId: string,
    @CurrentMembership() requestingMembership: Membership,
    @Body() roleUpdateData: UpdateMembershipRoleDto,
  ): Promise<UpdateMembershipRoleResponseDto> {
    return this.membershipsService.updateRole({
      requestingMembership,
      unitId: requestingMembership.unitId,
      membershipToUpdateId,
      roleUpdateData,
    });
  }

  @Get('memberships/:membershipId/reassignment-summary')
  @ApiOperation({
    summary: 'Mostra o impacto de desativar uma pessoa.',
    description:
      'Ainda não implementada: depende da reatribuição de tarefas pendentes.',
  })
  getReassignmentSummary(
    @Param('unitId', new ParseUUIDPipe()) unitId: string,
    @Param('membershipId', new ParseUUIDPipe()) membershipId: string,
  ) {
    return this.membershipsService.getReassignmentSummary(unitId, membershipId);
  }

  @Post('memberships/:membershipId/deactivate')
  @ApiOperation({
    summary: 'Desativa um vínculo da unidade.',
    description:
      'Ainda não implementada: depende da reatribuição atômica de tarefas pessoais pendentes.',
  })
  deactivate(
    @Param('unitId', new ParseUUIDPipe()) unitId: string,
    @Param('membershipId', new ParseUUIDPipe()) membershipId: string,
    @Body() dto: DeactivateMembershipDto,
  ) {
    return this.membershipsService.deactivate(unitId, membershipId, dto);
  }

  @Post('memberships/:membershipId/reactivate')
  @ApiOperation({
    summary: 'Reativa um vínculo da unidade.',
    description:
      'Ainda não implementada: retornará 501 até o checkpoint de gestão de equipe.',
  })
  reactivate(
    @Param('unitId', new ParseUUIDPipe()) unitId: string,
    @Param('membershipId', new ParseUUIDPipe()) membershipId: string,
    @Body() dto: ReactivateMembershipDto,
  ) {
    return this.membershipsService.reactivate(unitId, membershipId, dto);
  }

  @Put('memberships/:membershipId/password')
  @ApiOperation({
    summary: 'Redefine a senha de uma pessoa da equipe.',
    description:
      'Ainda não implementada: retornará 501 até o checkpoint de gestão de equipe.',
  })
  @HttpCode(HttpStatus.NO_CONTENT)
  async resetPassword(
    @Param('unitId', new ParseUUIDPipe()) unitId: string,
    @Param('membershipId', new ParseUUIDPipe()) membershipId: string,
    @Body() dto: ResetMembershipPasswordDto,
  ): Promise<void> {
    await this.membershipsService.resetPassword(unitId, membershipId, dto);
  }
}
