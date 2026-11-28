import { ApiProperty } from '@nestjs/swagger';

export class UnitSettingsResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty({ example: 'America/Sao_Paulo' })
  timezone!: string;

  @ApiProperty({ example: '03:00:00' })
  closingTime!: string;

  @ApiProperty({ minimum: 1 })
  version!: number;
}
