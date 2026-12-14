import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsDateString,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
  MaxLength,
} from 'class-validator';
import { taskFieldLimits } from '../tasks.constants.js';
import { openApiExampleIds } from '../../openapi/openapi-examples.js';

const datePattern = /^\d{4}-\d{2}-\d{2}$/;

export class CopyTaskDto {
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

  @ApiPropertyOptional({ example: '2026-09-19' })
  @IsOptional()
  @IsDateString({ strict: true })
  @Matches(datePattern)
  executionDate?: string;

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
}
