import { ApiProperty } from '@nestjs/swagger';
import { taskAssignmentTypes, taskStatuses } from '../tasks.constants.js';

export class TaskResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  title!: string;

  @ApiProperty({ nullable: true })
  description!: string | null;

  @ApiProperty({ format: 'date' })
  executionDate!: string;

  @ApiProperty({ enum: Object.values(taskAssignmentTypes) })
  assignmentType!: (typeof taskAssignmentTypes)[keyof typeof taskAssignmentTypes];

  @ApiProperty({ format: 'uuid', nullable: true })
  assigneeMembershipId!: string | null;

  @ApiProperty({ example: '18:30:00' })
  dueTime!: string;

  @ApiProperty({ format: 'date-time' })
  dueAt!: string;

  @ApiProperty()
  isEvidenceRequired!: boolean;

  @ApiProperty()
  isCommentEnabled!: boolean;

  @ApiProperty({ enum: Object.values(taskStatuses) })
  status!: (typeof taskStatuses)[keyof typeof taskStatuses];

  @ApiProperty({ format: 'uuid' })
  createdByMembershipId!: string;

  @ApiProperty({ format: 'uuid', nullable: true })
  sourceTaskId!: string | null;

  @ApiProperty({ minimum: 1 })
  version!: number;
}
