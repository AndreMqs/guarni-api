import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  NotImplementedException,
} from '@nestjs/common';
import { DateTime } from 'luxon';
import {
  DataSource,
  type EntityManager,
  type SelectQueryBuilder,
} from 'typeorm';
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

type TaskQueryParams = {
  requestingMembership: Membership;
  query: ListTaskCatalogQueryDto;
};

type TasksByDateParams = {
  requestingMembership: Membership;
  query: TasksByDateQueryDto;
};

type TaskIdParams = {
  requestingMembership: Membership;
  taskId: string;
};

type UpdateTaskParams = TaskIdParams & { dto: UpdateTaskDto };
type CopyTaskParams = TaskIdParams & { dto: CopyTaskDto };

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

  async catalog(params: TaskQueryParams): Promise<TaskResponseDto[]> {
    const { requestingMembership, query } = params;
    this.ensureCanManageTasks(requestingMembership);
    const currentMembership = await this.getCurrentTaskManager({
      transactionManager: this.dataSource.manager,
      membership: requestingMembership,
    });
    const unit = await this.dataSource.manager.findOneByOrFail(Unit, {
      id: currentMembership.unitId,
    });
    const currentDate = this.getCurrentOperationalDate(unit);
    const queryBuilder = this.dataSource
      .getRepository(Task)
      .createQueryBuilder('task')
      .where('task.unitId = :unitId', { unitId: currentMembership.unitId })
      .andWhere('CAST(task.executionDate AS text) LIKE :month', {
        month: `${query.month}%`,
      });
    this.applyCatalogPeriod(queryBuilder, query.period, currentDate);
    this.applyCatalogSearch(queryBuilder, query.search);
    const tasks = await queryBuilder
      .orderBy('task.executionDate', 'DESC')
      .addOrderBy('task.id', 'ASC')
      .getMany();
    return tasks.map((task) => this.mapTask(task));
  }

  async byDate(params: TasksByDateParams): Promise<TaskResponseDto[]> {
    const { requestingMembership, query } = params;
    this.ensureCanManageTasks(requestingMembership);
    const currentMembership = await this.getCurrentTaskManager({
      transactionManager: this.dataSource.manager,
      membership: requestingMembership,
    });
    const tasks = await this.dataSource.getRepository(Task).find({
      where: { unitId: currentMembership.unitId, executionDate: query.date },
      order: { dueAt: 'ASC', id: 'ASC' },
    });
    return tasks.map((task) => this.mapTask(task));
  }

  today(_unitId: string, _query: TodayTasksQueryDto): never {
    return this.pending('Hoje');
  }

  async getById(params: TaskIdParams): Promise<Record<string, unknown>> {
    const { requestingMembership, taskId } = params;
    const task = await this.getTaskInUnit({
      unitId: requestingMembership.unitId,
      taskId,
    });
    const operationalDay =
      await this.operationalDaysService.getOrCreateCurrentDay(
        task.unit,
        this.clockService.now(),
      );
    const isManagement = this.canManageTasks(requestingMembership);
    const canExecute =
      task.status === taskStatuses.pending &&
      operationalDay.date === task.executionDate &&
      !operationalDay.closedAt &&
      (task.assignmentType === taskAssignmentTypes.general ||
        task.assigneeMembershipId === requestingMembership.id);
    return {
      ...this.mapTask(task),
      assignee: task.assigneeMembership
        ? this.mapMembershipIdentity(task.assigneeMembership)
        : null,
      isOverdue:
        task.status === taskStatuses.pending &&
        task.dueAt < this.clockService.now(),
      execution: null,
      operationalDay: {
        date: operationalDay.date,
        closesAt: operationalDay.closesAt.toISOString(),
        isClosed: operationalDay.closedAt !== null,
      },
      permissions: {
        canExecute,
        canTakeOver: false,
        canCorrect: false,
        canEdit:
          isManagement &&
          task.status === taskStatuses.pending &&
          !operationalDay.closedAt,
      },
    };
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

  async update(params: UpdateTaskParams): Promise<TaskResponseDto> {
    const { requestingMembership, taskId, dto } = params;
    this.ensureCanManageTasks(requestingMembership);
    const now = this.clockService.now();
    return this.dataSource.transaction(async (transactionManager) => {
      const currentMembership = await this.getCurrentTaskManager({
        transactionManager,
        membership: requestingMembership,
      });
      const task = await this.getTaskInUnit({
        unitId: currentMembership.unitId,
        taskId,
        transactionManager,
      });
      const unit = await transactionManager.findOneByOrFail(Unit, {
        id: task.unitId,
      });
      this.ensureTaskCanBeManaged({ task, unit, now });
      if (task.version !== dto.expectedVersion) {
        throw new ConflictException('VERSION_CONFLICT');
      }
      const before = this.getTaskEventSnapshot(task);
      if (dto.dueTime !== undefined) {
        task.dueTime = dto.dueTime;
        task.dueAt = this.calculateDueAt({
          executionDate: task.executionDate,
          dueTime: task.dueTime,
          closingTime: unit.closingTime,
          timezone: unit.timezone,
        });
      }
      if (dto.isEvidenceRequired !== undefined) {
        task.isEvidenceRequired = dto.isEvidenceRequired;
      }
      const updateResult = await transactionManager.update(
        Task,
        { id: task.id, version: task.version },
        {
          dueTime: task.dueTime,
          dueAt: task.dueAt,
          isEvidenceRequired: task.isEvidenceRequired,
          version: task.version + 1,
        },
      );
      if (updateResult.affected !== 1) {
        throw new ConflictException('VERSION_CONFLICT');
      }
      const savedTask = await transactionManager.findOneByOrFail(Task, {
        id: task.id,
      });
      await this.recordTaskEvent({
        transactionManager,
        requestingMembership: currentMembership,
        task: savedTask,
        eventType: businessEventTypes.taskUpdated,
        before,
      });
      return this.mapTask(savedTask);
    });
  }

  async copy(params: CopyTaskParams): Promise<TaskResponseDto> {
    const { requestingMembership, taskId, dto } = params;
    this.ensureCanManageTasks(requestingMembership);
    const now = this.clockService.now();
    return this.dataSource.transaction(async (transactionManager) => {
      const currentMembership = await this.getCurrentTaskManager({
        transactionManager,
        membership: requestingMembership,
      });
      const sourceTask = await this.getTaskInUnit({
        unitId: currentMembership.unitId,
        taskId,
        transactionManager,
      });
      const unit = await transactionManager.findOneByOrFail(Unit, {
        id: sourceTask.unitId,
      });
      this.ensureExecutionDateIsOpen({
        unit,
        executionDate: dto.executionDate,
        now,
      });
      const assigneeMembershipId = await this.getAssigneeMembershipId({
        transactionManager,
        unitId: unit.id,
        dto,
      });
      const task = await this.createTaskRecord({
        transactionManager,
        requestingMembership: currentMembership,
        unit,
        dto: {
          ...dto,
          description: dto.description ?? sourceTask.description ?? undefined,
          isCommentEnabled: sourceTask.isCommentEnabled,
        },
        dueTime: sourceTask.dueTime,
        dueAt: this.calculateDueAt({
          executionDate: dto.executionDate,
          dueTime: sourceTask.dueTime,
          closingTime: unit.closingTime,
          timezone: unit.timezone,
        }),
        assigneeMembershipId,
      });
      task.sourceTaskId = sourceTask.id;
      const savedTask = await transactionManager.save(task);
      await this.recordTaskEvent({
        transactionManager,
        requestingMembership: currentMembership,
        task: savedTask,
        eventType: businessEventTypes.taskCopied,
        before: null,
      });
      return this.mapTask(savedTask);
    });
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

  async events(params: TaskIdParams): Promise<BusinessEvent[]> {
    const { requestingMembership, taskId } = params;
    await this.getTaskInUnit({ unitId: requestingMembership.unitId, taskId });
    return this.dataSource.getRepository(BusinessEvent).find({
      where: { unitId: requestingMembership.unitId, taskId },
      order: { occurredAt: 'ASC', id: 'ASC' },
    });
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

  private canManageTasks(membership: Membership): boolean {
    return (
      membership.role === membershipRoles.owner ||
      membership.role === membershipRoles.manager
    );
  }

  private getCurrentOperationalDate(unit: Unit): string {
    return this.operationalDaysService.getCurrentDay({
      timezone: unit.timezone,
      closingTime: unit.closingTime,
    }).date;
  }

  private applyCatalogPeriod(
    queryBuilder: SelectQueryBuilder<Task>,
    period: ListTaskCatalogQueryDto['period'],
    currentDate: string,
  ): void {
    if (period === 'today') {
      queryBuilder.andWhere('task.executionDate = :currentDate', {
        currentDate,
      });
    }
    if (period === 'future') {
      queryBuilder.andWhere('task.executionDate > :currentDate', {
        currentDate,
      });
    }
    if (period === 'past') {
      queryBuilder.andWhere('task.executionDate < :currentDate', {
        currentDate,
      });
    }
  }

  private applyCatalogSearch(
    queryBuilder: SelectQueryBuilder<Task>,
    search: string | undefined,
  ): void {
    const normalizedSearch = search?.trim();
    if (normalizedSearch) {
      queryBuilder.andWhere('LOWER(task.title) LIKE LOWER(:search)', {
        search: `%${normalizedSearch}%`,
      });
    }
  }

  private async getTaskInUnit(params: {
    unitId: string;
    taskId: string;
    transactionManager?: EntityManager;
  }): Promise<Task> {
    const { unitId, taskId, transactionManager } = params;
    const repository = (
      transactionManager ?? this.dataSource.manager
    ).getRepository(Task);
    const task = await repository.findOne({
      where: { id: taskId, unitId },
      relations: { unit: true, assigneeMembership: { user: true } },
    });
    if (!task) {
      throw new NotFoundException('Tarefa não encontrada nesta unidade.');
    }
    return task;
  }

  private ensureTaskCanBeManaged(params: {
    task: Task;
    unit: Unit;
    now: Date;
  }): void {
    const { task, unit, now } = params;
    if (task.status !== taskStatuses.pending) {
      throw new ConflictException('TASK_ALREADY_EXECUTED');
    }
    this.ensureExecutionDateIsOpen({
      unit,
      executionDate: task.executionDate,
      now,
    });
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
    dto: Pick<CreateTaskDto, 'assignmentType' | 'assigneeMembershipId'>;
  }): Promise<string | null> {
    const { transactionManager, unitId, dto } = params;
    if (dto.assignmentType === taskAssignmentTypes.general) {
      if (dto.assigneeMembershipId !== undefined) {
        throw new BadRequestException(
          taskErrorMessages.generalTaskCannotHaveAssignee,
        );
      }
      return null;
    }
    if (!dto.assigneeMembershipId) {
      throw new BadRequestException(
        taskErrorMessages.personalTaskRequiresAssignee,
      );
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
    await this.recordTaskEvent({
      ...params,
      eventType: businessEventTypes.taskCreated,
      before: null,
    });
  }

  private async recordTaskEvent(params: {
    transactionManager: EntityManager;
    requestingMembership: Membership;
    task: Task;
    eventType: string;
    before: TaskEventSnapshot | null;
  }): Promise<void> {
    const {
      transactionManager,
      requestingMembership,
      task,
      eventType,
      before,
    } = params;
    await transactionManager.save(BusinessEvent, {
      unitId: task.unitId,
      category: businessEventCategories.tasks,
      eventType,
      actorType: businessEventActorTypes.user,
      actorMembershipId: requestingMembership.id,
      actorNameSnapshot: requestingMembership.user.name,
      actorRoleSnapshot: requestingMembership.role,
      subjectType: businessEventSubjectTypes.task,
      subjectId: task.id,
      subjectTitleSnapshot: task.title,
      taskId: task.id,
      before,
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

  private mapMembershipIdentity(
    membership: Membership,
  ): Record<string, string> {
    return {
      membershipId: membership.id,
      userId: membership.userId,
      name: membership.user.name,
    };
  }

  private pending(feature: string): never {
    throw new NotImplementedException(
      `${feature} está preparado no contrato, mas depende dos próximos checkpoints.`,
    );
  }
}
