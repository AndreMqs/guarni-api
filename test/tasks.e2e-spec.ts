import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { DataSource, type EntitySubscriberInterface } from 'typeorm';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { setupApp } from '../src/app.setup.js';
import { BusinessEvent } from '../src/business-events/entities/business-event.entity.js';
import { ClockService } from '../src/clock/clock.service.js';
import { TaskEvidence } from '../src/evidence/entities/task-evidence.entity.js';
import { Membership } from '../src/memberships/entities/membership.entity.js';
import { OperationalDay } from '../src/operational-days/entities/operational-day.entity.js';
import { TaskExecution } from '../src/tasks/entities/task-execution.entity.js';
import { Task } from '../src/tasks/entities/task.entity.js';
import { Unit } from '../src/units/entities/unit.entity.js';
import { User } from '../src/users/entities/user.entity.js';

describe('POST /v1/units/:unitId/tasks', () => {
  let app: INestApplication<App>;
  let db: DataSource;
  let setupToken: string;
  let verifiedTestDatabase = false;
  const clock = { now: vi.fn(() => new Date('2026-09-19T15:00:00.000Z')) };

  const clean = async () => {
    if (!verifiedTestDatabase) return;
    await db.manager.deleteAll(TaskEvidence);
    await db.manager.deleteAll(TaskExecution);
    await db.manager.deleteAll(BusinessEvent);
    await db.manager.deleteAll(Task);
    await db.manager.deleteAll(OperationalDay);
    await db.manager.deleteAll(Membership);
    await db.manager.deleteAll(Unit);
    await db.manager.deleteAll(User);
  };

  beforeAll(async () => {
    const module = await Test.createTestingModule({ imports: [AppModule] })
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
    setupToken = app.get(ConfigService).getOrThrow<string>('SETUP_OWNER_TOKEN');
  });

  beforeEach(async () => {
    clock.now.mockReturnValue(new Date('2026-09-19T15:00:00.000Z'));
    await clean();
  });
  afterEach(clean);
  afterAll(async () => {
    if (app) await app.close();
  });

  const bootstrap = async () => {
    const setup = await request(app.getHttpServer())
      .post('/v1/setup/owner')
      .set('X-Setup-Token', setupToken)
      .send({
        name: 'Owner Test',
        username: 'owner.test',
        password: 'OwnerTestPassword123!',
        unitName: 'Guarni Test',
      })
      .expect(201);
    const login = await request(app.getHttpServer())
      .post('/v1/auth/login')
      .send({ username: 'owner.test', password: 'OwnerTestPassword123!' })
      .expect(200);

    return {
      unitId: setup.body.unit.id as string,
      membershipId: setup.body.membership.id as string,
      token: login.body.accessToken as string,
    };
  };

  const createTask = (params: {
    unitId: string;
    membershipId: string;
    token: string;
    body?: Record<string, unknown>;
  }) =>
    request(app.getHttpServer())
      .post(`/v1/units/${params.unitId}/tasks`)
      .set('Authorization', `Bearer ${params.token}`)
      .send({
        title: ' Conferir estoque ',
        executionDate: '2026-09-19',
        assigneeMembershipId: params.membershipId,
        isEvidenceRequired: false,
        isCommentEnabled: true,
        ...params.body,
      });

  it('creates an independent daily task with an append-only event', async () => {
    const { unitId, membershipId, token } = await bootstrap();

    const { body } = await createTask({ unitId, membershipId, token }).expect(
      201,
    );

    expect(body).toMatchObject({
      title: 'Conferir estoque',
      description: null,
      executionDate: '2026-09-19',
      status: 'PENDING',
      createdByMembershipId: membershipId,
      version: 1,
    });
    expect(
      await db.manager.findOneByOrFail(BusinessEvent, { taskId: body.id }),
    ).toMatchObject({
      category: 'TASKS',
      eventType: 'TASK_CREATED',
      actorMembershipId: membershipId,
      subjectType: 'TASK',
      subjectId: body.id,
      subjectTitleSnapshot: 'Conferir estoque',
      after: expect.objectContaining({ version: 1 }),
    });
  });

  it('allows creating an unassigned task', async () => {
    const { unitId, membershipId, token } = await bootstrap();

    const { body } = await createTask({
      unitId,
      membershipId,
      token,
      body: { assigneeMembershipId: undefined },
    }).expect(201);

    expect(body.assigneeMembershipId).toBeNull();
    expect(
      await db.manager.findOneByOrFail(Task, { id: body.id as string }),
    ).toMatchObject({ assigneeMembershipId: null });
  });

  it('rejects employees and past days', async () => {
    const { unitId, membershipId, token } = await bootstrap();
    await db.manager.update(
      Membership,
      { id: membershipId },
      { role: 'EMPLOYEE' },
    );
    await createTask({ unitId, membershipId, token }).expect(403);

    await db.manager.update(
      Membership,
      { id: membershipId },
      { role: 'OWNER' },
    );
    await createTask({
      unitId,
      membershipId,
      token,
      body: { executionDate: '2026-09-18' },
    })
      .expect(409)
      .expect(({ body }) =>
        expect(body.message).toBe('OPERATIONAL_DAY_CLOSED'),
      );
    await createTask({
      unitId,
      membershipId,
      token,
      body: { executionDate: '2026-02-31' },
    }).expect(400);
  });

  it('lists, details, updates, copies and returns the task timeline', async () => {
    const { unitId, membershipId, token } = await bootstrap();
    const created = await createTask({
      unitId,
      membershipId,
      token,
      body: { title: 'Estoque de bebidas' },
    }).expect(201);
    const taskId = created.body.id as string;

    await request(app.getHttpServer())
      .get(`/v1/units/${unitId}/tasks`)
      .set('Authorization', `Bearer ${token}`)
      .query({ month: '2026-09', period: 'today', search: 'bebidas' })
      .expect(200)
      .expect(({ body }) => expect(body).toHaveLength(1));
    await request(app.getHttpServer())
      .get(`/v1/units/${unitId}/tasks/by-date`)
      .set('Authorization', `Bearer ${token}`)
      .query({ date: '2026-09-19' })
      .expect(200)
      .expect(({ body }) => expect(body[0].id).toBe(taskId));
    await request(app.getHttpServer())
      .get(`/v1/units/${unitId}/tasks/${taskId}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200)
      .expect(({ body }) => {
        expect(body.permissions.canEdit).toBe(true);
      });
    clock.now.mockReturnValue(new Date('2026-09-19T15:01:00.000Z'));
    const updated = await request(app.getHttpServer())
      .patch(`/v1/units/${unitId}/tasks/${taskId}`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        title: 'Estoque de bebidas revisado',
        description: 'Conferir os itens refrigerados.',
        isEvidenceRequired: true,
        expectedVersion: 1,
      })
      .expect(200);
    expect(updated.body).toMatchObject({
      title: 'Estoque de bebidas revisado',
      description: 'Conferir os itens refrigerados.',
      version: 2,
    });
    await request(app.getHttpServer())
      .patch(`/v1/units/${unitId}/tasks/${taskId}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ isEvidenceRequired: false, expectedVersion: 1 })
      .expect(409);
    const copied = await request(app.getHttpServer())
      .post(`/v1/units/${unitId}/tasks/${taskId}/copies`)
      .set('Authorization', `Bearer ${token}`)
      .send({ executionDate: '2026-09-20' })
      .expect(201);
    expect(copied.body).toMatchObject({
      title: 'Estoque de bebidas revisado',
      description: 'Conferir os itens refrigerados.',
      executionDate: '2026-09-20',
      isEvidenceRequired: true,
      isCommentEnabled: true,
      assigneeMembershipId: null,
      version: 1,
    });
    await request(app.getHttpServer())
      .post(`/v1/units/${unitId}/tasks/${taskId}/copies`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        executionDate: '2026-09-21',
        assigneeMembershipId: membershipId,
      })
      .expect(201)
      .expect(({ body }) =>
        expect(body.assigneeMembershipId).toBe(membershipId),
      );
    await request(app.getHttpServer())
      .get(`/v1/units/${unitId}/tasks/${taskId}/events`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200)
      .expect(({ body }) =>
        expect(
          body.map((event: { eventType: string }) => event.eventType),
        ).toEqual(['TASK_CREATED', 'TASK_UPDATED']),
      );
  });

  it('rolls back the task when its business event fails', async () => {
    const { unitId, membershipId, token } = await bootstrap();
    const subscriber: EntitySubscriberInterface<BusinessEvent> = {
      listenTo: () => BusinessEvent,
      beforeInsert: () => {
        throw new Error('Simulated task event failure');
      },
    };
    db.subscribers.push(subscriber);
    try {
      await createTask({ unitId, membershipId, token }).expect(500);
    } finally {
      db.subscribers.splice(db.subscribers.indexOf(subscriber), 1);
    }

    expect(await db.manager.countBy(Task, { unitId })).toBe(0);
    expect(await db.manager.countBy(BusinessEvent, { unitId })).toBe(0);
  });
});
