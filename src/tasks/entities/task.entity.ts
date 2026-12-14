import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { Membership } from '../../memberships/entities/membership.entity.js';
import { Unit } from '../../units/entities/unit.entity.js';
import {
  taskAssigneeForeignKeyConstraint,
  taskCreatorForeignKeyConstraint,
  taskFieldLimits,
  tasksPrimaryKeyConstraint,
  taskStatusCheckConstraint,
  taskStatuses,
  taskUnitForeignKeyConstraint,
  type TaskStatus,
} from '../tasks.constants.js';

@Entity('tasks')
@Check(
  taskStatusCheckConstraint,
  `"status" IN ('${taskStatuses.pending}', '${taskStatuses.done}', '${taskStatuses.notDone}')`,
)
export class Task {
  @PrimaryGeneratedColumn('uuid', {
    primaryKeyConstraintName: tasksPrimaryKeyConstraint,
  })
  id!: string;

  @Column({ type: 'uuid' })
  unitId!: string;

  @ManyToOne(() => Unit, { onDelete: 'RESTRICT' })
  @JoinColumn({
    name: 'unitId',
    foreignKeyConstraintName: taskUnitForeignKeyConstraint,
  })
  unit!: Unit;

  @Column({ type: 'date' })
  executionDate!: string;

  @Column({ type: 'varchar', length: taskFieldLimits.title.maxLength })
  title!: string;

  @Column({ type: 'text', nullable: true })
  description!: string | null;

  @Column({ type: 'uuid', nullable: true })
  assigneeMembershipId!: string | null;

  @ManyToOne(() => Membership, { nullable: true, onDelete: 'RESTRICT' })
  @JoinColumn({
    name: 'assigneeMembershipId',
    foreignKeyConstraintName: taskAssigneeForeignKeyConstraint,
  })
  assigneeMembership!: Membership | null;

  @Column({ type: 'boolean' })
  isEvidenceRequired!: boolean;

  @Column({ type: 'boolean' })
  isCommentEnabled!: boolean;

  @Column({ type: 'varchar', length: 20, default: taskStatuses.pending })
  status!: TaskStatus;

  @Column({ type: 'uuid' })
  createdByMembershipId!: string;

  @ManyToOne(() => Membership, { onDelete: 'RESTRICT' })
  @JoinColumn({
    name: 'createdByMembershipId',
    foreignKeyConstraintName: taskCreatorForeignKeyConstraint,
  })
  createdByMembership!: Membership;

  @Column({ type: 'int', default: 1 })
  version!: number;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt!: Date;
}
