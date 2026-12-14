import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import type { LeadSpecialty } from '../../common/specialties';

export type UserRole = 'manager' | 'lead' | 'worker' | 'administrative';

@Entity({ name: 'users' })
export class UserEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'full_name', type: 'varchar', length: 120 })
  fullName: string;

  @Column({ type: 'varchar', length: 180, unique: true })
  email: string;

  @Column({
    name: 'password_hash',
    type: 'varchar',
    length: 255,
    nullable: true,
    select: false,
  })
  passwordHash?: string;

  @Column({
    type: 'enum',
    enum: ['manager', 'lead', 'worker', 'administrative'],
    enumName: 'user_role',
  })
  role: UserRole;

  @Column({
    name: 'specialty',
    type: 'varchar',
    length: 60,
    nullable: true,
  })
  specialty?: LeadSpecialty | null;

  @Column({
    name: 'specialties',
    type: 'varchar',
    length: 60,
    array: true,
    nullable: true,
  })
  specialties?: LeadSpecialty[] | null;

  @Column({
    name: 'class_subjects',
    type: 'varchar',
    array: true,
    nullable: true,
  })
  classSubjects?: string[] | null;

  @Column({ name: 'is_active', type: 'boolean', default: true })
  isActive: boolean;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}
