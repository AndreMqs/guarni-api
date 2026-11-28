import { QueryFailedError, type Repository } from 'typeorm';
import { ClockService } from '../clock/clock.service.js';
import { OperationalDay } from './entities/operational-day.entity.js';
import { operationalDayUnitDateUniqueConstraint } from './operational-days.constants.js';
import { OperationalDaysService } from './operational-days.service.js';

type OperationalDayRepositoryMock = {
  findOneBy: ReturnType<typeof vi.fn>;
  create: ReturnType<typeof vi.fn>;
  save: ReturnType<typeof vi.fn>;
};

describe('OperationalDaysService', () => {
  const unitId = '00000000-0000-4000-8000-000000000001';
  const timezone = 'America/Sao_Paulo';
  const closingTime = '03:00:00';
  let repository: OperationalDayRepositoryMock;
  let clock: { now: ReturnType<typeof vi.fn> };
  let service: OperationalDaysService;

  beforeEach(() => {
    repository = {
      findOneBy: vi.fn(),
      create: vi.fn((values) => values),
      save: vi.fn(),
    };
    clock = { now: vi.fn() };
    service = new OperationalDaysService(
      repository as unknown as Repository<OperationalDay>,
      clock as unknown as ClockService,
    );
  });

  it.each([
    ['2026-09-19T02:59:00-03:00', '2026-09-18'],
    ['2026-09-19T03:00:00-03:00', '2026-09-19'],
  ])('maps %s to operational date %s', (instant, expectedDate) => {
    clock.now.mockReturnValue(new Date(instant));

    expect(service.getCurrentOperationalDate({ timezone, closingTime })).toBe(
      expectedDate,
    );
  });

  it('returns an existing operational day without rewriting its boundaries', async () => {
    const serverTime = new Date('2026-09-19T12:00:00-03:00');
    const existingDay = {
      id: 'existing-day',
      unitId,
      date: '2026-09-19',
      opensAt: new Date('2026-09-19T06:00:00.000Z'),
      closesAt: new Date('2026-09-20T06:00:00.000Z'),
      closedAt: null,
    } as OperationalDay;
    clock.now.mockReturnValue(serverTime);
    repository.findOneBy.mockResolvedValue(existingDay);

    await expect(
      service.getOrCreateCurrentDay({ unitId, timezone, closingTime }),
    ).resolves.toEqual({ operationalDay: existingDay, serverTime });
    expect(repository.save).not.toHaveBeenCalled();
  });

  it('creates the current day with persisted local cutover boundaries', async () => {
    const serverTime = new Date('2026-09-19T02:59:00-03:00');
    clock.now.mockReturnValue(serverTime);
    repository.findOneBy.mockResolvedValue(null);
    repository.save.mockImplementation(async (day) => ({
      ...day,
      id: 'created-day',
    }));

    const result = await service.getOrCreateCurrentDay({
      unitId,
      timezone,
      closingTime,
    });

    expect(repository.create).toHaveBeenCalledWith({
      unitId,
      date: '2026-09-18',
      opensAt: new Date('2026-09-18T06:00:00.000Z'),
      closesAt: new Date('2026-09-19T06:00:00.000Z'),
      closedAt: null,
    });
    expect(result.serverTime).toBe(serverTime);
    expect(result.operationalDay.id).toBe('created-day');
  });

  it('reloads the row created by a concurrent request', async () => {
    const concurrentDay = {
      id: 'concurrent-day',
      unitId,
      date: '2026-09-19',
    } as OperationalDay;
    clock.now.mockReturnValue(new Date('2026-09-19T12:00:00-03:00'));
    repository.findOneBy
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(concurrentDay);
    repository.save.mockRejectedValue(
      createUniqueViolation(operationalDayUnitDateUniqueConstraint),
    );

    const result = await service.getOrCreateCurrentDay({
      unitId,
      timezone,
      closingTime,
    });

    expect(result.operationalDay).toBe(concurrentDay);
    expect(repository.findOneBy).toHaveBeenCalledTimes(2);
  });

  it('rethrows unique violations from another constraint', async () => {
    const error = createUniqueViolation('UQ_another_constraint');
    clock.now.mockReturnValue(new Date('2026-09-19T12:00:00-03:00'));
    repository.findOneBy.mockResolvedValue(null);
    repository.save.mockRejectedValue(error);

    await expect(
      service.getOrCreateCurrentDay({ unitId, timezone, closingTime }),
    ).rejects.toBe(error);
  });
});

const createUniqueViolation = (constraint: string) =>
  new QueryFailedError(
    'INSERT INTO operational_days',
    [],
    Object.assign(new Error('Unique violation'), {
      code: '23505',
      constraint,
    }),
  );
