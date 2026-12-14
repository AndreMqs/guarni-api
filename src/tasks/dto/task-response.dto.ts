import { ApiProperty } from '@nestjs/swagger';
import { openApiExampleIds } from '../../openapi/openapi-examples.js';
import { taskStatuses } from '../tasks.constants.js';

export class TaskResponseDto {
  @ApiProperty({ format: 'uuid', example: openApiExampleIds.task })
  id!: string;

  @ApiProperty()
  title!: string;

  @ApiProperty({ nullable: true })
  description!: string | null;

  @ApiProperty({ format: 'date' })
  executionDate!: string;

  @ApiProperty({
    format: 'uuid',
    example: openApiExampleIds.membership,
    nullable: true,
  })
  assigneeMembershipId!: string | null;

  @ApiProperty()
  isEvidenceRequired!: boolean;

  @ApiProperty()
  isCommentEnabled!: boolean;

  @ApiProperty({ enum: Object.values(taskStatuses) })
  status!: (typeof taskStatuses)[keyof typeof taskStatuses];

  @ApiProperty({ format: 'uuid', example: openApiExampleIds.membership })
  createdByMembershipId!: string;

  @ApiProperty({ minimum: 1 })
  version!: number;
}
