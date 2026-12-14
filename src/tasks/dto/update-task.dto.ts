import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  MaxLength,
  Min,
} from 'class-validator';
import { taskFieldLimits } from '../tasks.constants.js';
import { openApiExampleIds } from '../../openapi/openapi-examples.js';

export class UpdateTaskDto {
  @ApiPropertyOptional({ maxLength: taskFieldLimits.title.maxLength })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @Length(taskFieldLimits.title.minLength, taskFieldLimits.title.maxLength)
  title?: string;

  @ApiPropertyOptional({ maxLength: taskFieldLimits.description.maxLength })
  @IsOptional()
  @IsString()
  @MaxLength(taskFieldLimits.description.maxLength)
  description?: string;

  @ApiPropertyOptional({
    format: 'uuid',
    example: openApiExampleIds.membership,
  })
  @IsOptional()
  @IsUUID()
  assigneeMembershipId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isEvidenceRequired?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isCommentEnabled?: boolean;

  @ApiProperty({ minimum: 1 })
  @IsInt()
  @Min(1)
  expectedVersion!: number;
}
