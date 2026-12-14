import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import { AccessTokenGuard } from '../auth/guards/access-token.guard.js';
import { CurrentMembership } from '../memberships/decorators/current-membership.decorator.js';
import { Membership } from '../memberships/entities/membership.entity.js';
import { UnitMembershipGuard } from '../memberships/guards/unit-membership.guard.js';
import { CopyTaskDto } from './dto/copy-task.dto.js';
import { CorrectTaskDto } from './dto/correct-task.dto.js';
import { CreateTaskDto } from './dto/create-task.dto.js';
import { ExecuteTaskDto } from './dto/execute-task.dto.js';
import { ListTaskCatalogQueryDto } from './dto/list-task-catalog-query.dto.js';
import { TasksByDateQueryDto } from './dto/tasks-by-date-query.dto.js';
import { TodayTasksQueryDto } from './dto/today-tasks-query.dto.js';
import { UpdateTaskDto } from './dto/update-task.dto.js';
import { TasksService } from './tasks.service.js';
import { TaskResponseDto } from './dto/task-response.dto.js';
import { openApiExampleIds } from '../openapi/openapi-examples.js';

@ApiTags('tasks')
@ApiBearerAuth()
@UseGuards(AccessTokenGuard, UnitMembershipGuard)
@Controller('units/:unitId/tasks')
export class TasksController {
  constructor(private readonly tasksService: TasksService) {}

  @Get()
  @ApiParam({
    name: 'unitId',
    type: String,
    format: 'uuid',
    example: openApiExampleIds.unit,
  })
  @ApiOperation({
    summary: 'Lista o catálogo mensal de tarefas.',
    description:
      'Somente OWNER ou MANAGER. Filtra por mês, período operacional e título.',
  })
  catalog(
    @CurrentMembership() membership: Membership,
    @Query() query: ListTaskCatalogQueryDto,
  ) {
    return this.tasksService.catalog({
      requestingMembership: membership,
      query,
    });
  }

  @Get('by-date')
  @ApiParam({
    name: 'unitId',
    type: String,
    format: 'uuid',
    example: openApiExampleIds.unit,
  })
  @ApiOperation({
    summary: 'Lista as tarefas de uma data operacional.',
    description:
      'Somente OWNER ou MANAGER. Use para gerenciar o planejamento de um dia.',
  })
  byDate(
    @CurrentMembership() membership: Membership,
    @Query() query: TasksByDateQueryDto,
  ) {
    return this.tasksService.byDate({
      requestingMembership: membership,
      query,
    });
  }

  @Get('today')
  @ApiParam({
    name: 'unitId',
    type: String,
    format: 'uuid',
    example: openApiExampleIds.unit,
  })
  @ApiOperation({
    summary: 'Lista as tarefas operacionais do dia atual.',
    description:
      'Ainda não implementada: retornará 501 até o checkpoint de execução e fechamento.',
  })
  today(
    @Param('unitId', new ParseUUIDPipe()) unitId: string,
    @Query() query: TodayTasksQueryDto,
  ) {
    return this.tasksService.today(unitId, query);
  }

  @Get(':taskId')
  @ApiParam({
    name: 'unitId',
    type: String,
    format: 'uuid',
    example: openApiExampleIds.unit,
  })
  @ApiOperation({
    summary: 'Lê uma tarefa, seu estado e permissões.',
    description:
      'Qualquer membership ativa da unidade. A execução detalhada será preenchida quando o fluxo de execução existir.',
  })
  getById(
    @CurrentMembership() membership: Membership,
    @Param('taskId', new ParseUUIDPipe()) taskId: string,
  ) {
    return this.tasksService.getById({
      requestingMembership: membership,
      taskId,
    });
  }

  @Post()
  @ApiParam({
    name: 'unitId',
    type: String,
    format: 'uuid',
    example: openApiExampleIds.unit,
  })
  @ApiOperation({
    summary: 'Cria uma tarefa para o dia operacional atual ou futuro.',
    description:
      'Somente OWNER ou MANAGER para o dia operacional atual ou futuro. O respons\u00e1vel \u00e9 opcional na cria\u00e7\u00e3o.',
  })
  @ApiCreatedResponse({ type: TaskResponseDto })
  create(
    @CurrentMembership() membership: Membership,
    @Body() dto: CreateTaskDto,
  ): Promise<TaskResponseDto> {
    return this.tasksService.create({ requestingMembership: membership, dto });
  }

