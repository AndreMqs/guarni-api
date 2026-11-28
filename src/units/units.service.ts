import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import type { EntityManager, Repository } from 'typeorm';
import {
  businessEventActorTypes,
  businessEventCategories,
  businessEventSubjectTypes,
  businessEventTypes,
} from '../business-events/business-events.constants.js';
import { BusinessEvent } from '../business-events/entities/business-event.entity.js';
import { ClockService } from '../clock/clock.service.js';
import { Membership } from '../memberships/entities/membership.entity.js';
import {
  membershipRoles,
  type MembershipRole,
} from '../memberships/memberships.constants.js';
import { OperationalDaysService } from '../operational-days/operational-days.service.js';
import type { UnitContextResponseDto } from './dto/unit-context-response.dto.js';
import type { UnitSettingsResponseDto } from './dto/unit-settings-response.dto.js';
import type { UpdateUnitSettingsDto } from './dto/update-unit-settings.dto.js';
import { Unit } from './entities/unit.entity.js';
import { unitsErrorMessages } from './units.constants.js';

type UnitContextPermissions = UnitContextResponseDto['permissions'];
type UnitSettingsSnapshot = Pick<Unit, 'name' | 'closingTime' | 'version'>;

type RecordSettingsUpdateEventParams = {
  transactionManager: EntityManager;
  requestingMembership: Membership;
  unit: Unit;
  before: UnitSettingsSnapshot;
  after: UnitSettingsSnapshot;
};

@Injectable()
export class UnitsService {
  constructor(
    @InjectRepository(Unit)
    private readonly unitRepository: Repository<Unit>,
    private readonly operationalDaysService: OperationalDaysService,
    private readonly clockService: ClockService,
  ) {}

  async getContext(
    requestingMembership: Membership,
  ): Promise<UnitContextResponseDto> {
    const unit = await this.unitRepository.findOneBy({
      id: requestingMembership.unitId,
    });

    if (!unit) {
      throw new NotFoundException(unitsErrorMessages.unityNotFound);
    }

    const serverTime = this.clockService.now();
    const operationalDay =
      await this.operationalDaysService.getOrCreateCurrentDay(unit, serverTime);

    return {
      unit: {
        id: unit.id,
        name: unit.name,
        timezone: unit.timezone,
        closingTime: unit.closingTime,
      },
      membership: {
        id: requestingMembership.id,
        role: requestingMembership.role,
      },
      permissions: this.getPermissions(requestingMembership.role),
      operationalDay: {
        date: operationalDay.date,
        opensAt: operationalDay.opensAt.toISOString(),
        closesAt: operationalDay.closesAt.toISOString(),
        isClosed: operationalDay.closedAt !== null,
      },
      serverTime: serverTime.toISOString(),
    };
  }

  async getSettings(unitId: string): Promise<UnitSettingsResponseDto> {
    const unit = await this.unitRepository.findOneBy({ id: unitId });

    if (!unit) {
      throw new NotFoundException(unitsErrorMessages.unityNotFound);
    }

    return this.mapSettings(unit);
  }

  async updateSettings(
    requestingMembership: Membership,
    dto: UpdateUnitSettingsDto,
  ): Promise<UnitSettingsResponseDto> {
    this.ensureCanManageSettings(requestingMembership);
    return this.unitRepository.manager.transaction(
      async (transactionManager) => {
        const currentMembership = await this.getCurrentSettingsManager(
          transactionManager,
          requestingMembership,
        );
        const unit = await transactionManager.findOneBy(Unit, {
          id: currentMembership.unitId,
        });

        if (!unit) {
          throw new NotFoundException(unitsErrorMessages.unityNotFound);
        }

        if (unit.version !== dto.expectedVersion) {
          throw new ConflictException(unitsErrorMessages.versionConflict);
        }

        const before = this.getSettingsSnapshot(unit);
        const updateResult = await transactionManager.update(
          Unit,
          { id: unit.id, version: dto.expectedVersion },
          {
            name: dto.name,
            closingTime: dto.closingTime,
            version: dto.expectedVersion + 1,
          },
        );

        if (updateResult.affected !== 1) {
          throw new ConflictException(unitsErrorMessages.versionConflict);
        }

        const updatedUnit = await transactionManager.findOneBy(Unit, {
          id: unit.id,
        });
        if (!updatedUnit) {
          throw new NotFoundException(unitsErrorMessages.unityNotFound);
        }

        await this.recordSettingsUpdateEvent({
          transactionManager,
          requestingMembership: currentMembership,
          unit: updatedUnit,
          before,
          after: this.getSettingsSnapshot(updatedUnit),
        });

        return this.mapSettings(updatedUnit);
      },
    );
  }

  private ensureCanManageSettings(membership: Membership): void {
    if (
      membership.role !== membershipRoles.owner &&
      membership.role !== membershipRoles.manager
    ) {
      throw new ForbiddenException(unitsErrorMessages.settingsAccessDenied);
    }
  }

  private async getCurrentSettingsManager(
    transactionManager: EntityManager,
    membership: Membership,
  ): Promise<Membership> {
    const currentMembership = await transactionManager.findOne(Membership, {
      where: {
        id: membership.id,
        unitId: membership.unitId,
        isActive: true,
      },
      relations: { user: true },
    });

    if (!currentMembership) {
      throw new ForbiddenException(unitsErrorMessages.settingsAccessDenied);
    }
    this.ensureCanManageSettings(currentMembership);
    return currentMembership;
  }

  private getSettingsSnapshot(unit: Unit): UnitSettingsSnapshot {
    return {
      name: unit.name,
      closingTime: unit.closingTime,
      version: unit.version,
    };
  }

  private async recordSettingsUpdateEvent(
    params: RecordSettingsUpdateEventParams,
  ): Promise<void> {
    const { transactionManager, requestingMembership, unit, before, after } =
      params;

    await transactionManager.insert(BusinessEvent, {
      unitId: unit.id,
      category: businessEventCategories.users,
      eventType: businessEventTypes.unitSettingsUpdated,
      actorType: businessEventActorTypes.user,
      actorMembershipId: requestingMembership.id,
      actorNameSnapshot: requestingMembership.user.name,
      actorRoleSnapshot: requestingMembership.role,
      subjectType: businessEventSubjectTypes.unit,
      subjectId: unit.id,
      subjectTitleSnapshot: unit.name,
      before,
      after,
      occurredAt: this.clockService.now(),
    });
  }

  private mapSettings(unit: Unit): UnitSettingsResponseDto {
    return {
      id: unit.id,
      name: unit.name,
      timezone: unit.timezone,
      closingTime: unit.closingTime,
      version: unit.version,
    };
  }

  private getPermissions(role: MembershipRole): UnitContextPermissions {
    const isOwner = role === membershipRoles.owner;
    const isManagement = isOwner || role === membershipRoles.manager;

    return {
      canManageTasks: isManagement,
      canManageUsers: isManagement,
      canManageOwnersAndManagers: isOwner,
      canManageSettings: isManagement,
      canViewAudit: isOwner,
      canCorrectAnyExecution: isManagement,
    };
  }
}
