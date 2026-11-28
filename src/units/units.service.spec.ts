import { NotFoundException } from '@nestjs/common';
import type { Repository } from 'typeorm';
import type { ClockService } from '../clock/clock.service.js';
import type { Membership } from '../memberships/entities/membership.entity.js';
import {
  membershipRoles,
  type MembershipRole,
} from '../memberships/memberships.constants.js';
import type { OperationalDaysService } from '../operational-days/operational-days.service.js';
import type { OperationalDay } from '../operational-days/entities/operational-day.entity.js';
import { Unit } from './entities/unit.entity.js';
import { UnitsService } from './units.service.js';

type UnitRepositoryMock = {
  findOneBy: ReturnType<typeof vi.fn>;
};

describe('UnitsService context', () => {
  const unit = {
    id: '00000000-0000-4000-8000-000000000001',
    name: 'Guarni Test',
    timezone: 'America/Sao_Paulo',
    closingTime: '03:00:00',
  } as Unit;
  const serverTime = new Date('2026-09-19T15:00:00.000Z');
  const operationalDay = {
    date: '2026-09-19',
    opensAt: new Date('2026-09-19T06:00:00.000Z'),
    closesAt: new Date('2026-09-20T06:00:00.000Z'),
    closedAt: null,
  } as OperationalDay;
  let repository: UnitRepositoryMock;
  let operationalDaysService: {
    getOrCreateCurrentDay: ReturnType<typeof vi.fn>;
  };
  const clockService = { now: vi.fn(() => serverTime) };
  let service: UnitsService;

  beforeEach(() => {
    repository = { findOneBy: vi.fn().mockResolvedValue(unit) };
    operationalDaysService = {
      getOrCreateCurrentDay: vi.fn().mockResolvedValue(operationalDay),
    };
    service = new UnitsService(
      repository as unknown as Repository<Unit>,
      operationalDaysService as unknown as OperationalDaysService,
      clockService as unknown as ClockService,
    );
  });

  it.each([
    [
      membershipRoles.owner,
      {
        canManageTasks: true,
        canManageUsers: true,
        canManageOwnersAndManagers: true,
        canManageSettings: true,
        canViewAudit: true,
        canCorrectAnyExecution: true,
      },
    ],
    [
      membershipRoles.manager,
      {
        canManageTasks: true,
        canManageUsers: true,
        canManageOwnersAndManagers: false,
        canManageSettings: true,
        canViewAudit: false,
        canCorrectAnyExecution: true,
      },
    ],
    [
      membershipRoles.employee,
      {
        canManageTasks: false,
        canManageUsers: false,
        canManageOwnersAndManagers: false,
        canManageSettings: false,
        canViewAudit: false,
        canCorrectAnyExecution: false,
      },
    ],
  ] as const)('returns the permissions for %s', async (role, permissions) => {
    const membership = createMembership(role);

    await expect(service.getContext(membership)).resolves.toEqual({
      unit: {
        id: unit.id,
        name: unit.name,
        timezone: unit.timezone,
        closingTime: unit.closingTime,
      },
      membership: { id: membership.id, role },
      permissions,
      operationalDay: {
        date: operationalDay.date,
        opensAt: operationalDay.opensAt.toISOString(),
        closesAt: operationalDay.closesAt.toISOString(),
        isClosed: false,
      },
      serverTime: serverTime.toISOString(),
    });
    expect(operationalDaysService.getOrCreateCurrentDay).toHaveBeenCalledWith(
      unit,
      serverTime,
    );
  });

  it('fails if the authorized unit no longer exists', async () => {
    repository.findOneBy.mockResolvedValue(null);

    await expect(
      service.getContext(createMembership(membershipRoles.owner)),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(operationalDaysService.getOrCreateCurrentDay).not.toHaveBeenCalled();
  });
});

const createMembership = (role: MembershipRole): Membership =>
  ({
    id: `membership-${role}`,
    unitId: '00000000-0000-4000-8000-000000000001',
    role,
    isActive: true,
  }) as Membership;
