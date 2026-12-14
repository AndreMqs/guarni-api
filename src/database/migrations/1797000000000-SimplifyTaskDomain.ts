import { MigrationInterface, QueryRunner } from 'typeorm';

export class SimplifyTaskDomain1797000000000 implements MigrationInterface {
  name = 'SimplifyTaskDomain1797000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX "IDX_tasks_unit_assignee_execution_date"`,
    );
    await queryRunner.query(
      `ALTER TABLE "tasks" DROP CONSTRAINT "FK_tasks_assignee_membership"`,
    );
    await queryRunner.query(
      `ALTER TABLE "tasks" DROP CONSTRAINT "FK_tasks_source_task"`,
    );
    await queryRunner.query(
      `ALTER TABLE "tasks" DROP CONSTRAINT "CK_tasks_assignment_consistency"`,
    );
    await queryRunner.query(
      `ALTER TABLE "tasks" DROP CONSTRAINT "CK_tasks_assignment_type"`,
    );
    await queryRunner.query(
      `ALTER TABLE "tasks" DROP COLUMN "assigneeMembershipId"`,
    );
    await queryRunner.query(`ALTER TABLE "tasks" DROP COLUMN "assignmentType"`);
    await queryRunner.query(`ALTER TABLE "tasks" DROP COLUMN "dueTime"`);
    await queryRunner.query(`ALTER TABLE "tasks" DROP COLUMN "dueAt"`);
    await queryRunner.query(`ALTER TABLE "tasks" DROP COLUMN "sourceTaskId"`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "tasks" ADD "assignmentType" character varying(20) NOT NULL DEFAULT 'GENERAL'`,
    );
    await queryRunner.query(
      `ALTER TABLE "tasks" ADD "assigneeMembershipId" uuid`,
    );
    await queryRunner.query(
      `ALTER TABLE "tasks" ADD "dueTime" TIME NOT NULL DEFAULT '03:00'`,
    );
    await queryRunner.query(
      `ALTER TABLE "tasks" ADD "dueAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()`,
    );
    await queryRunner.query(`ALTER TABLE "tasks" ADD "sourceTaskId" uuid`);
    await queryRunner.query(
      `ALTER TABLE "tasks" ADD CONSTRAINT "CK_tasks_assignment_type" CHECK ("assignmentType" IN ('GENERAL', 'PERSONAL'))`,
    );
    await queryRunner.query(
      `ALTER TABLE "tasks" ADD CONSTRAINT "CK_tasks_assignment_consistency" CHECK (("assignmentType" = 'GENERAL' AND "assigneeMembershipId" IS NULL) OR ("assignmentType" = 'PERSONAL' AND "assigneeMembershipId" IS NOT NULL))`,
    );
    await queryRunner.query(
      `ALTER TABLE "tasks" ADD CONSTRAINT "FK_tasks_assignee_membership" FOREIGN KEY ("assigneeMembershipId") REFERENCES "memberships"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "tasks" ADD CONSTRAINT "FK_tasks_source_task" FOREIGN KEY ("sourceTaskId") REFERENCES "tasks"("id") ON DELETE SET NULL ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_tasks_unit_assignee_execution_date" ON "tasks" ("unitId", "assigneeMembershipId", "executionDate")`,
    );
  }
}
