import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { AcademicReservationsModule } from './academic-reservations/academic-reservations.module';
import { AuthModule } from './auth/auth.module';
import { UsersModule } from './users/users.module';
import { ProjectsModule } from './projects/projects.module';
import { TasksModule } from './tasks/tasks.module';
import { TaskUpdatesModule } from './task-updates/task-updates.module';
import { ImportsModule } from './imports/imports.module';
import { DashboardModule } from './dashboard/dashboard.module';
import { ReportsModule } from './reports/reports.module';
import { NotificationsModule } from './notifications/notifications.module';
import { AuditLogsModule } from './audit-logs/audit-logs.module';
import { TeamsModule } from './teams/teams.module';
import { UserEntity } from './database/entities/user.entity';
import { AcademicResourceEntity } from './database/entities/academic-resource.entity';
import { AcademicResourceReservationEntity } from './database/entities/academic-resource-reservation.entity';
import { AcademicPrintRequestEntity } from './database/entities/academic-print-request.entity';
import { ProjectEntity } from './database/entities/project.entity';
import { TaskEntity } from './database/entities/task.entity';
import { TaskUpdateEntity } from './database/entities/task-update.entity';
import { ExcelImportEntity } from './database/entities/excel-import.entity';
import { ExcelImportErrorEntity } from './database/entities/excel-import-error.entity';
import { NotificationEntity } from './database/entities/notification.entity';
import { AuditLogEntity } from './database/entities/audit-log.entity';
import { TeamEntity } from './database/entities/team.entity';
import { TeamMemberEntity } from './database/entities/team-member.entity';
import { TeacherAvailabilityModule } from './teacher-availability/teacher-availability.module';
import { ClassScheduleProfileEntity } from './database/entities/class-schedule-profile.entity';
import { ClassPlanningModule } from './class-planning/class-planning.module';
import { ClassCourseEntity } from './database/entities/class-course.entity';
import { ClassCourseSubjectEntity } from './database/entities/class-course-subject.entity';
import { ClassSessionEntity } from './database/entities/class-session.entity';
import { SpecialtyEntity } from './database/entities/specialty.entity';
import { SpecialtiesModule } from './specialties/specialties.module';
import { TimeExtensionsModule } from './time-extensions/time-extensions.module';
import { TimeExtensionRequestEntity } from './database/entities/time-extension-request.entity';
import { WorkPlanEntity } from './database/entities/work-plan.entity';
import { WorkPlanColumnEntity } from './database/entities/work-plan-column.entity';
import { WorkPlanSectionEntity } from './database/entities/work-plan-section.entity';
import { WorkPlanRowEntity } from './database/entities/work-plan-row.entity';
import { WorkPlanCellEntity } from './database/entities/work-plan-cell.entity';
import { WorkPlansModule } from './work-plans/work-plans.module';
import { MessageConversationEntity } from './database/entities/message-conversation.entity';
import { MessageConversationParticipantEntity } from './database/entities/message-conversation-participant.entity';
import { MessageEntity } from './database/entities/message.entity';
import { MessagingModule } from './messaging/messaging.module';
import { TaskEvaluationEntity } from './database/entities/task-evaluation.entity';
import { SemesterActivityWeightEntity } from './database/entities/semester-activity-weight.entity';
import { SurveyResponseEntity } from './database/entities/survey-response.entity';
import { EvaluationCardNoteEntity } from './database/entities/evaluation-card-note.entity';
import { EvaluationCardsModule } from './evaluation-cards/evaluation-cards.module';
import { MaterialGroupEntity } from './database/entities/material-group.entity';
import { MaterialItemEntity } from './database/entities/material-item.entity';
import { MaterialAssignmentEntity } from './database/entities/material-assignment.entity';
import { MaterialKitItemEntity } from './database/entities/material-kit-item.entity';
import { MaterialScheduleEntryEntity } from './database/entities/material-schedule-entry.entity';
import { MaterialNoteEntity } from './database/entities/material-note.entity';
import { MaterialCourseStartEntity } from './database/entities/material-course-start.entity';
import { MaterialSupplyEntity } from './database/entities/material-supply.entity';
import { MaterialSupplyMovementEntity } from './database/entities/material-supply-movement.entity';
import { MaterialPlanningModule }from './material-planning/material-planning.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => {
        const databaseUrl = configService.get<string>('DATABASE_URL');

        const pgHost = configService.get<string>('PGHOST');
        const pgPort = configService.get<string>('PGPORT');
        const pgDatabase = configService.get<string>('PGDATABASE');
        const pgUser = configService.get<string>('PGUSER');
        const pgPassword = configService.get<string>('PGPASSWORD');

        const fallbackUrl =
          pgHost && pgPort && pgDatabase && pgUser && pgPassword
            ? `postgres://${encodeURIComponent(pgUser)}:${encodeURIComponent(pgPassword)}@${pgHost}:${pgPort}/${pgDatabase}?sslmode=require`
            : undefined;

        const url = databaseUrl ?? fallbackUrl;

        if (!url) {
          throw new Error(
            'Missing database configuration. Set DATABASE_URL or PGHOST/PGPORT/PGDATABASE/PGUSER/PGPASSWORD.',
          );
        }

        return {
          type: 'postgres',
          url,
          autoLoadEntities: false,
          entities: [
            UserEntity,
            AcademicResourceEntity,
            AcademicResourceReservationEntity,
            AcademicPrintRequestEntity,
            ProjectEntity,
            TaskEntity,
            TaskUpdateEntity,
            ExcelImportEntity,
            ExcelImportErrorEntity,
            NotificationEntity,
            AuditLogEntity,
            TeamEntity,
            TeamMemberEntity,
            ClassScheduleProfileEntity,
            ClassCourseEntity,
            ClassCourseSubjectEntity,
            ClassSessionEntity,
            SpecialtyEntity,
            TimeExtensionRequestEntity,
            WorkPlanEntity,
            WorkPlanColumnEntity,
            WorkPlanSectionEntity,
            WorkPlanRowEntity,
            WorkPlanCellEntity,
            MessageConversationEntity,
            MessageConversationParticipantEntity,
            MessageEntity,
            TaskEvaluationEntity,
            SemesterActivityWeightEntity,
            SurveyResponseEntity,
            EvaluationCardNoteEntity,
            MaterialGroupEntity,
            MaterialItemEntity,
            MaterialAssignmentEntity,
            MaterialKitItemEntity,
            MaterialScheduleEntryEntity,
            MaterialNoteEntity,
            MaterialCourseStartEntity,
            MaterialSupplyEntity,
            MaterialSupplyMovementEntity,
          ],
          synchronize: false,
        };
      },
    }),
    AuthModule,
    AcademicReservationsModule,
    UsersModule,
    ProjectsModule,
    TasksModule,
    TaskUpdatesModule,
    ImportsModule,
    DashboardModule,
    ReportsModule,
    NotificationsModule,
    AuditLogsModule,
    TeamsModule,
    TeacherAvailabilityModule,
    ClassPlanningModule,
    SpecialtiesModule,
    TimeExtensionsModule,
    WorkPlansModule,
    MessagingModule,
    EvaluationCardsModule,
    MaterialPlanningModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
