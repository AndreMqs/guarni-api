import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  NotImplementedException,
} from '@nestjs/common';
import { DateTime } from 'luxon';
import { DataSource, type EntityManager } from 'typeorm';
import {
  businessEventActorTypes,
  businessEventCategories,
  businessEventSubjectTypes,
  businessEventTypes,
} from '../business-events/business-events.constants.js';
import { BusinessEvent } from '../business-events/entities/business-event.entity.js';
import { ClockService } from '../clock/clock.service.js';
import { Membership } from '../memberships/entities/membership.entity.js';
import { membershipRoles } from '../memberships/memberships.constants.js';
import { OperationalDaysService } from '../operational-days/operational-days.service.js';
import { Unit } from '../units/entities/unit.entity.js';
import type { CopyTaskDto } from './dto/copy-task.dto.js';
import type { CorrectTaskDto } from './dto/correct-task.dto.js';
import type { CreateTaskDto } from './dto/create-task.dto.js';
import type { ExecuteTaskDto } from './dto/execute-task.dto.js';
import type { ListTaskCatalogQueryDto } from './dto/list-task-catalog-query.dto.js';
import type { TakeoverTaskDto } from './dto/takeover-task.dto.js';
import type { TaskResponseDto } from './dto/task-response.dto.js';
import type { TasksByDateQueryDto } from './dto/tasks-by-date-query.dto.js';
import type { TodayTasksQueryDto } from './dto/today-tasks-query.dto.js';
import type { UpdateTaskDto } from './dto/update-task.dto.js';
import { Task } from './entities/task.entity.js';
import {
  taskAssignmentTypes,
  taskErrorMessages,
  taskStatuses,
} from './tasks.constants.js';

type CreateTaskParams = {
  requestingMembership: Membership;
  dto: CreateTaskDto;
};

type CreateTaskRecordParams = {
  transactionManager: EntityManager;
  requestingMembership: Membership;
  unit: Unit;
  dto: CreateTaskDto;
  dueTime: string;
  dueAt: Date;
  assigneeMembershipId: string | null;
};

type TaskEventSnapshot = {
  title: string;
  description: string | null;
  executionDate: string;
  assignmentType: Task['assignmentType'];
  assigneeMembershipId: string | null;
  dueTime: string;
  dueAt: string;
  isEvidenceRequired: boolean;
  isCommentEnabled: boolean;
  status: Task['status'];
  version: number;
};

