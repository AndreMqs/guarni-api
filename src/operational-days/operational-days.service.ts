import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DateTime } from 'luxon';
import { QueryFailedError, type Repository } from 'typeorm';
import { ClockService } from '../clock/clock.service.js';
import { postgresErrorCodes } from '../database/database.constants.js';
import { OperationalDay } from './entities/operational-day.entity.js';
import { operationalDayUnitDateUniqueConstraint } from './operational-days.constants.js';

type GetCurrentOperationalDateParams = {
  timezone: string;
  closingTime: string;
};

type GetCurrentOperationalDayParams = GetCurrentOperationalDateParams & {
  unitId: string;
};

type CalculateOperationalDayWindowParams = GetCurrentOperationalDateParams & {
  serverTime: Date;
};

type OperationalDayWindow = {
  date: string;
  opensAt: Date;
  closesAt: Date;
};

export type CurrentOperationalDay = {
  operationalDay: OperationalDay;
  serverTime: Date;
};

@Injectable()
export class OperationalDaysService {
  constructor(
    @InjectRepository(OperationalDay)
    private readonly operationalDayRepository: Repository<OperationalDay>,
    private readonly clockService: ClockService,
  ) {}

  getCurrentOperationalDate(params: GetCurrentOperationalDateParams): string {
    return this.calculateOperationalDayWindow({
      ...params,
      serverTime: this.clockService.now(),
    }).date;
  }

  async getOrCreateCurrentDay(
    params: GetCurrentOperationalDayParams,
  ): Promise<CurrentOperationalDay> {
    const { unitId, timezone, closingTime } = params;
    const serverTime = this.clockService.now();
    const window = this.calculateOperationalDayWindow({
      timezone,
      closingTime,
      serverTime,
    });
    const lookup = { unitId, date: window.date };
    const existingDay = await this.operationalDayRepository.findOneBy(lookup);

    if (existingDay) {
      return { operationalDay: existingDay, serverTime };
    }

    const dayToCreate = this.operationalDayRepository.create({
      ...lookup,
      opensAt: window.opensAt,
      closesAt: window.closesAt,
      closedAt: null,
    });

    try {
      const operationalDay =
        await this.operationalDayRepository.save(dayToCreate);
      return { operationalDay, serverTime };
    } catch (error) {
      if (!this.isConcurrentCreationConflict(error)) {
        throw error;
      }

      const operationalDay =
        await this.operationalDayRepository.findOneBy(lookup);
      if (!operationalDay) {
        throw error;
      }

      return { operationalDay, serverTime };
    }
  }

  private calculateOperationalDayWindow(
    params: CalculateOperationalDayWindowParams,
  ): OperationalDayWindow {
    const { timezone, closingTime, serverTime } = params;

    const localNow = DateTime.fromJSDate(serverTime, {
      zone: timezone,
    });
    const parsedClosingTime = DateTime.fromSQL(closingTime, { zone: timezone });

    if (!localNow.isValid || !parsedClosingTime.isValid) {
      throw new Error('Invalid operational day configuration.');
    }

    const cutover = localNow.startOf('day').set({
      hour: parsedClosingTime.hour,
      minute: parsedClosingTime.minute,
      second: parsedClosingTime.second,
      millisecond: 0,
    });
    const opensAt =
      localNow.toMillis() < cutover.toMillis()
        ? cutover.minus({ days: 1 })
        : cutover;
    const date = opensAt.toISODate();

    if (!date) {
      throw new Error('Could not calculate the operational date.');
    }

    return {
      date,
      opensAt: opensAt.toJSDate(),
      closesAt: opensAt.plus({ days: 1 }).toJSDate(),
    };
  }

  private isConcurrentCreationConflict(error: unknown): boolean {
    if (!(error instanceof QueryFailedError)) {
      return false;
    }

    const databaseError = error.driverError as {
      code?: string;
      constraint?: string;
    };

    return (
      databaseError.code === postgresErrorCodes.uniqueViolation &&
      databaseError.constraint === operationalDayUnitDateUniqueConstraint
    );
  }
}
