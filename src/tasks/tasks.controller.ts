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
import { ApiBearerAuth, ApiCreatedResponse, ApiTags } from '@nestjs/swagger';
import { AccessTokenGuard } from '../auth/guards/access-token.guard.js';
import { CurrentMembership } from '../memberships/decorators/current-membership.decorator.js';
import { Membership } from '../memberships/entities/membership.entity.js';
import { UnitMembershipGuard } from '../memberships/guards/unit-membership.guard.js';
import { CopyTaskDto } from './dto/copy-task.dto.js';
import { CorrectTaskDto } from './dto/correct-task.dto.js';
import { CreateTaskDto } from './dto/create-task.dto.js';
import { ExecuteTaskDto } from './dto/execute-task.dto.js';
import { ListTaskCatalogQueryDto } from './dto/list-task-catalog-query.dto.js';
import { TakeoverTaskDto } from './dto/takeover-task.dto.js';
import { TasksByDateQueryDto } from './dto/tasks-by-date-query.dto.js';
import { TodayTasksQueryDto } from './dto/today-tasks-query.dto.js';
import { UpdateTaskDto } from './dto/update-task.dto.js';
import { TasksService } from './tasks.service.js';
import { TaskResponseDto } from './dto/task-response.dto.js';

@ApiTags('tasks')
@ApiBearerAuth()
@UseGuards(AccessTokenGuard, UnitMembershipGuard)
@Controller('units/:unitId/tasks')
export class TasksController {
  constructor(private readonly tasksService: TasksService) {}

  @Get()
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
  today(
    @Param('unitId', new ParseUUIDPipe()) unitId: string,
    @Query() query: TodayTasksQueryDto,
  ) {
    return this.tasksService.today(unitId, query);
  }

  @Get(':taskId')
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
  @ApiCreatedResponse({ type: TaskResponseDto })
  create(
    @CurrentMembership() membership: Membership,
    @Body() dto: CreateTaskDto,
  ): Promise<TaskResponseDto> {
    return this.tasksService.create({ requestingMembership: membership, dto });
  }

  @Patch(':taskId')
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

  @Post(':taskId/takeover')
  takeover(
    @Param('unitId', new ParseUUIDPipe()) unitId: string,
    @Param('taskId', new ParseUUIDPipe()) taskId: string,
    @Body() dto: TakeoverTaskDto,
  ) {
    return this.tasksService.takeover(unitId, taskId, dto);
  }

  @Post(':taskId/execution')
  execute(
    @Param('unitId', new ParseUUIDPipe()) unitId: string,
    @Param('taskId', new ParseUUIDPipe()) taskId: string,
    @Body() dto: ExecuteTaskDto,
  ) {
    return this.tasksService.execute(unitId, taskId, dto);
  }

  @Post(':taskId/corrections')
  correct(
    @Param('unitId', new ParseUUIDPipe()) unitId: string,
    @Param('taskId', new ParseUUIDPipe()) taskId: string,
    @Body() dto: CorrectTaskDto,
  ) {
    return this.tasksService.correct(unitId, taskId, dto);
  }

  @Get(':taskId/events')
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
  correction(
    @Param('unitId', new ParseUUIDPipe()) unitId: string,
    @Param('taskId', new ParseUUIDPipe()) taskId: string,
    @Param('correctionId', new ParseUUIDPipe()) correctionId: string,
  ) {
    return this.tasksService.correction(unitId, taskId, correctionId);
  }
}