  @Patch(':taskId')
  @ApiParam({
    name: 'unitId',
    type: String,
    format: 'uuid',
    example: openApiExampleIds.unit,
  })
  @ApiOperation({
    summary: 'Edita o conteúdo e os requisitos de execução da tarefa.',
    description:
      'Somente OWNER ou MANAGER. A tarefa deve estar pendente e expectedVersion evita sobrescrever uma edição concorrente.',
  })
  update(
    @CurrentMembership() membership: Membership,
    @Param('taskId', new ParseUUIDPipe()) taskId: string,
    @Body() dto: UpdateTaskDto,
  ) {
    return this.tasksService.update({
      requestingMembership: membership,
      taskId,
      dto,
    });
  }

  @Post(':taskId/copies')
  @ApiParam({
    name: 'unitId',
    type: String,
    format: 'uuid',
    example: openApiExampleIds.unit,
  })
  @ApiOperation({
    summary: 'Cria uma nova tarefa a partir de uma tarefa existente.',
    description:
      'Somente OWNER ou MANAGER. Campos omitidos preservam o conteúdo da origem; o responsável não é copiado e só é definido quando informado. Não copia execução, evidência ou histórico.',
  })
  copy(
    @CurrentMembership() membership: Membership,
    @Param('taskId', new ParseUUIDPipe()) taskId: string,
    @Body() dto: CopyTaskDto,
  ) {
    return this.tasksService.copy({
      requestingMembership: membership,
      taskId,
      dto,
    });
  }

  @Post(':taskId/execution')
  @ApiParam({
    name: 'unitId',
    type: String,
    format: 'uuid',
    example: openApiExampleIds.unit,
  })
  @ApiOperation({
    summary: 'Registra a execução DONE ou NOT_DONE de uma tarefa.',
    description:
      'Ainda não implementada: retornará 501 até o checkpoint de execução concorrente e fechamento.',
  })
  execute(
    @Param('unitId', new ParseUUIDPipe()) unitId: string,
    @Param('taskId', new ParseUUIDPipe()) taskId: string,
    @Body() dto: ExecuteTaskDto,
  ) {
    return this.tasksService.execute(unitId, taskId, dto);
  }

  @Post(':taskId/corrections')
  @ApiParam({
    name: 'unitId',
    type: String,
    format: 'uuid',
    example: openApiExampleIds.unit,
  })
  @ApiOperation({
    summary: 'Corrige a projeção atual de execução de uma tarefa.',
    description: 'Ainda não implementada: depende de execução e evidências.',
  })
  correct(
    @Param('unitId', new ParseUUIDPipe()) unitId: string,
    @Param('taskId', new ParseUUIDPipe()) taskId: string,
    @Body() dto: CorrectTaskDto,
  ) {
    return this.tasksService.correct(unitId, taskId, dto);
  }

  @Get(':taskId/events')
  @ApiParam({
    name: 'unitId',
    type: String,
    format: 'uuid',
    example: openApiExampleIds.unit,
  })
  @ApiOperation({
    summary: 'Lista a timeline imutável da tarefa.',
    description:
      'Qualquer membership ativa da unidade. Mostra os eventos de criação, edição e cópia já registrados.',
  })
  events(
    @CurrentMembership() membership: Membership,
    @Param('taskId', new ParseUUIDPipe()) taskId: string,
  ) {
    return this.tasksService.events({
      requestingMembership: membership,
      taskId,
    });
  }

  @Get(':taskId/corrections/:correctionId')
  @ApiParam({
    name: 'unitId',
    type: String,
    format: 'uuid',
    example: openApiExampleIds.unit,
  })
  @ApiOperation({
    summary: 'Lê o comprovante de uma correção de execução.',
    description: 'Ainda não implementada: depende do fluxo de correções.',
  })
  correction(
    @Param('unitId', new ParseUUIDPipe()) unitId: string,
    @Param('taskId', new ParseUUIDPipe()) taskId: string,
    @Param('correctionId', new ParseUUIDPipe()) correctionId: string,
  ) {
    return this.tasksService.correction(unitId, taskId, correctionId);
  }
}
