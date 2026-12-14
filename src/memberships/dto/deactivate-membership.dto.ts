import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { openApiExampleIds } from '../../openapi/openapi-examples.js';
import { IsInt, IsOptional, IsUUID, Min } from 'class-validator';

export class DeactivateMembershipDto {
  @ApiPropertyOptional({
    format: 'uuid',
    example: openApiExampleIds.membership,
  })
  @IsOptional()
  @IsUUID()
  replacementMembershipId?: string;

  @ApiProperty({ minimum: 1 })
  @IsInt()
  @Min(1)
  expectedVersion!: number;
}
