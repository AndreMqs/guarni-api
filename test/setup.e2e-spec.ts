import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { DataSource, type EntitySubscriberInterface } from 'typeorm';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import * as argon2 from 'argon2';
import { AppModule } from '../src/app.module.js';
import { setupApp } from '../src/app.setup.js';
import { BusinessEvent } from '../src/business-events/entities/business-event.entity.js';
import { User } from '../src/users/entities/user.entity.js';
import { Unit } from '../src/units/entities/unit.entity.js';
import { Membership } from '../src/memberships/entities/membership.entity.js';
import { OperationalDay } from '../src/operational-days/entities/operational-day.entity.js';
import { SETUP_LOCK_KEY } from '../src/setup/setup.constants.js';
import type { SetupOwnerDto } from '../src/setup/dto/setup-owner.dto.js';
import { resetOwnerPassword } from '../src/admin/reset-owner-password.js';
import { listUsers } from '../src/admin/list-users.js';
import { JwtService } from '@nestjs/jwt';
import { ClockService } from '../src/clock/clock.service.js';

describe('POST /v1/setup/owner (PostgreSQL)', () => {
  let app: INestApplication<App>;
  let db: DataSource;
  let token: string;
  let verifiedTestDatabase = false;
  const clock = {
    now: vi.fn(() => new Date('2026-09-19T15:00:00.000Z')),
  };
  const dto = {
    name: ' Owner Test ',
    username: ' Owner.Test ',
    password: 'OwnerTestPassword123!',
    unitName: ' Guarni Test ',
  };
  const counts = () =>
    Promise.all([User, Unit, Membership].map((e) => db.manager.count(e)));
  const setup = (body: SetupOwnerDto = dto) =>
    request(app.getHttpServer())
      .post('/v1/setup/owner')
      .set('X-Setup-Token', token)
      .send(body);
  const clean = async () => {
    if (!verifiedTestDatabase) return;
    await db.manager.deleteAll(BusinessEvent);
    await db.manager.deleteAll(OperationalDay);
    await db.manager.deleteAll(Membership);
    await db.manager.deleteAll(Unit);
    await db.manager.deleteAll(User);
  };

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(ClockService)
      .useValue(clock)
      .compile();
    app = module.createNestApplication();
    app.useLogger(false);
    setupApp(app, app.get(ConfigService));
    await app.init();
    db = app.get(DataSource);
    const [{ name }] = await db.query('SELECT current_database() AS name');
    if (name !== 'guarni_test') throw new Error('E2E requires guarni_test');
    verifiedTestDatabase = true;
    token = app.get(ConfigService).getOrThrow<string>('SETUP_OWNER_TOKEN');
  });
  beforeEach(async () => {
    clock.now.mockReturnValue(new Date('2026-09-19T15:00:00.000Z'));
    await clean();
  });
  afterEach(clean);
  afterAll(async () => {
    if (app) await app.close();
  });

  describe('unit membership authorization', () => {
    let unitId: string;
    let membershipId: string;
    let accessToken: string;

    beforeEach(async () => {
      const { body } = await setup().expect(201);
      unitId = body.unit.id;
      membershipId = body.membership.id;
      const login = await request(app.getHttpServer())
        .post('/v1/auth/login')
        .send({ username: dto.username, password: dto.password })
        .expect(200);
      accessToken = login.body.accessToken;
    });

    const settings = (id: string) =>
      request(app.getHttpServer())
        .get(`/v1/units/${id}/settings`)
        .set('Authorization', `Bearer ${accessToken}`);
    const context = (id: string) =>
      request(app.getHttpServer())
        .get(`/v1/units/${id}/context`)
        .set('Authorization', `Bearer ${accessToken}`);
    const patchSettings = (body: Record<string, unknown>) =>
      request(app.getHttpServer())
        .patch(`/v1/units/${unitId}/settings`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send(body);

    it.each(['OWNER', 'MANAGER', 'EMPLOYEE'] as const)(
      'allows an active %s to read only the validated unit settings',
      async (role) => {
        await db.manager.update(Membership, { id: membershipId }, { role });
        const { body } = await settings(unitId).expect(200);
        expect(body).toEqual({
          id: unitId,
          name: 'Guarni Test',
          timezone: 'America/Sao_Paulo',
          closingTime: '03:00:00',
          version: 1,
        });
      },
    );

    it.each([
      [
        'OWNER',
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
        'MANAGER',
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
        'EMPLOYEE',
        {
          canManageTasks: false,
          canManageUsers: false,
          canManageOwnersAndManagers: false,
          canManageSettings: false,
          canViewAudit: false,
          canCorrectAnyExecution: false,
        },
      ],
    ] as const)(
      'returns operational context and permissions for %s',
      async (role, permissions) => {
        await db.manager.update(Membership, { id: membershipId }, { role });

        const { body } = await context(unitId).expect(200);

        expect(body).toEqual({
          unit: {
            id: unitId,
            name: 'Guarni Test',
            timezone: 'America/Sao_Paulo',
            closingTime: '03:00:00',
          },
          membership: { id: membershipId, role },
          permissions,
          operationalDay: {
            date: '2026-09-19',
            opensAt: '2026-09-19T06:00:00.000Z',
            closesAt: '2026-09-20T06:00:00.000Z',
            isClosed: false,
          },
          serverTime: '2026-09-19T15:00:00.000Z',
        });
      },
    );

    it('returns one persisted day to concurrent context requests', async () => {
      const responses = await Promise.all([context(unitId), context(unitId)]);

      expect(responses.map(({ status }) => status)).toEqual([200, 200]);
      expect(responses[0].body.operationalDay).toEqual(
        responses[1].body.operationalDay,
      );
      expect(
        await db.manager.countBy(OperationalDay, {
          unitId,
          date: '2026-09-19',
        }),
      ).toBe(1);
    });

    it.each(['OWNER', 'MANAGER'] as const)(
      'allows an active %s to update unit settings',
      async (role) => {
        await db.manager.update(Membership, { id: membershipId }, { role });

        const { body } = await patchSettings({
          name: ' Guarni Centro ',
          closingTime: '04:30',
          expectedVersion: 1,
        }).expect(200);

        expect(body).toEqual({
          id: unitId,
          name: 'Guarni Centro',
          timezone: 'America/Sao_Paulo',
          closingTime: '04:30:00',
          version: 2,
        });
        expect(
          await db.manager.findOneByOrFail(BusinessEvent, { unitId }),
        ).toMatchObject({
          category: 'USERS',
          eventType: 'UNIT_SETTINGS_UPDATED',
          actorMembershipId: membershipId,
          actorNameSnapshot: 'Owner Test',
          actorRoleSnapshot: role,
          subjectType: 'UNIT',
          subjectId: unitId,
          subjectTitleSnapshot: 'Guarni Centro',
          before: {
            name: 'Guarni Test',
            closingTime: '03:00:00',
            version: 1,
          },
          after: {
            name: 'Guarni Centro',
            closingTime: '04:30:00',
            version: 2,
          },
        });
      },
    );

    it('denies settings changes to an employee', async () => {
      await db.manager.update(
        Membership,
        { id: membershipId },
        { role: 'EMPLOYEE' },
      );

      const { body } = await patchSettings({
        name: 'Blocked',
        expectedVersion: 1,
      }).expect(403);

      expect(body.message).toBe('INSUFFICIENT_PERMISSION');
      expect(
        await db.manager.findOneByOrFail(Unit, { id: unitId }),
      ).toMatchObject({ name: 'Guarni Test', version: 1 });
      expect(await db.manager.countBy(BusinessEvent, { unitId })).toBe(0);
    });

    it('rejects a stale settings version without changing the unit', async () => {
      const { body } = await patchSettings({
        closingTime: '04:30',
        expectedVersion: 2,
      }).expect(409);

      expect(body.message).toBe('UNIT_VERSION_CONFLICT');
      expect(
        await db.manager.findOneByOrFail(Unit, { id: unitId }),
      ).toMatchObject({ closingTime: '03:00:00', version: 1 });
      expect(await db.manager.countBy(BusinessEvent, { unitId })).toBe(0);
    });

    it('allows only one concurrent update for the same expected version', async () => {
      const responses = await Promise.all([
        patchSettings({ name: 'First', expectedVersion: 1 }),
        patchSettings({ name: 'Second', expectedVersion: 1 }),
      ]);

      expect(responses.map(({ status }) => status).sort()).toEqual([200, 409]);
      expect(
        await db.manager.findOneByOrFail(Unit, { id: unitId }),
      ).toMatchObject({ version: 2 });
      expect(await db.manager.countBy(BusinessEvent, { unitId })).toBe(1);
    });

    it('rolls back settings when the business event cannot be written', async () => {
      const subscriber: EntitySubscriberInterface<BusinessEvent> = {
        listenTo: () => BusinessEvent,
        beforeInsert: () => {
          throw new Error('Simulated settings event failure');
        },
      };
      db.subscribers.push(subscriber);
      try {
        await patchSettings({
          name: 'Must roll back',
          expectedVersion: 1,
        }).expect(500);
      } finally {
        db.subscribers.splice(db.subscribers.indexOf(subscriber), 1);
      }

      expect(
        await db.manager.findOneByOrFail(Unit, { id: unitId }),
      ).toMatchObject({ name: 'Guarni Test', version: 1 });
      expect(await db.manager.countBy(BusinessEvent, { unitId })).toBe(0);
    });

    it('does not accept timezone in the settings patch', async () => {
      await patchSettings({
        timezone: 'UTC',
        expectedVersion: 1,
      }).expect(400);

      expect(
        await db.manager.findOneByOrFail(Unit, { id: unitId }),
      ).toMatchObject({ timezone: 'America/Sao_Paulo', version: 1 });
    });

    it('uses a new closing time only for newly created operational days', async () => {
      await context(unitId).expect(200);
      const historicalDay = await db.manager.findOneByOrFail(OperationalDay, {
        unitId,
        date: '2026-09-19',
      });

      await patchSettings({
        closingTime: '04:30',
        expectedVersion: 1,
      }).expect(200);

      expect(
        await db.manager.findOneByOrFail(OperationalDay, {
          id: historicalDay.id,
        }),
      ).toMatchObject({
        opensAt: historicalDay.opensAt,
        closesAt: historicalDay.closesAt,
      });

      clock.now.mockReturnValue(new Date('2026-09-20T08:00:00.000Z'));
      const { body } = await context(unitId).expect(200);
      expect(body.operationalDay).toMatchObject({
        date: '2026-09-20',
        opensAt: '2026-09-20T07:30:00.000Z',
        closesAt: '2026-09-21T07:30:00.000Z',
      });
    });

    it('requires authentication', async () => {
      await request(app.getHttpServer())
        .get(`/v1/units/${unitId}/settings`)
        .expect(401);
    });

    it('rejects a malformed unit UUID before querying PostgreSQL', async () => {
      const { body } = await settings('not-a-uuid').expect(400);
      expect(body.message).toBe('unitId deve ser um UUID válido.');
    });

    it('rejects another unit and a nonexistent unit with the same response', async () => {
      const other = await db.manager.save(
        db.manager.create(Unit, { name: 'Other tenant' }),
      );
      const denied = await settings(other.id).expect(403);
      const absent = await settings(
        '00000000-0000-4000-8000-000000000000',
      ).expect(403);
      expect(denied.body.message).toBe('Sem acesso a esta unidade.');
      expect(absent.body).toEqual(denied.body);
    });

    it('does not authorize using another users membership or a supplied userId', async () => {
      const other = await db.manager.save(
        db.manager.create(User, {
          name: 'Other user',
          username: 'other.user',
          passwordHash: 'unused-in-this-test',
        }),
      );
      await db.manager.update(
        Membership,
        { id: membershipId },
        { userId: other.id },
      );
      await settings(unitId)
        .query({ userId: other.id, sub: other.id })
        .expect(403);
    });

    it('rejects an inactive membership even with an already issued token', async () => {
      await db.manager.update(
        Membership,
        { id: membershipId },
        { isActive: false },
      );
      const { body } = await settings(unitId).expect(403);
      expect(body.message).toBe('Sem acesso a esta unidade.');
    });
  });

  it('lists public identification and all memberships without exposing credentials', async () => {
    expect(await listUsers(db)).toEqual([]);
    const { body } = await setup().expect(201);
    const otherUnit = await db.manager.save(
      db.manager.create(Unit, { name: 'Other unit' }),
    );
    await db.manager.save(
      db.manager.create(Membership, {
        userId: body.user.id,
        unitId: otherUnit.id,
        role: 'MANAGER',
        isActive: false,
      }),
    );
    const unlinked = await db.manager.save(
      db.manager.create(User, {
        name: 'Unlinked User',
        username: 'unlinked.user',
        passwordHash: 'must-not-be-returned',
      }),
    );
    expect(await listUsers(db)).toEqual([
      {
        id: body.user.id,
        name: 'Owner Test',
        username: 'owner.test',
        canResetOwnerPassword: true,
        memberships: [
          {
            unitId: body.unit.id,
            unitName: 'Guarni Test',
            role: 'OWNER',
            isActive: true,
          },
          {
            unitId: otherUnit.id,
            unitName: 'Other unit',
            role: 'MANAGER',
            isActive: false,
          },
        ],
      },
      {
        id: unlinked.id,
        name: 'Unlinked User',
        username: 'unlinked.user',
        canResetOwnerPassword: false,
        memberships: [],
      },
    ]);
    await db.manager.update(
      Membership,
      { id: body.membership.id },
      { isActive: false },
    );
    expect((await listUsers(db))[0].canResetOwnerPassword).toBe(false);
  });

  it('recovers an owner password without changing the user identity or memberships', async () => {
    const { body } = await setup().expect(201);
    const oldLogin = await request(app.getHttpServer())
      .post('/v1/auth/login')
      .send({ username: dto.username, password: dto.password })
      .expect(200);
    const membershipBefore = await db.manager.findOneByOrFail(Membership, {
      id: body.membership.id,
    });
    const unitBefore = await db.manager.findOneByOrFail(Unit, {
      id: body.unit.id,
    });
    const recovered = await resetOwnerPassword(db, body.user.id);
    expect(recovered.username).toBe('owner.test');
    expect(recovered.password).toHaveLength(32);
    expect(recovered.password).not.toBe(dto.password);
    const stored = await db.manager.findOneByOrFail(User, { id: body.user.id });
    expect(stored.passwordHash).toMatch(/^\$argon2id\$/);
    expect(stored.credentialVersion).toBe(2);
    await request(app.getHttpServer())
      .get('/v1/auth/me')
      .set('Authorization', `Bearer ${oldLogin.body.accessToken}`)
      .expect(401);
    expect(await argon2.verify(stored.passwordHash, recovered.password)).toBe(
      true,
    );
    await request(app.getHttpServer())
      .post('/v1/auth/login')
      .send({ username: recovered.username, password: dto.password })
      .expect(401);
    await request(app.getHttpServer())
      .post('/v1/auth/login')
      .send({ username: recovered.username, password: recovered.password })
      .expect(200);
    expect(
      await db.manager.findOneByOrFail(Membership, { id: membershipBefore.id }),
    ).toEqual(membershipBefore);
    expect(
      await db.manager.findOneByOrFail(Unit, { id: unitBefore.id }),
    ).toEqual(unitBefore);
    expect(await counts()).toEqual([1, 1, 1]);
  });

  describe('PUT /v1/auth/password', () => {
    const newPassword = 'NewOwnerPassword123!';
    const login = () =>
      request(app.getHttpServer())
        .post('/v1/auth/login')
        .send({ username: dto.username, password: dto.password })
        .expect(200);
    const change = (token: string, currentPassword = dto.password) =>
      request(app.getHttpServer())
        .put('/v1/auth/password')
        .set('Authorization', `Bearer ${token}`)
        .send({ currentPassword, newPassword });

    it('changes the password, revokes the old token and accepts the replacement', async () => {
      const created = await setup().expect(201);
      const old = await login();
      const response = await change(old.body.accessToken).expect(200);
      expect(response.body).toEqual({ accessToken: expect.any(String) });
      const claims = await app
        .get(JwtService)
        .verifyAsync(response.body.accessToken);
      expect(claims.credentialVersion).toBe(2);
      expect(
        (await db.manager.findOneByOrFail(User, { id: created.body.user.id }))
          .credentialVersion,
      ).toBe(2);
      await request(app.getHttpServer())
        .get('/v1/auth/me')
        .set('Authorization', `Bearer ${old.body.accessToken}`)
        .expect(401);
      await request(app.getHttpServer())
        .get('/v1/auth/me')
        .set('Authorization', `Bearer ${response.body.accessToken}`)
        .expect(200);
      await request(app.getHttpServer())
        .post('/v1/auth/login')
        .send({ username: dto.username, password: dto.password })
        .expect(401);
      await request(app.getHttpServer())
        .post('/v1/auth/login')
        .send({ username: dto.username, password: newPassword })
        .expect(200);
    });

    it('leaves credentials unchanged on wrong password, invalid DTO or missing token', async () => {
      const created = await setup().expect(201);
      const before = await db.manager.findOneByOrFail(User, {
        id: created.body.user.id,
      });
      const old = await login();
      await change(old.body.accessToken, 'WrongPassword123!').expect(401);
      await request(app.getHttpServer())
        .put('/v1/auth/password')
        .set('Authorization', `Bearer ${old.body.accessToken}`)
        .send({ currentPassword: dto.password, newPassword: 'short' })
        .expect(400);
      await request(app.getHttpServer())
        .put('/v1/auth/password')
        .send({ currentPassword: dto.password, newPassword })
        .expect(401);
      expect(await db.manager.findOneByOrFail(User, { id: before.id })).toEqual(
        before,
      );
      await request(app.getHttpServer())
        .get('/v1/auth/me')
        .set('Authorization', `Bearer ${old.body.accessToken}`)
        .expect(200);
    });

    it('rolls back the password and version if signing the replacement token fails', async () => {
      const created = await setup().expect(201);
      const before = await db.manager.findOneByOrFail(User, {
        id: created.body.user.id,
      });
      const old = await login();
      const signing = vi
        .spyOn(app.get(JwtService), 'signAsync')
        .mockRejectedValueOnce(new Error('Signing failed'));
      try {
        await change(old.body.accessToken).expect(500);
        expect(signing).toHaveBeenCalledOnce();
        expect(
          await db.manager.findOneByOrFail(User, { id: before.id }),
        ).toEqual(before);
      } finally {
        signing.mockRestore();
      }
      await login();
    });

    it('allows only one of two concurrent password changes', async () => {
      const created = await setup().expect(201);
      const old = await login();
      const blocker = db.createQueryRunner();
      let pending: Promise<request.Response[]> | undefined;
      try {
        await blocker.connect();
        await blocker.startTransaction();
        await blocker.query('SELECT id FROM users WHERE id = $1 FOR UPDATE', [
          created.body.user.id,
        ]);
        pending = Promise.all(
          [change(old.body.accessToken), change(old.body.accessToken)].map(
            (call) => call.timeout(10000).then((response) => response),
          ),
        );
        void pending.catch(() => undefined);
        await vi.waitFor(
          async () => {
            const [row] =
              await db.query(`SELECT count(*)::int AS waiting FROM pg_stat_activity
            WHERE datname = current_database() AND wait_event_type = 'Lock'
              AND query LIKE 'UPDATE "users"%'`);
            expect(row.waiting).toBe(2);
          },
          { timeout: 5000, interval: 25 },
        );
        await blocker.commitTransaction();
        const results = await pending;
        expect(results.map((r) => r.status).sort()).toEqual([200, 401]);
        expect(
          (await db.manager.findOneByOrFail(User, { id: created.body.user.id }))
            .credentialVersion,
        ).toBe(2);
        const success = results.find((r) => r.status === 200)!;
        await request(app.getHttpServer())
          .get('/v1/auth/me')
          .set('Authorization', `Bearer ${success.body.accessToken}`)
          .expect(200);
      } finally {
        if (blocker.isTransactionActive) await blocker.rollbackTransaction();
        await blocker.release();
        if (pending) await Promise.allSettled([pending]);
      }
    }, 15000);
  });

  it.each([
    { role: 'EMPLOYEE' as const, isActive: true },
    { role: 'MANAGER' as const, isActive: true },
    { role: 'OWNER' as const, isActive: false },
  ])(
    'does not reset an account without an active OWNER membership: %j',
    async (values) => {
      const { body } = await setup().expect(201);
      await db.manager.update(Membership, { id: body.membership.id }, values);
      const before = await db.manager.findOneByOrFail(User, {
        id: body.user.id,
      });
      await expect(resetOwnerPassword(db, before.id)).rejects.toThrow(
        'O usuário não possui vínculo OWNER ativo.',
      );
      expect(await db.manager.findOneByOrFail(User, { id: before.id })).toEqual(
        before,
      );
    },
  );

  it('does not create an account during recovery of an unknown user', async () => {
    await expect(
      resetOwnerPassword(db, '00000000-0000-4000-8000-000000000000'),
    ).rejects.toThrow('Usuário não encontrado.');
    expect(await counts()).toEqual([0, 0, 0]);
  });

  it.each([undefined, 'wrong-token'])(
    'rejects unauthorized setup (%s) without writing',
    async (supplied) => {
      const call = request(app.getHttpServer())
        .post('/v1/setup/owner')
        .send(dto);
      if (supplied !== undefined) call.set('X-Setup-Token', supplied);
      const response = await call.expect(401);
      expect(response.body.message).toBe('INVALID_SETUP_TOKEN');
      expect(await counts()).toEqual([0, 0, 0]);
    },
  );

  it.each([
    { ...dto, password: 'short' },
    { ...dto, unitName: '  ' },
    { ...dto, role: 'OWNER' },
    { ...dto, timezone: 'Invalid/Timezone' },
    { ...dto, closingTime: '25:00' },
    { ...dto, timezone: 'Invalid/Timezone' },
  ])('rejects invalid input without writing: %j', async (body) => {
    await setup(body).expect(400);
    expect(await counts()).toEqual([0, 0, 0]);
  });

  it('commits a normalized user, default unit and active OWNER, with a public response', async () => {
    const { body } = await setup().expect(201);
    expect(body).toEqual({
      user: {
        id: expect.any(String),
        name: 'Owner Test',
        username: 'owner.test',
        createdAt: expect.any(String),
        updatedAt: expect.any(String),
      },
      unit: {
        id: expect.any(String),
        name: 'Guarni Test',
        timezone: 'America/Sao_Paulo',
        closingTime: '03:00:00',
      },
      membership: {
        id: expect.any(String),
        userId: body.user.id,
        unitId: body.unit.id,
        role: 'OWNER',
        isActive: true,
      },
    });
    expect(await counts()).toEqual([1, 1, 1]);
    const user = await db.manager.findOneByOrFail(User, { id: body.user.id });
    expect(user.passwordHash).toMatch(/^\$argon2id\$/);
    expect(await argon2.verify(user.passwordHash, dto.password)).toBe(true);
    expect(
      await db.manager.findOneByOrFail(Membership, { id: body.membership.id }),
    ).toMatchObject(body.membership);
    expect(
      await db.manager.findOneByOrFail(Unit, { id: body.unit.id }),
    ).toMatchObject(body.unit);
    await request(app.getHttpServer())
      .post('/v1/auth/login')
      .send({ username: dto.username, password: dto.password })
      .expect(200);
  });

  it('preserves explicitly supplied timezone and closing time', async () => {
    const { body } = await setup({
      ...dto,
      timezone: 'UTC',
      closingTime: '05:30',
    }).expect(201);
    expect(body.unit).toMatchObject({
      timezone: 'UTC',
      closingTime: '05:30:00',
    });
    expect(
      await db.manager.findOneByOrFail(Unit, { id: body.unit.id }),
    ).toMatchObject({ timezone: 'UTC', closingTime: '05:30:00' });
  });

  it('rejects another setup without changing the first owner', async () => {
    const first = await setup().expect(201);
    const second = await setup({ ...dto, username: 'second.owner' }).expect(
      409,
    );
    expect(second.body.message).toBe('SETUP_ALREADY_COMPLETED');
    expect(await counts()).toEqual([1, 1, 1]);
    expect(
      await db.manager.findOneByOrFail(User, { id: first.body.user.id }),
    ).toMatchObject({ username: 'owner.test' });
  });

  it('blocks bootstrap based on an existing unit even without an active owner', async () => {
    await db.manager.save(db.manager.create(Unit, { name: 'Existing unit' }));
    const { body } = await setup().expect(409);
    expect(body.message).toBe('SETUP_ALREADY_COMPLETED');
    expect(await counts()).toEqual([0, 1, 0]);
  });

  it('rolls back User and Unit when saving Membership fails, then allows retry', async () => {
    let rowsInsideTransaction: number[] | undefined;
    // Inject a failure at the last write while using real PostgreSQL for all writes.
    const subscriber: EntitySubscriberInterface<Membership> = {
      listenTo: () => Membership,
      async beforeInsert(event) {
        rowsInsideTransaction = await Promise.all(
          [User, Unit].map((e) => event.manager.count(e)),
        );
        throw new Error('Simulated membership write failure');
      },
    };
    db.subscribers.push(subscriber);
    try {
      await setup().expect(500);
      expect(rowsInsideTransaction).toEqual([1, 1]);
      expect(await counts()).toEqual([0, 0, 0]);
    } finally {
      db.subscribers.splice(db.subscribers.indexOf(subscriber), 1);
    }
    await setup().expect(201);
    expect(await counts()).toEqual([1, 1, 1]);
  });

  it('serializes two competing HTTP requests and commits only one owner', async () => {
    const blocker = db.createQueryRunner();
    let pending: Promise<request.Response[]> | undefined;
    try {
      await blocker.connect();
      await blocker.startTransaction();
      await blocker.query('SELECT pg_advisory_xact_lock($1)', [SETUP_LOCK_KEY]);
      // Hold the real lock until both requests are waiting in PostgreSQL.
      pending = Promise.all(
        ['first.owner', 'second.owner'].map((username) =>
          setup({ ...dto, username })
            .timeout(10000)
            .then((response) => response),
        ),
      );
      // Attach a rejection handler immediately, including on a failed wait assertion.
      void pending.catch(() => undefined);
      await vi.waitFor(
        async () => {
          const [row] = await blocker.query(
            `SELECT count(*)::int AS waiting FROM pg_locks
           WHERE locktype = 'advisory' AND NOT granted AND classid = 0
             AND objid = $1 AND objsubid = 1
             AND database = (SELECT oid FROM pg_database WHERE datname = current_database())`,
            [SETUP_LOCK_KEY],
          );
          expect(row.waiting).toBe(2);
        },
        { timeout: 5000, interval: 25 },
      );
      await blocker.commitTransaction();
      const results = await pending;
      expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
      expect(results.find((r) => r.status === 409)?.body.message).toBe(
        'SETUP_ALREADY_COMPLETED',
      );
      expect(await counts()).toEqual([1, 1, 1]);
    } finally {
      if (blocker.isTransactionActive) await blocker.rollbackTransaction();
      await blocker.release();
      if (pending) await Promise.allSettled([pending]);
    }
  }, 15000);
});
