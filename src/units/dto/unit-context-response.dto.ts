import { ApiProperty } from '@nestjs/swagger';
import {
  membershipRoles,
  type MembershipRole,
} from '../../memberships/memberships.constants.js';

class UnitContextUnitDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty({ example: 'America/Sao_Paulo' })
  timezone!: string;

  @ApiProperty({ example: '03:00:00' })
  closingTime!: string;
}

class UnitContextMembershipDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ enum: Object.values(membershipRoles) })
  role!: MembershipRole;
}

class UnitContextPermissionsDto {
  @ApiProperty()
  canManageTasks!: boolean;

  @ApiProperty()
  canManageUsers!: boolean;

  @ApiProperty()
  canManageOwnersAndManagers!: boolean;

  @ApiProperty()
  canManageSettings!: boolean;

  @ApiProperty()
  canViewAudit!: boolean;

  @ApiProperty()
  canCorrectAnyExecution!: boolean;
}

class UnitContextOperationalDayDto {
  @ApiProperty({ example: '2026-09-19' })
  date!: string;

  @ApiProperty({ format: 'date-time' })
  opensAt!: string;

  @ApiProperty({ format: 'date-time' })
  closesAt!: string;

  @ApiProperty()
  isClosed!: boolean;
}

export class UnitContextResponseDto {
  @ApiProperty({ type: UnitContextUnitDto })
  unit!: UnitContextUnitDto;

  @ApiProperty({ type: UnitContextMembershipDto })
  membership!: UnitContextMembershipDto;

  @ApiProperty({ type: UnitContextPermissionsDto })
  permissions!: UnitContextPermissionsDto;

  @ApiProperty({ type: UnitContextOperationalDayDto })
  operationalDay!: UnitContextOperationalDayDto;

  @ApiProperty({ format: 'date-time' })
  serverTime!: string;
}
