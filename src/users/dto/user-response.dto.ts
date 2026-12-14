import { ApiProperty } from '@nestjs/swagger';
import { openApiExampleIds } from '../../openapi/openapi-examples.js';

export class UserResponseDto {
  @ApiProperty({ format: 'uuid', example: openApiExampleIds.user })
  id!: string;

  @ApiProperty({ example: 'André Câmara' })
  name!: string;

  @ApiProperty({ example: 'andre.camara' })
  username!: string;

  @ApiProperty()
  createdAt!: Date;

  @ApiProperty()
  updatedAt!: Date;
}
