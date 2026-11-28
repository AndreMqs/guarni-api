import {
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AccessTokenGuard } from '../auth/guards/access-token.guard.js';
import { UnitMembershipGuard } from '../memberships/guards/unit-membership.guard.js';
import { EvidenceService } from './evidence.service.js';

@ApiTags('evidence')
@ApiBearerAuth()
@UseGuards(AccessTokenGuard, UnitMembershipGuard)
@Controller('units/:unitId')
export class EvidenceController {
  constructor(private readonly evidenceService: EvidenceService) {}

  // LEARNING CHECKPOINT: este endpoint ainda não recebe @UploadedFile/FileInterceptor.
  // Ele existe como marcador do contrato e retorna 501 até a aula de multipart/storage.
  @Post('tasks/:taskId/evidence-uploads')
  @ApiOperation({
    summary: 'Inicia o upload de evidência de uma tarefa.',
    description:
      'Ainda não implementada: retornará 501 até o checkpoint de multipart, processamento de imagem e storage privado.',
  })
  upload(
    @Param('unitId', new ParseUUIDPipe()) unitId: string,
    @Param('taskId', new ParseUUIDPipe()) taskId: string,
  ) {
    return this.evidenceService.upload(unitId, taskId);
  }

  @Get('evidence/:evidenceId')
  @ApiOperation({
    summary: 'Lê os metadados de uma evidência.',
    description:
      'Ainda não implementada: retornará 501 até o domínio de evidências existir.',
  })
  getMetadata(
    @Param('unitId', new ParseUUIDPipe()) unitId: string,
    @Param('evidenceId', new ParseUUIDPipe()) evidenceId: string,
  ) {
    return this.evidenceService.getMetadata(unitId, evidenceId);
  }

  @Get('evidence/:evidenceId/content-url')
  @ApiOperation({
    summary: 'Gera uma URL temporária para ler uma evidência.',
    description:
      'Ainda não implementada: retornará 501 até storage privado e URLs assinadas serem entregues.',
  })
  getContentUrl(
    @Param('unitId', new ParseUUIDPipe()) unitId: string,
    @Param('evidenceId', new ParseUUIDPipe()) evidenceId: string,
  ) {
    return this.evidenceService.getContentUrl(unitId, evidenceId);
  }
}
