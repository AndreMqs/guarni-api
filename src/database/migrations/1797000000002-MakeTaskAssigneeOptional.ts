import { MigrationInterface, QueryRunner } from 'typeorm';

export class MakeTaskAssigneeOptional1797000000002 implements MigrationInterface {
  name = 'MakeTaskAssigneeOptional1797000000002';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "tasks" ALTER COLUMN "assigneeMembershipId" DROP NOT NULL`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `UPDATE "tasks" SET "assigneeMembershipId" = "createdByMembershipId" WHERE "assigneeMembershipId" IS NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE "tasks" ALTER COLUMN "assigneeMembershipId" SET NOT NULL`,
    );
  }
}
