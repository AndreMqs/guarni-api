import { ApiProperty } from '@nestjs/swagger';
import { taskStatuses } from '../tasks.constants.js';

export class TaskResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  title!: string;

  @ApiProperty({ nullable: true })
  description!: string | null;

  @ApiProperty({ format: 'date' })
  executionDate!: string;

  @ApiProperty({ format: 'uuid' })
  assigneeMembershipId!: string;

  @ApiProperty()
  isEvidenceRequired!: boolean;

  @ApiProperty()
  isCommentEnabled!: boolean;

  @ApiProperty({ enum: Object.values(taskStatuses) })
  status!: (typeof taskStatuses)[keyof typeof taskStatuses];

  @ApiProperty({ format: 'uuid' })
  createdByMembershipId!: string;

  @ApiProperty({ minimum: 1 })
  version!: number;
}
