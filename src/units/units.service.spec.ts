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
  manager: {
    transaction: ReturnType<typeof vi.fn>;
  };
};

type TransactionManagerMock = {
  findOne: ReturnType<typeof vi.fn>;
  findOneBy: ReturnType<typeof vi.fn>;
  update: ReturnType<typeof vi.fn>;
  insert: ReturnType<typeof vi.fn>;
};

describe('UnitsService context', () => {
  const unit = {
    id: '00000000-0000-4000-8000-000000000001',
    name: 'Guarni Test',
    timezone: 'America/Sao_Paulo',
    closingTime: '03:00:00',
    version: 1,
  } as Unit;
  const serverTime = new Date('2026-09-19T15:00:00.000Z');
  const operationalDay = {
    date: '2026-09-19',
    opensAt: new Date('2026-09-19T06:00:00.000Z'),
    closesAt: new Date('2026-09-20T06:00:00.000Z'),
    closedAt: null,
  } as OperationalDay;
  let repository: UnitRepositoryMock;
  let transactionManager: TransactionManagerMock;
  let operationalDaysService: {
    getOrCreateCurrentDay: ReturnType<typeof vi.fn>;
  };
  const clockService = { now: vi.fn(() => serverTime) };
  let service: UnitsService;

  beforeEach(() => {
    transactionManager = {
      findOne: vi
        .fn()
        .mockResolvedValue(createMembership(membershipRoles.owner)),
      findOneBy: vi.fn().mockResolvedValue(unit),
      update: vi.fn(),
      insert: vi.fn(),
    };
    repository = {
      findOneBy: vi.fn().mockResolvedValue(unit),
      manager: {
        transaction: vi.fn((work) => work(transactionManager)),
      },
    };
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

  it.each([membershipRoles.owner, membershipRoles.manager])(
    'allows %s to update settings with the expected version',
    async (role) => {
      const updatedUnit = {
        ...unit,
        name: 'Guarni Centro',
        closingTime: '04:30:00',
        version: 2,
      } as Unit;
      transactionManager.findOne.mockResolvedValue(createMembership(role));
      transactionManager.findOneBy
        .mockResolvedValueOnce(unit)
        .mockResolvedValueOnce(updatedUnit);
      transactionManager.update.mockResolvedValue({ affected: 1 });

      await expect(
        service.updateSettings(createMembership(role), {
          name: 'Guarni Centro',
          closingTime: '04:30',
          expectedVersion: 1,
        }),
      ).resolves.toEqual({
        id: unit.id,
        name: 'Guarni Centro',
        timezone: unit.timezone,
        closingTime: '04:30:00',
        version: 2,
      });
      expect(transactionManager.update).toHaveBeenCalledWith(
        Unit,
        { id: unit.id, version: 1 },
        { name: 'Guarni Centro', closingTime: '04:30', version: 2 },
      );
      expect(transactionManager.insert).toHaveBeenCalledWith(
        expect.any(Function),
        expect.objectContaining({
          unitId: unit.id,
          eventType: 'UNIT_SETTINGS_UPDATED',
          before: {
            name: unit.name,
            closingTime: unit.closingTime,
            version: 1,
          },
          after: {
            name: 'Guarni Centro',
            closingTime: '04:30:00',
            version: 2,
          },
        }),
      );
    },
  );

  it('denies settings changes to employees before querying the unit', async () => {
    await expect(
      service.updateSettings(createMembership(membershipRoles.employee), {
        name: 'Blocked',
        expectedVersion: 1,
      }),
    ).rejects.toMatchObject({
      message: 'INSUFFICIENT_PERMISSION',
    });
    expect(repository.findOneBy).not.toHaveBeenCalled();
    expect(repository.manager.transaction).not.toHaveBeenCalled();
  });

  it('rejects an already stale settings version', async () => {
    await expect(
      service.updateSettings(createMembership(membershipRoles.owner), {
        name: 'Stale',
        expectedVersion: 2,
      }),
    ).rejects.toMatchObject({ message: 'UNIT_VERSION_CONFLICT' });
    expect(transactionManager.update).not.toHaveBeenCalled();
  });

  it('rejects a version that becomes stale during the conditional update', async () => {
    transactionManager.update.mockResolvedValue({ affected: 0 });

    await expect(
      service.updateSettings(createMembership(membershipRoles.owner), {
        closingTime: '04:00',
        expectedVersion: 1,
      }),
    ).rejects.toMatchObject({ message: 'UNIT_VERSION_CONFLICT' });
  });
});

const createMembership = (role: MembershipRole): Membership =>
  ({
    id: `membership-${role}`,
    unitId: '00000000-0000-4000-8000-000000000001',
    role,
    isActive: true,
    user: { name: `${role} User` },
  }) as Membership;
