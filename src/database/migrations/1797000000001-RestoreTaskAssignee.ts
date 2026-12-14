import { MigrationInterface, QueryRunner } from 'typeorm';

export class RestoreTaskAssignee1797000000001 implements MigrationInterface {
  name = 'RestoreTaskAssignee1797000000001';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "tasks" ADD "assigneeMembershipId" uuid`,
    );
    await queryRunner.query(
      `UPDATE "tasks" SET "assigneeMembershipId" = "createdByMembershipId"`,
    );
    await queryRunner.query(
      `ALTER TABLE "tasks" ALTER COLUMN "assigneeMembershipId" SET NOT NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE "tasks" ADD CONSTRAINT "FK_tasks_assignee_membership" FOREIGN KEY ("assigneeMembershipId") REFERENCES "memberships"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_tasks_unit_assignee_execution_date" ON "tasks" ("unitId", "assigneeMembershipId", "executionDate")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX "IDX_tasks_unit_assignee_execution_date"`,
    );
    await queryRunner.query(
      `ALTER TABLE "tasks" DROP CONSTRAINT "FK_tasks_assignee_membership"`,
    );
    await queryRunner.query(
      `ALTER TABLE "tasks" DROP COLUMN "assigneeMembershipId"`,
    );
  }
}