@Injectable()
export class TasksService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly clockService: ClockService,
    private readonly operationalDaysService: OperationalDaysService,
  ) {}

  catalog(_unitId: string, _query: ListTaskCatalogQueryDto): never {
    return this.pending('catálogo');
  }

  byDate(_unitId: string, _query: TasksByDateQueryDto): never {
    return this.pending('tarefas por data');
  }

  today(_unitId: string, _query: TodayTasksQueryDto): never {
    return this.pending('Hoje');
  }

  getById(_unitId: string, _taskId: string): never {
    return this.pending('detalhe');
  }

  async create(params: CreateTaskParams): Promise<TaskResponseDto> {
    const { requestingMembership, dto } = params;
    this.ensureCanManageTasks(requestingMembership);
    const now = this.clockService.now();

    return this.dataSource.transaction(async (transactionManager) => {
      const currentMembership = await this.getCurrentTaskManager({
        transactionManager,
        membership: requestingMembership,
      });
      const unit = await transactionManager.findOneBy(Unit, {
        id: currentMembership.unitId,
      });
      if (!unit) {
        throw new NotFoundException('Unidade não encontrada.');
      }

      this.ensureExecutionDateIsOpen({
        unit,
        executionDate: dto.executionDate,
        now,
      });
      const dueTime = dto.dueTime ?? unit.closingTime;
      const assigneeMembershipId = await this.getAssigneeMembershipId({
        transactionManager,
        unitId: unit.id,
        dto,
      });
      const task = await this.createTaskRecord({
        transactionManager,
        requestingMembership: currentMembership,
        unit,
        dto,
        dueTime,
        dueAt: this.calculateDueAt({
          executionDate: dto.executionDate,
          dueTime,
          closingTime: unit.closingTime,
          timezone: unit.timezone,
        }),
        assigneeMembershipId,
      });
      await this.recordTaskCreatedEvent({
        transactionManager,
        requestingMembership: currentMembership,
        task,
      });

      return this.mapTask(task);
    });
  }

  update(_unitId: string, _taskId: string, _dto: UpdateTaskDto): never {
    return this.pending('edição');
  }

  copy(_unitId: string, _taskId: string, _dto: CopyTaskDto): never {
    return this.pending('cópia');
  }

  takeover(_unitId: string, _taskId: string, _dto: TakeoverTaskDto): never {
    return this.pending('takeover');
  }

  execute(_unitId: string, _taskId: string, _dto: ExecuteTaskDto): never {
    return this.pending('execução');
  }

  correct(_unitId: string, _taskId: string, _dto: CorrectTaskDto): never {
    return this.pending('correção');
  }

  events(_unitId: string, _taskId: string): never {
    return this.pending('timeline');
  }

  correction(_unitId: string, _taskId: string, _correctionId: string): never {
    return this.pending('comprovante');
  }

  private ensureCanManageTasks(membership: Membership): void {
    if (
      membership.role !== membershipRoles.owner &&
      membership.role !== membershipRoles.manager
    ) {
      throw new ForbiddenException(taskErrorMessages.accessDenied);
    }
  }

  private async getCurrentTaskManager(params: {
    transactionManager: EntityManager;
    membership: Membership;
  }): Promise<Membership> {
    const { transactionManager, membership } = params;
    const currentMembership = await transactionManager.findOne(Membership, {
      where: { id: membership.id, unitId: membership.unitId, isActive: true },
      relations: { user: true },
    });

    if (!currentMembership) {
      throw new ForbiddenException(taskErrorMessages.accessDenied);
    }
    this.ensureCanManageTasks(currentMembership);
    return currentMembership;
  }

  private ensureExecutionDateIsOpen(params: {
    unit: Unit;
    executionDate: string;
    now: Date;
  }): void {
    const { unit, executionDate, now } = params;
    const currentDay = this.operationalDaysService.getCurrentDay(
      { timezone: unit.timezone, closingTime: unit.closingTime },
      now,
    );
    if (executionDate < currentDay.date) {
      throw new ConflictException(taskErrorMessages.operationalDayClosed);
    }
  }

  private async getAssigneeMembershipId(params: {
    transactionManager: EntityManager;
    unitId: string;
    dto: CreateTaskDto;
  }): Promise<string | null> {
    const { transactionManager, unitId, dto } = params;
    if (dto.assignmentType === taskAssignmentTypes.general) {
      if (dto.assigneeMembershipId !== undefined) {
        throw new BadRequestException(taskErrorMessages.invalidAssignment);
      }
      return null;
    }
    if (!dto.assigneeMembershipId) {
      throw new BadRequestException(taskErrorMessages.invalidAssignment);
    }

    const assignee = await transactionManager.findOneBy(Membership, {
      id: dto.assigneeMembershipId,
      unitId,
      isActive: true,
    });
    if (!assignee) {
      throw new NotFoundException(taskErrorMessages.assigneeNotFound);
    }
    return assignee.id;
  }

  private calculateDueAt(params: {
    executionDate: string;
    dueTime: string;
    closingTime: string;
    timezone: string;
  }): Date {
    const { executionDate, dueTime, closingTime, timezone } = params;
    const [dueHour, dueMinute] = dueTime.split(':').map(Number);
    const [closingHour, closingMinute] = closingTime.split(':').map(Number);
    const dueAt = DateTime.fromISO(executionDate, { zone: timezone })
      .startOf('day')
      .set({ hour: dueHour, minute: dueMinute });
    const cutoff = dueAt.startOf('day').set({
      hour: closingHour,
      minute: closingMinute,
    });

    return (dueAt <= cutoff ? dueAt.plus({ days: 1 }) : dueAt).toJSDate();
  }

  private async createTaskRecord(
    params: CreateTaskRecordParams,
  ): Promise<Task> {
    const {
      transactionManager,
      requestingMembership,
      unit,
      dto,
      dueTime,
      dueAt,
      assigneeMembershipId,
    } = params;
    const task = transactionManager.create(Task, {
      unitId: unit.id,
      executionDate: dto.executionDate,
      title: dto.title,
      description: dto.description ?? null,
      assignmentType: dto.assignmentType,
      assigneeMembershipId,
      dueTime,
      dueAt,
      isEvidenceRequired: dto.isEvidenceRequired,
      isCommentEnabled: dto.isCommentEnabled,
      status: taskStatuses.pending,
      createdByMembershipId: requestingMembership.id,
      sourceTaskId: null,
      version: 1,
    });
    return transactionManager.save(task);
  }

  private async recordTaskCreatedEvent(params: {
    transactionManager: EntityManager;
    requestingMembership: Membership;
    task: Task;
  }): Promise<void> {
    const { transactionManager, requestingMembership, task } = params;
    await transactionManager.save(BusinessEvent, {
      unitId: task.unitId,
      category: businessEventCategories.tasks,
      eventType: businessEventTypes.taskCreated,
      actorType: businessEventActorTypes.user,
      actorMembershipId: requestingMembership.id,
      actorNameSnapshot: requestingMembership.user.name,
      actorRoleSnapshot: requestingMembership.role,
      subjectType: businessEventSubjectTypes.task,
      subjectId: task.id,
      subjectTitleSnapshot: task.title,
      taskId: task.id,
      before: null,
      after: this.getTaskEventSnapshot(task),
      occurredAt: this.clockService.now(),
    });
  }

  private getTaskEventSnapshot(task: Task): TaskEventSnapshot {
    return {
      title: task.title,
      description: task.description,
      executionDate: task.executionDate,
      assignmentType: task.assignmentType,
      assigneeMembershipId: task.assigneeMembershipId,
      dueTime: task.dueTime,
      dueAt: task.dueAt.toISOString(),
      isEvidenceRequired: task.isEvidenceRequired,
      isCommentEnabled: task.isCommentEnabled,
      status: task.status,
      version: task.version,
    };
  }

  private mapTask(task: Task): TaskResponseDto {
    return {
      id: task.id,
      title: task.title,
      description: task.description,
      executionDate: task.executionDate,
      assignmentType: task.assignmentType,
      assigneeMembershipId: task.assigneeMembershipId,
      dueTime: task.dueTime,
      dueAt: task.dueAt.toISOString(),
      isEvidenceRequired: task.isEvidenceRequired,
      isCommentEnabled: task.isCommentEnabled,
      status: task.status,
      createdByMembershipId: task.createdByMembershipId,
      sourceTaskId: task.sourceTaskId,
      version: task.version,
    };
  }

  private pending(feature: string): never {
    throw new NotImplementedException(
      `${feature} está preparado no contrato, mas depende dos próximos checkpoints.`,
    );
  }
}
