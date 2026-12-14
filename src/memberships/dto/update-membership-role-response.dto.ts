import { ApiProperty } from '@nestjs/swagger';
import { openApiExampleIds } from '../../openapi/openapi-examples.js';
import {
  membershipRoles,
  type MembershipRole,
} from '../memberships.constants.js';

export class UpdateMembershipRoleResponseDto {
  @ApiProperty({ format: 'uuid', example: openApiExampleIds.membership })
  id!: string;

  @ApiProperty({ enum: Object.values(membershipRoles) })
  role!: MembershipRole;

  @ApiProperty({ minimum: 1 })
  version!: number;
}
