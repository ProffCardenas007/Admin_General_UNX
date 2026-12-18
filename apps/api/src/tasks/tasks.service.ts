import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'crypto';
import { InjectRepository } from '@nestjs/typeorm';
import {
  EntityManager,
  In,
  IsNull,
  Not,
  QueryFailedError,
  Repository,
} from 'typeorm';
import { TaskEntity } from '../database/entities/task.entity';
import { NotificationEntity } from '../database/entities/notification.entity';
import { ProjectEntity } from '../database/entities/project.entity';
import { TaskUpdateEntity } from '../database/entities/task-update.entity';
import { UserEntity } from '../database/entities/user.entity';
import { AuditLogEntity } from '../database/entities/audit-log.entity';
import { TeamEntity } from '../database/entities/team.entity';
import { TeamMemberEntity } from '../database/entities/team-member.entity';
import { CreateTaskDto } from './dto/create-task.dto';
import { CreateTaskChainDto } from './dto/create-task-chain.dto';
import { UpdateTaskDto } from './dto/update-task.dto';
import { MarkTaskNotCompletedDto } from './dto/mark-task-not-completed.dto';
import { ReviewTaskDto, SelfReportTaskDto } from './dto/self-report-task.dto';
import { ProjectScope, normalizeLeadSpecialties } from '../common/specialties';
import { todayKey } from '../common/dates';
import { TimeExtensionsService } from '../time-extensions/time-extensions.service';
import { SpecialtyEntity } from '../database/entities/specialty.entity';
import { canAccessTaskAcademy, inferTaskAcademy } from '../common/task-academy';

@Injectable()
export class TasksService {
  private readonly logger = new Logger(TasksService.name);

  constructor(
    @InjectRepository(TaskEntity)
    private readonly tasksRepository: Repository<TaskEntity>,
    @InjectRepository(ProjectEntity)
    private readonly projectsRepository: Repository<ProjectEntity>,
    @InjectRepository(NotificationEntity)
    private readonly notificationsRepository: Repository<NotificationEntity>,
    @InjectRepository(TaskUpdateEntity)
    private readonly taskUpdatesRepository: Repository<TaskUpdateEntity>,
    @InjectRepository(UserEntity)
    private readonly usersRepository: Repository<UserEntity>,
    @InjectRepository(AuditLogEntity)
    private readonly auditLogsRepository: Repository<AuditLogEntity>,
    @InjectRepository(TeamEntity)
    private readonly teamsRepository: Repository<TeamEntity>,
    @InjectRepository(TeamMemberEntity)
    private readonly teamMembersRepository: Repository<TeamMemberEntity>,
    @InjectRepository(SpecialtyEntity)
    private readonly specialtiesRepository: Repository<SpecialtyEntity>,
    private readonly timeExtensionsService: TimeExtensionsService,
  ) {}

  private administrativeFortnight(actorId: string, date = todayKey()) {
    const [year, month, dayText] = date.split('-');
    const day = Number(dayText);
    const secondHalf = day > 15;
    const endDay = secondHalf
      ? new Date(Number(year), Number(month), 0).getDate()
      : 15;
    const half = secondHalf ? 'Q2' : 'Q1';

    return {
      code: `ADM-${year}${month}-${half}-${actorId.replaceAll('-', '')}`,
      title: `Administración · ${secondHalf ? '2.a' : '1.a'} quincena de ${month}/${year}`,
      dueDate: `${year}-${month}-${String(endDay).padStart(2, '0')}`,
    };
  }

  private async assertAdministrativeSpecialty(
    scope: ProjectScope,
    actor: {
      id: string;
      role: 'manager' | 'lead' | 'worker';
      specialty?: ProjectScope | null;
      specialties?: ProjectScope[] | null;
    },
  ) {
    if (actor.role !== 'lead') {
      throw new ForbiddenException(
        'El cronómetro administrativo es exclusivo para líderes',
      );
    }

    const leadSpecialties = await this.resolveLeadSpecialties(actor);
    if (!leadSpecialties.includes(scope)) {
      throw new ForbiddenException(
        'Solo puedes registrar tiempo en tus academias asignadas',
      );
    }

    const specialty = await this.specialtiesRepository.findOne({
      where: { code: scope, isActive: true },
    });
    if (!specialty) {
      throw new BadRequestException(
        'La especialidad no existe o está inactiva',
      );
    }
    return specialty;
  }

  private async findOrCreateAdministrativeProject(
    scope: ProjectScope,
    specialtyName: string,
    actorId: string,
  ) {
    const name = `Administración - ${specialtyName}`;
    const existing = await this.projectsRepository.findOne({
      where: { name, scope, status: Not('done') },
    });
    if (existing) {
      if (existing.status !== 'active') {
        existing.status = 'active';
        return this.projectsRepository.save(existing);
      }
      return existing;
    }

    try {
      return await this.projectsRepository.save(
        this.projectsRepository.create({
          code: `ADM-${scope}`.slice(0, 40),
          name,
          scope,
          status: 'active',
          createdBy: actorId,
        }),
      );
    } catch (error) {
      if (
        error instanceof QueryFailedError &&
        (error as QueryFailedError & { code?: string }).code === '23505'
      ) {
        const concurrentProject = await this.projectsRepository.findOne({
          where: { name, scope, status: Not('done') },
        });
        if (concurrentProject) {
          return concurrentProject;
        }
      }
      throw error;
    }
  }

  private async findAdministrativeTask(
    scope: ProjectScope,
    actor: {
      id: string;
      role: 'manager' | 'lead' | 'worker';
      specialty?: ProjectScope | null;
      specialties?: ProjectScope[] | null;
    },
  ) {
    const specialty = await this.assertAdministrativeSpecialty(scope, actor);
    const project = await this.findOrCreateAdministrativeProject(
      scope,
      specialty.name,
      actor.id,
    );
    const period = this.administrativeFortnight(actor.id);
    const task = await this.tasksRepository.findOne({
      where: { projectId: project.id, code: period.code },
    });
    return { project, period, task };
  }

  async listAdministrativeTimers(actor: {
    id: string;
    role: 'manager' | 'lead' | 'worker';
    specialty?: ProjectScope | null;
    specialties?: ProjectScope[] | null;
  }) {
    if (actor.role !== 'lead') {
      throw new ForbiddenException(
        'El cronómetro administrativo es exclusivo para líderes',
      );
    }
    const scopes = await this.resolveLeadSpecialties(actor);
    const period = this.administrativeFortnight(actor.id);
    const projects = await this.projectsRepository.find({
      where: scopes.map((scope) => ({
        scope,
        status: 'active' as const,
      })),
    });
    const projectByScope = new Map(
      projects
        .filter((project) => project.name.startsWith('Administración - '))
        .map((project) => [project.scope, project]),
    );
    const tasks = projects.length
      ? await this.tasksRepository.find({
          where: projects.map((project) => ({
            projectId: project.id,
            assigneeId: actor.id,
            code: period.code,
          })),
        })
      : [];
    const taskByProject = new Map(tasks.map((task) => [task.projectId, task]));

    return scopes.map((scope) => {
      const project = projectByScope.get(scope);
      return {
        scope,
        projectId: project?.id ?? null,
        task: project ? (taskByProject.get(project.id) ?? null) : null,
        dueDate: period.dueDate,
      };
    });
  }

  async startAdministrativeTimer(
    scope: ProjectScope,
    actor: {
      id: string;
      role: 'manager' | 'lead' | 'worker';
      specialty?: ProjectScope | null;
      specialties?: ProjectScope[] | null;
    },
  ) {
    const {
      project,
      period,
      task: existingTask,
    } = await this.findAdministrativeTask(scope, actor);
    let task = existingTask;

    if (!task) {
      try {
        task = await this.tasksRepository.save(
          this.tasksRepository.create({
            projectId: project.id,
            code: period.code,
            activityType: 'administrativo',
            title: period.title,
            description: `Tiempo de organización y planeación administrativa de ${project.name}.`,
            assigneeId: actor.id,
            createdBy: actor.id,
            status: 'paused',
            priority: 'medium',
            dueDate: period.dueDate,
            estimatedHours: '0',
            activeSeconds: 0,
          }),
        );
      } catch (error) {
        if (!this.isTaskCodeConflict(error)) {
          throw error;
        }
        task = await this.tasksRepository.findOne({
          where: { projectId: project.id, code: period.code },
        });
        if (!task) {
          throw error;
        }
      }
    }

    if (task.status === 'doing' && task.timerStartedAt) {
      return task;
    }
    return this.update(task.id, { status: 'doing' }, actor);
  }

  async pauseAdministrativeTimer(
    scope: ProjectScope,
    actor: {
      id: string;
      role: 'manager' | 'lead' | 'worker';
      specialty?: ProjectScope | null;
      specialties?: ProjectScope[] | null;
    },
  ) {
    const { task } = await this.findAdministrativeTask(scope, actor);
    if (!task) {
      throw new NotFoundException(
        'No hay una tarea administrativa para esta quincena',
      );
    }
    if (task.assigneeId !== actor.id) {
      throw new ForbiddenException(
        'La tarea administrativa pertenece a otro líder',
      );
    }
    if (task.status !== 'doing') {
      return task;
    }
    return this.update(task.id, { status: 'paused' }, actor);
  }

  private async recordManagerAudit(input: {
    actorId: string;
    action: string;
    entityType: string;
    entityId: string;
    entityLabel: string;
    changes: Record<string, { before: unknown; after: unknown }>;
  }) {
    const actor = await this.usersRepository.findOne({
      where: { id: input.actorId },
    });

    const log = this.auditLogsRepository.create({
      actorId: input.actorId,
      actorRole: 'manager',
      actorEmail: actor?.email,
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId,
      entityLabel: input.entityLabel.slice(0, 220),
      changesJson: input.changes,
    });

    try {
      await this.auditLogsRepository.save(log);
    } catch (error) {
      this.logger.warn(
        `Audit log skipped for task action ${input.action} on ${input.entityId}`,
      );
    }
  }

  private elapsedTimerSeconds(task: TaskEntity) {
    if (!task.timerStartedAt) {
      return 0;
    }

    return Math.max(
      0,
      Math.round((Date.now() - task.timerStartedAt.getTime()) / 1000),
    );
  }

  /**
   * Credits time measured by the task timer to the daily hours ledger
   * (task_updates), so dashboard and reports share one source of real hours.
   */
  private async recordTimerSeconds(
    taskId: string,
    userId: string | null | undefined,
    seconds: number,
    updatesRepository: Repository<TaskUpdateEntity> = this
      .taskUpdatesRepository,
  ) {
    if (!userId || seconds <= 0) {
      return;
    }

    const updateDate = todayKey();
    const existing = await updatesRepository.findOne({
      where: { taskId, userId, updateDate },
    });

    if (existing) {
      existing.timerSeconds = (existing.timerSeconds ?? 0) + seconds;
      await updatesRepository.save(existing);
      return;
    }

    const latest = await updatesRepository.findOne({
      where: { taskId, userId },
      order: { updateDate: 'DESC', createdAt: 'DESC' },
    });

    await updatesRepository.save(
      updatesRepository.create({
        taskId,
        userId,
        updateDate,
        workedHours: '0',
        timerSeconds: seconds,
        progressPercent: latest?.progressPercent ?? '0',
      }),
    );
  }

  /**
   * Tells each assignee about tasks given to them by someone else. Self-assigned
   * tasks do not notify. Runs on the caller's repository so it can share a
   * transaction with the task writes.
   */
  private async notifyAssignees(
    tasks: TaskEntity[],
    actorId: string,
    notificationsRepository: Repository<NotificationEntity> = this
      .notificationsRepository,
    kind: 'assigned' | 'reassigned' = 'assigned',
  ) {
    const recipients = tasks.filter(
      (task) => task.assigneeId && task.assigneeId !== actorId,
    );
    if (recipients.length === 0) {
      return;
    }

    await notificationsRepository.save(
      recipients.map((task) =>
        notificationsRepository.create({
          userId: task.assigneeId as string,
          taskId: task.id,
          title:
            kind === 'assigned' ? 'Nueva tarea asignada' : 'Tarea reasignada',
          message:
            `${kind === 'assigned' ? 'Se te asigno' : 'Se te reasigno'} ${task.code} - ${task.title}.` +
            (task.dueDate ? ` Vence ${task.dueDate}.` : ''),
          isRead: false,
        }),
      ),
    );
  }

  private async hasLoggedTime(task: TaskEntity) {
    if ((task.activeSeconds ?? 0) > 0 || task.timerStartedAt) {
      return true;
    }

    const loggedRows = await this.taskUpdatesRepository
      .createQueryBuilder('update')
      .where('update.task_id = :taskId', { taskId: task.id })
      .andWhere('(update.worked_hours > 0 OR update.timer_seconds > 0)')
      .getCount();
    return loggedRows > 0;
  }

  private async resolveLeadSpecialties(actor: {
    id: string;
    role: 'manager' | 'lead' | 'worker';
    specialty?: ProjectScope | null;
    specialties?: ProjectScope[] | null;
  }) {
    if (actor.role !== 'lead') {
      return [];
    }

    const actorSpecialties = normalizeLeadSpecialties(
      actor.specialties ?? actor.specialty,
    );
    if (actorSpecialties.length > 0) {
      return actorSpecialties;
    }

    const user = await this.usersRepository.findOne({
      where: { id: actor.id },
    });
    return normalizeLeadSpecialties(user?.specialties ?? user?.specialty);
  }

  async findAll(
    filters: {
      projectId?: string;
      assigneeId?: string;
      status?: string;
      priority?: string;
      scope?: string;
    },
    actor: {
      id: string;
      role: 'manager' | 'lead' | 'worker';
      specialty?: ProjectScope | null;
      specialties?: ProjectScope[] | null;
    },
  ) {
    const qb = this.tasksRepository.createQueryBuilder('task');
    const leadSpecialties = await this.resolveLeadSpecialties(actor);

    if (filters.projectId) {
      qb.andWhere('task.project_id = :projectId', {
        projectId: filters.projectId,
      });
    }

    if (actor.role === 'worker') {
      qb.andWhere(
        '(task.assignee_id = :assigneeId OR task.assignee_id IS NULL)',
        { assigneeId: actor.id },
      );
    } else if (actor.role === 'lead') {
      const leadScope = filters.scope === 'assigned' ? 'assigned' : 'my';
      if (leadScope === 'assigned') {
        qb.innerJoin(
          ProjectEntity,
          'project_scope',
          'project_scope.id = task.project_id',
        );
        if (leadSpecialties.length === 0) {
          throw new ForbiddenException('Lead specialty is required');
        }

        qb.andWhere('project_scope.scope IN (:...scopes)', {
          scopes: leadSpecialties,
        });
        qb.andWhere(
          '(task.assignee_id != :actorId OR task.assignee_id IS NULL)',
          { actorId: actor.id },
        );
      } else {
        qb.andWhere(
          '(task.assignee_id = :assigneeId OR task.assignee_id IS NULL)',
          { assigneeId: actor.id },
        );
      }
    } else if (filters.assigneeId) {
      qb.andWhere('task.assignee_id = :assigneeId', {
        assigneeId: filters.assigneeId,
      });
    }
    if (filters.status) {
      qb.andWhere('task.status = :status', { status: filters.status });
    }
    if (filters.priority) {
      qb.andWhere('task.priority = :priority', { priority: filters.priority });
    }

    // Keep future chain steps hidden from every role until activation.
    qb.andWhere(
      '(task.chain_id IS NULL OR task.status <> :hiddenChainStatus)',
      {
        hiddenChainStatus: 'blocked',
      },
    );

    qb.orderBy('task.created_at', 'DESC');
    return qb.getMany();
  }

  async findAvailable(actor: { id: string; role: 'lead' | 'worker' }) {
    const tasks = await this.tasksRepository.find({
      where: { assigneeId: IsNull(), status: 'todo' },
      order: { title: 'ASC' },
    });
    if (tasks.length === 0) {
      return [];
    }

    const projectIds = [...new Set(tasks.map((task) => task.projectId))];
    const [user, projects] = await Promise.all([
      this.usersRepository.findOne({
        where: { id: actor.id },
        select: ['id', 'classSubjects'],
      }),
      this.projectsRepository.find({
        where: { id: In(projectIds) },
      }),
    ]);
    if (!user) {
      throw new NotFoundException('User not found');
    }

    const projectsById = new Map(
      projects.map((project) => [project.id, project]),
    );
    return tasks.filter((task) =>
      canAccessTaskAcademy(
        user.classSubjects,
        inferTaskAcademy(projectsById.get(task.projectId)),
      ),
    );
  }

  /**
   * Carga de trabajo de todo el equipo en un periodo. A diferencia de findAll,
   * no depende de quién consulta ni de quién asignó la tarea: gerencia y todos
   * los líderes deben ver las mismas horas de cada persona.
   */
  async findFortnightLoad(from?: string, to?: string) {
    const dayPattern = /^\d{4}-\d{2}-\d{2}$/;
    if (!from || !to || !dayPattern.test(from) || !dayPattern.test(to)) {
      throw new BadRequestException('from y to deben tener formato YYYY-MM-DD');
    }

    return (
      this.tasksRepository
        .createQueryBuilder('task')
        .leftJoin(ProjectEntity, 'project', 'project.id = task.project_id')
        .select('task.id', 'id')
        .addSelect('task.project_id', 'projectId')
        .addSelect('project.name', 'projectName')
        .addSelect('task.assignee_id', 'assigneeId')
        .addSelect('task.title', 'title')
        .addSelect('task.activity_type', 'activityType')
        .addSelect('task.status', 'status')
        .addSelect('task.completion_outcome', 'completionOutcome')
        .addSelect('task.estimated_hours', 'estimatedHours')
        // Sin fecha de vencimiento cuenta por su alta, igual que en el reporte.
        .addSelect(
          "to_char(COALESCE(task.due_date, (task.created_at AT TIME ZONE 'America/Mexico_City')::date), 'YYYY-MM-DD')",
          'dueDate',
        )
        .where('task.assignee_id IS NOT NULL')
        .andWhere(
          "COALESCE(task.due_date, (task.created_at AT TIME ZONE 'America/Mexico_City')::date) BETWEEN :from AND :to",
          { from, to },
        )
        .andWhere("task.approval_status IS DISTINCT FROM 'rejected'")
        // Los pasos futuros de una cadena siguen ocultos hasta activarse.
        .andWhere("(task.chain_id IS NULL OR task.status <> 'blocked')")
        .getRawMany()
    );
  }

  private activityCodePrefix(activityType: CreateTaskDto['activityType']) {
    switch (activityType) {
      case 'revision':
        return 'REV';
      case 'edicion':
        return 'EDI';
      case 'creacion':
        return 'CRE';
      case 'presentaciones':
        return 'PRE';
      case 'grabacion':
        return 'GRA';
      case 'plataforma':
        return 'PLA';
      case 'administrativo':
        return 'ADM';
    }
  }

  private async buildGeneratedCode(
    projectId: string,
    activityType: CreateTaskDto['activityType'],
    tasksRepository: Repository<TaskEntity> = this.tasksRepository,
  ) {
    const prefix = this.activityCodePrefix(activityType);
    const rows = await tasksRepository
      .createQueryBuilder('task')
      .select('task.code', 'code')
      .where('task.project_id = :projectId', { projectId })
      .andWhere('task.code LIKE :pattern', { pattern: `${prefix}-%` })
      .getRawMany<{ code: string }>();

    const maxSequence = rows.reduce((currentMax, row) => {
      const rawCode = row?.code;
      if (!rawCode || !rawCode.startsWith(`${prefix}-`)) {
        return currentMax;
      }

      const suffix = rawCode.slice(prefix.length + 1);
      const parsed = Number.parseInt(suffix, 10);
      if (Number.isNaN(parsed)) {
        return currentMax;
      }

      return Math.max(currentMax, parsed);
    }, 0);

    return `${prefix}-${String(maxSequence + 1).padStart(3, '0')}`;
  }

  private isTaskCodeConflict(error: unknown) {
    if (!(error instanceof QueryFailedError)) {
      return false;
    }

    const dbError = error as QueryFailedError & {
      code?: string;
      constraint?: string;
      detail?: string;
    };

    return (
      dbError.code === '23505' &&
      (dbError.constraint === 'tasks_project_id_code_key' ||
        dbError.detail?.includes('(project_id, code)') ||
        false)
    );
  }

  private async createTaskWithGeneratedCode(
    input: {
      projectId: string;
      parentTaskId?: string;
      chainId?: string;
      chainOrder?: number;
      activityType: CreateTaskDto['activityType'];
      title: string;
      description?: string;
      assigneeId?: string;
      createdBy?: string;
      status: 'todo' | 'doing' | 'paused' | 'blocked' | 'done';
      priority: 'low' | 'medium' | 'high' | 'urgent';
      dueDate?: string;
      estimatedHours: string;
      activatedAt?: Date;
      approvalStatus?: 'pending';
      completedAt?: Date;
      completionOutcome?: 'completed';
    },
    maxAttempts = 5,
    tasksRepository: Repository<TaskEntity> = this.tasksRepository,
    saveDirectly = false,
  ) {
    for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
      const generatedCode = await this.buildGeneratedCode(
        input.projectId,
        input.activityType,
        tasksRepository,
      );

      const task = tasksRepository.create({
        ...input,
        code: generatedCode,
      });

      try {
        return saveDirectly
          ? await tasksRepository.save(task)
          : await tasksRepository.manager.transaction((manager) =>
              manager.getRepository(TaskEntity).save(task),
            );
      } catch (error) {
        if (this.isTaskCodeConflict(error) && attempt < maxAttempts - 1) {
          continue;
        }
        throw error;
      }
    }

    throw new ConflictException(
      'No se pudo generar un codigo unico para la tarea. Intenta nuevamente.',
    );
  }

  async createWorkPlanTaskBatch(
    inputs: Array<{
      projectId: string;
      activityType: CreateTaskDto['activityType'];
      title: string;
      description: string;
      assigneeId?: string;
      priority: 'low' | 'medium' | 'high' | 'urgent';
      dueDate: string;
      estimatedHours: number;
    }>,
    actor: {
      id: string;
      role: 'manager' | 'lead' | 'worker';
      specialty?: ProjectScope | null;
      specialties?: ProjectScope[] | null;
    },
    manager: EntityManager,
  ) {
    if (inputs.length === 0) {
      return [];
    }
    const projectId = inputs[0].projectId;
    if (inputs.some((input) => input.projectId !== projectId)) {
      throw new BadRequestException(
        'Todas las tareas masivas deben pertenecer al mismo proyecto',
      );
    }
    const project = await manager.getRepository(ProjectEntity).findOne({
      where: { id: projectId },
    });
    if (!project) {
      throw new NotFoundException('Project not found');
    }
    if (actor.role === 'worker') {
      throw new ForbiddenException(
        "Registra tu trabajo con 'Registrar actividad'; gerencia lo aprueba.",
      );
    }
    if (actor.role === 'lead') {
      const specialties = await this.resolveLeadSpecialties(actor);
      if (!project.scope || !specialties.includes(project.scope)) {
        throw new ForbiddenException(
          'Leads can only create tasks within their specialties',
        );
      }
    }

    const assigneeIds = [
      ...new Set(
        inputs
          .map((input) => input.assigneeId)
          .filter((id): id is string => Boolean(id)),
      ),
    ];
    if (assigneeIds.length > 0) {
      const activeUsers = await manager.getRepository(UserEntity).find({
        where: { id: In(assigneeIds), isActive: true },
      });
      if (activeUsers.length !== assigneeIds.length) {
        throw new BadRequestException(
          'Una o más personas seleccionadas no existen o están inactivas',
        );
      }
    }

    const tasksRepository = manager.getRepository(TaskEntity);
    const created: TaskEntity[] = [];
    for (const input of inputs) {
      created.push(
        await this.createTaskWithGeneratedCode(
          {
            ...input,
            createdBy: actor.id,
            status: 'todo',
            estimatedHours: String(input.estimatedHours),
          },
          5,
          tasksRepository,
          true,
        ),
      );
    }
    await this.notifyAssignees(
      created,
      actor.id,
      manager.getRepository(NotificationEntity),
    );
    return created;
  }

  async createChain(
    dto: CreateTaskChainDto,
    actor: {
      id: string;
      role: 'manager' | 'lead' | 'worker';
      specialty?: ProjectScope | null;
      specialties?: ProjectScope[] | null;
    },
  ) {
    if (dto.steps.length < 2) {
      throw new BadRequestException(
        'A task chain requires at least 2 steps. Use regular task creation for a single task.',
      );
    }

    const leadSpecialties = await this.resolveLeadSpecialties(actor);
    const project = await this.projectsRepository.findOne({
      where: { id: dto.projectId },
    });
    if (!project) {
      throw new NotFoundException('Project not found');
    }

    if (actor.role === 'lead') {
      if (leadSpecialties.length === 0) {
        throw new ForbiddenException('Lead specialty is required');
      }

      if (!project.scope || !leadSpecialties.includes(project.scope)) {
        throw new ForbiddenException(
          'Leads can only create tasks within their specialties',
        );
      }
    }

    const assigneeIds = dto.steps.map((step) => step.assigneeId);
    if (assigneeIds.some((id) => !id?.trim())) {
      throw new BadRequestException('Every task step must have an assignee');
    }

    const activeAssignees = await this.usersRepository.find({
      where: {
        id: In(assigneeIds),
        isActive: true,
      },
    });

    const activeAssigneeSet = new Set(activeAssignees.map((item) => item.id));
    const missingAssignee = assigneeIds.find(
      (item) => !activeAssigneeSet.has(item),
    );
    if (missingAssignee) {
      throw new BadRequestException(
        'One or more assignees are invalid or inactive',
      );
    }

    return this.tasksRepository.manager.transaction(async (manager) => {
      const transactionalTasksRepository = manager.getRepository(TaskEntity);
      const transactionalNotificationsRepository =
        manager.getRepository(NotificationEntity);
      const chainId = randomUUID();
      const chainTasks: TaskEntity[] = [];

      for (let index = 0; index < dto.steps.length; index += 1) {
        const step = dto.steps[index];
        const isFirst = index === 0;
        const previousTask = chainTasks[chainTasks.length - 1];
        const createdTask = await this.createTaskWithGeneratedCode(
          {
            projectId: dto.projectId,
            parentTaskId: isFirst ? undefined : previousTask?.id,
            chainId,
            chainOrder: index + 1,
            activityType: step.activityType,
            title: step.title.trim(),
            description: step.description.trim(),
            assigneeId: step.assigneeId,
            createdBy: actor.id,
            status: isFirst ? 'todo' : 'blocked',
            priority: step.priority ?? dto.priority ?? 'medium',
            dueDate: step.dueDate ?? dto.dueDate,
            estimatedHours: String(step.estimatedHours ?? 0),
            activatedAt: isFirst ? new Date() : undefined,
          },
          5,
          transactionalTasksRepository,
        );

        chainTasks.push(createdTask);
      }

      const firstTask = chainTasks[0];
      if (firstTask.assigneeId) {
        const firstNotification = transactionalNotificationsRepository.create({
          userId: firstTask.assigneeId,
          taskId: firstTask.id,
          title: 'Nueva tarea de flujo asignada',
          message: `Se te asigno ${firstTask.title}. Es el primer paso de un flujo de ${chainTasks.length} tareas.`,
          isRead: false,
        });
        await transactionalNotificationsRepository.save(firstNotification);
      }

      return {
        chainId,
        projectId: dto.projectId,
        totalSteps: chainTasks.length,
        tasks: chainTasks,
      };
    });
  }

  async create(
    dto: CreateTaskDto,
    actor: {
      id: string;
      role: 'manager' | 'lead' | 'worker';
      specialty?: ProjectScope | null;
      specialties?: ProjectScope[] | null;
    },
  ) {
    const leadSpecialties = await this.resolveLeadSpecialties(actor);
    const project = await this.projectsRepository.findOne({
      where: { id: dto.projectId },
    });
    if (!project) {
      throw new NotFoundException('Project not found');
    }

    if (actor.role === 'lead') {
      if (leadSpecialties.length === 0) {
        throw new ForbiddenException('Lead specialty is required');
      }

      if (!project.scope || !leadSpecialties.includes(project.scope)) {
        throw new ForbiddenException(
          'Leads can only create tasks within their specialties',
        );
      }
    }

    // Los profesores registran su trabajo con selfReport (lo aprueba gerencia).
    if (actor.role === 'worker') {
      throw new ForbiddenException(
        "Registra tu trabajo con 'Registrar actividad'; gerencia lo aprueba.",
      );
    }

    if (dto.assigneeId && dto.assigneeIds?.length) {
      throw new BadRequestException('Use assigneeId or assigneeIds, not both');
    }

    if (dto.teamId && (dto.assigneeId || (dto.assigneeIds?.length ?? 0) > 0)) {
      throw new BadRequestException(
        'Use assigneeId, assigneeIds or teamId, not more than one',
      );
    }

    if (dto.teamId) {
      const team = await this.teamsRepository.findOne({
        where: { id: dto.teamId },
      });
      if (!team) {
        throw new BadRequestException('Team not found');
      }

      const memberships = await this.teamMembersRepository.find({
        where: { teamId: dto.teamId },
      });
      const memberIds = memberships.map((item) => item.userId);

      if (memberIds.length === 0) {
        throw new BadRequestException('The selected team has no members');
      }

      const activeMembers = await this.usersRepository.find({
        where: {
          id: In(memberIds),
          isActive: true,
        },
      });

      if (activeMembers.length === 0) {
        throw new BadRequestException(
          'The selected team has no active members',
        );
      }

      // All-or-nothing: a failure on the 3rd member must not leave 2 orphan tasks.
      const createdTasks = await this.tasksRepository.manager.transaction(
        async (manager) => {
          const transactionalTasks = manager.getRepository(TaskEntity);
          const created: TaskEntity[] = [];
          for (const member of activeMembers) {
            created.push(
              await this.createTaskWithGeneratedCode(
                {
                  projectId: dto.projectId,
                  activityType: dto.activityType,
                  title: dto.title,
                  description: dto.description,
                  assigneeId: member.id,
                  createdBy: actor.id,
                  status: dto.status ?? 'todo',
                  priority: dto.priority ?? 'medium',
                  dueDate: dto.dueDate,
                  estimatedHours: String(dto.estimatedHours ?? 0),
                },
                5,
                transactionalTasks,
              ),
            );
          }

          await this.notifyAssignees(
            created,
            actor.id,
            manager.getRepository(NotificationEntity),
          );
          return created;
        },
      );

      return {
        teamId: dto.teamId,
        createdCount: createdTasks.length,
        tasks: createdTasks,
      };
    }

    if (dto.assigneeIds && dto.assigneeIds.length > 0) {
      const activeAssignees = await this.usersRepository.find({
        where: {
          id: In(dto.assigneeIds),
          isActive: true,
        },
      });
      if (activeAssignees.length !== dto.assigneeIds.length) {
        throw new BadRequestException(
          'Una o más personas seleccionadas no existen o están inactivas',
        );
      }

      const createdTasks = await this.tasksRepository.manager.transaction(
        async (manager) => {
          const transactionalTasks = manager.getRepository(TaskEntity);
          const created: TaskEntity[] = [];
          for (const assigneeId of dto.assigneeIds ?? []) {
            created.push(
              await this.createTaskWithGeneratedCode(
                {
                  projectId: dto.projectId,
                  activityType: dto.activityType,
                  title: dto.title,
                  description: dto.description,
                  assigneeId,
                  createdBy: actor.id,
                  status: dto.status ?? 'todo',
                  priority: dto.priority ?? 'medium',
                  dueDate: dto.dueDate,
                  estimatedHours: String(dto.estimatedHours ?? 0),
                },
                5,
                transactionalTasks,
              ),
            );
          }

          await this.notifyAssignees(
            created,
            actor.id,
            manager.getRepository(NotificationEntity),
          );
          return created;
        },
      );

      return {
        assigneeIds: dto.assigneeIds,
        createdCount: createdTasks.length,
        tasks: createdTasks,
      };
    }

    const resolvedAssigneeId = dto.assigneeId;
    const resolvedStatus = dto.status ?? 'todo';

    if (!resolvedAssigneeId && resolvedStatus !== 'todo') {
      throw new BadRequestException(
        'Unassigned tasks must be created with todo status',
      );
    }

    const taskPayload = {
      projectId: dto.projectId,
      activityType: dto.activityType,
      title: dto.title,
      description: dto.description,
      assigneeId: resolvedAssigneeId,
      createdBy: actor.id,
      status: resolvedStatus,
      priority: dto.priority ?? 'medium',
      dueDate: dto.dueDate,
      estimatedHours: String(dto.estimatedHours ?? 0),
    };

    return this.tasksRepository.manager.transaction(async (manager) => {
      const transactionalTasks = manager.getRepository(TaskEntity);
      let created: TaskEntity;

      if (dto.code?.trim().length) {
        try {
          created = await transactionalTasks.save(
            transactionalTasks.create({
              ...taskPayload,
              code: dto.code.trim(),
            }),
          );
        } catch (error) {
          if (this.isTaskCodeConflict(error)) {
            throw new ConflictException(
              'Ya existe una tarea con ese codigo en el proyecto. Usa otro o deja el campo vacio para generarlo.',
            );
          }
          throw error;
        }
      } else {
        created = await this.createTaskWithGeneratedCode(
          taskPayload,
          5,
          transactionalTasks,
        );
      }

      await this.notifyAssignees(
        [created],
        actor.id,
        manager.getRepository(NotificationEntity),
      );
      return created;
    });
  }

  /**
   * Una persona registra una actividad que hizo (o hará) y que nadie le
   * asignó. Nace como "administrativo" y pendiente: no cuenta en reportes
   * hasta que gerencia la apruebe y le asigne su categoría.
   */
  async selfReport(
    dto: SelfReportTaskDto,
    actor: { id: string; role: 'manager' | 'lead' | 'worker' },
  ) {
    const project = await this.projectsRepository.findOne({
      where: { id: dto.projectId },
    });
    if (!project) {
      throw new NotFoundException('Project not found');
    }
    const today = todayKey();
    const limit = new Date(`${today}T00:00:00Z`);
    limit.setUTCDate(limit.getUTCDate() + 14);
    if (dto.workDate > limit.toISOString().slice(0, 10)) {
      throw new BadRequestException(
        'La fecha de la actividad no puede ser de más de 14 días en el futuro.',
      );
    }
    const status = dto.status ?? 'done';
    if (status === 'done' && dto.workDate > today) {
      throw new BadRequestException(
        'Una actividad terminada no puede tener fecha futura.',
      );
    }

    return this.tasksRepository.manager.transaction(async (manager) => {
      const transactionalTasks = manager.getRepository(TaskEntity);
      const created = await this.createTaskWithGeneratedCode(
        {
          projectId: dto.projectId,
          activityType: 'administrativo',
          title: dto.title.trim(),
          description: dto.description.trim(),
          assigneeId: actor.id,
          createdBy: actor.id,
          status,
          priority: 'medium',
          dueDate: dto.workDate,
          estimatedHours: String(dto.estimatedHours),
          approvalStatus: 'pending',
          ...(status === 'done'
            ? {
                // Mediodía en México del día reportado.
                completedAt: new Date(`${dto.workDate}T18:00:00Z`),
                completionOutcome: 'completed' as const,
              }
            : {}),
        },
        5,
        transactionalTasks,
      );

      const users = this.usersRepository;
      const [author, managers] = await Promise.all([
        users.findOne({ where: { id: actor.id } }),
        users.find({ where: { role: 'manager', isActive: true } }),
      ]);
      const notifications = manager.getRepository(NotificationEntity);
      if (managers.length > 0) {
        await notifications.save(
          managers.map((recipient) =>
            notifications.create({
              userId: recipient.id,
              taskId: created.id,
              type: 'task_approval_requested',
              title: 'Tarea por aprobar',
              message: `${author?.fullName ?? 'Alguien'} registró ${created.code} - ${created.title} (${dto.estimatedHours} h). Revísala para aprobarla o rechazarla.`,
              isRead: false,
            }),
          ),
        );
      }
      return created;
    });
  }

  /** Gerencia aprueba (con su categoría final) o rechaza una tarea registrada por la persona. */
  async review(taskId: string, dto: ReviewTaskDto, actorId: string) {
    const task = await this.tasksRepository.findOne({ where: { id: taskId } });
    if (!task) {
      throw new NotFoundException('Task not found');
    }
    if (task.approvalStatus !== 'pending') {
      throw new ConflictException(
        task.approvalStatus
          ? 'Esta tarea ya fue revisada.'
          : 'Esta tarea no requiere aprobación.',
      );
    }
    const note = dto.note?.trim() || null;
    if (dto.decision === 'reject' && !note) {
      throw new BadRequestException('Escribe el motivo del rechazo.');
    }

    const before = {
      activityType: task.activityType,
      projectId: task.projectId,
      estimatedHours: task.estimatedHours,
    };
    if (dto.decision === 'approve') {
      if (dto.projectId && dto.projectId !== task.projectId) {
        const destination = await this.projectsRepository.findOne({
          where: { id: dto.projectId },
        });
        if (!destination) {
          throw new NotFoundException('Destination project not found');
        }
        task.projectId = dto.projectId;
      }
      if (dto.activityType) task.activityType = dto.activityType;
      if (dto.estimatedHours !== undefined) {
        task.estimatedHours = String(dto.estimatedHours);
      }
    }
    task.approvalStatus = dto.decision === 'approve' ? 'approved' : 'rejected';
    task.approvalNote = note;
    task.reviewedBy = actorId;
    task.reviewedAt = new Date();
    if (dto.decision === 'reject' && task.status === 'doing') {
      // Una tarea rechazada no debe seguir sumando tiempo.
      task.activeSeconds =
        (task.activeSeconds ?? 0) + this.elapsedTimerSeconds(task);
      task.timerStartedAt = null;
      task.status = 'paused';
    }

    const recode =
      task.projectId !== before.projectId ||
      task.activityType !== before.activityType;

    const saved = await this.tasksRepository.manager.transaction(
      async (manager) => {
        const transactionalTasks = manager.getRepository(TaskEntity);
        if (recode) {
          // El código lleva el prefijo de la categoría y es único por proyecto.
          task.code = await this.buildGeneratedCode(
            task.projectId,
            task.activityType,
            transactionalTasks,
          );
        }
        const result = await transactionalTasks.save(task);
        if (task.assigneeId) {
          const approved = dto.decision === 'approve';
          const notifications = manager.getRepository(NotificationEntity);
          await notifications.save(
            notifications.create({
              userId: task.assigneeId,
              taskId: task.id,
              type: approved
                ? 'task_approval_approved'
                : 'task_approval_rejected',
              title: approved ? 'Tarea aprobada' : 'Tarea rechazada',
              message: approved
                ? `Gerencia aprobó ${result.code} - ${result.title}.${note ? ` Nota: ${note}` : ''}`
                : `Gerencia rechazó ${result.code} - ${result.title}. Motivo: ${note}`,
              isRead: false,
            }),
          );
        }
        return result;
      },
    );

    const changes: Record<string, { before: unknown; after: unknown }> = {
      approvalStatus: { before: 'pending', after: saved.approvalStatus },
    };
    if (before.activityType !== saved.activityType) {
      changes.activityType = {
        before: before.activityType,
        after: saved.activityType,
      };
    }
    if (before.projectId !== saved.projectId) {
      changes.projectId = { before: before.projectId, after: saved.projectId };
    }
    if (before.estimatedHours !== saved.estimatedHours) {
      changes.estimatedHours = {
        before: before.estimatedHours,
        after: saved.estimatedHours,
      };
    }
    await this.recordManagerAudit({
      actorId,
      action: dto.decision === 'approve' ? 'task.approved' : 'task.rejected',
      entityType: 'task',
      entityId: saved.id,
      entityLabel: `${saved.code} - ${saved.title}`,
      changes,
    });

    return saved;
  }

  async claim(
    taskId: string,
    actor: {
      id: string;
      role: 'lead' | 'worker';
    },
  ) {
    return this.tasksRepository.manager.transaction(async (manager) => {
      const transactionalTasks = manager.getRepository(TaskEntity);
      const task = await transactionalTasks.findOne({
        where: { id: taskId },
        lock: { mode: 'pessimistic_write' },
      });

      if (!task) {
        throw new NotFoundException('Task not found');
      }
      if (task.assigneeId) {
        throw new ConflictException('La tarea ya fue tomada por otro usuario.');
      }
      if (task.status !== 'todo') {
        throw new BadRequestException(
          'Solo se pueden tomar tareas pendientes sin asignar.',
        );
      }

      const [project, user] = await Promise.all([
        this.projectsRepository.findOne({ where: { id: task.projectId } }),
        this.usersRepository.findOne({
          where: { id: actor.id },
          select: ['id', 'classSubjects'],
        }),
      ]);
      if (!user) {
        throw new NotFoundException('User not found');
      }
      if (
        !canAccessTaskAcademy(user.classSubjects, inferTaskAcademy(project))
      ) {
        throw new ForbiddenException(
          'Esta tarea pertenece a una academia distinta de tus materias.',
        );
      }

      task.assigneeId = actor.id;
      return transactionalTasks.save(task);
    });
  }

  async update(
    taskId: string,
    dto: UpdateTaskDto,
    actor: {
      id: string;
      role: 'manager' | 'lead' | 'worker';
      specialty?: ProjectScope | null;
      specialties?: ProjectScope[] | null;
    },
  ) {
    const leadSpecialties = await this.resolveLeadSpecialties(actor);
    const task = await this.tasksRepository.findOne({ where: { id: taskId } });
    if (!task) {
      throw new NotFoundException('Task not found');
    }

    if (dto.projectId !== undefined && actor.role !== 'manager') {
      throw new ForbiddenException(
        'Only managers can move tasks between projects',
      );
    }

    const project = await this.projectsRepository.findOne({
      where: { id: task.projectId },
    });
    if (actor.role === 'lead') {
      const isLeadAssignee = task.assigneeId === actor.id;

      if (!isLeadAssignee) {
        if (leadSpecialties.length === 0) {
          throw new ForbiddenException('Lead specialty is required');
        }

        if (!project?.scope || !leadSpecialties.includes(project.scope)) {
          throw new ForbiddenException(
            'Leads can only update tasks within their specialties',
          );
        }
      }
    }

    if (actor.role === 'worker' && task.assigneeId !== actor.id) {
      throw new ForbiddenException('Workers can only update their own tasks');
    }

    if (actor.role !== 'manager' && task.approvalStatus === 'rejected') {
      throw new ForbiddenException('Esta tarea fue rechazada por gerencia.');
    }

    // Mientras está pendiente, la categoría la decide gerencia al aprobarla;
    // quien la registró no puede reclasificarla ni pasarla a otra persona.
    if (
      actor.role !== 'manager' &&
      task.approvalStatus === 'pending' &&
      (dto.activityType !== undefined || dto.assigneeId !== undefined)
    ) {
      throw new ForbiddenException(
        'La categoría de esta tarea la asigna gerencia al aprobarla.',
      );
    }

    if (
      actor.role === 'worker' &&
      (dto.projectId !== undefined ||
        dto.title !== undefined ||
        dto.description !== undefined ||
        dto.activityType !== undefined ||
        dto.assigneeId !== undefined ||
        dto.priority !== undefined ||
        dto.dueDate !== undefined ||
        dto.estimatedHours !== undefined)
    ) {
      throw new ForbiddenException('Workers cannot edit task planning fields');
    }

    if (dto.projectId !== undefined && dto.projectId !== task.projectId) {
      const destinationProject = await this.projectsRepository.findOne({
        where: { id: dto.projectId },
      });
      if (!destinationProject) {
        throw new NotFoundException('Destination project not found');
      }
    }

    const {
      handoffToUserId,
      handoffMessage,
      nextActivityType,
      nextTitle,
      nextDueDate,
      nextEstimatedHours,
      ...rest
    } = dto;
    // La validación entrega el DTO con todos sus campos, los omitidos en
    // undefined. Copiarlos tal cual borraría datos de la tarea (p. ej. el
    // proyecto que necesita la tarea consecuente).
    const taskFields = Object.fromEntries(
      Object.entries(rest).filter(([, value]) => value !== undefined),
    ) as typeof rest;

    const before = {
      projectId: task.projectId,
      title: task.title,
      description: task.description ?? null,
      assigneeId: task.assigneeId ?? null,
      status: task.status,
      priority: task.priority,
      dueDate: task.dueDate ?? null,
    };

    if (dto.status === 'done' && task.status === 'blocked') {
      throw new ForbiddenException(
        'Blocked tasks cannot be completed before previous steps are done',
      );
    }

    Object.assign(task, taskFields);
    if (taskFields.status === 'done' && before.status !== 'done') {
      task.completedAt = new Date();
      task.completionOutcome = 'completed';
    } else if (
      taskFields.status !== undefined &&
      taskFields.status !== 'done'
    ) {
      task.completedAt = null;
      task.completionOutcome = null;
    }

    let stoppedTimerSeconds = 0;
    if (
      taskFields.status !== undefined &&
      taskFields.status !== before.status
    ) {
      if (taskFields.status === 'doing') {
        task.timerStartedAt = new Date();
      } else if (before.status === 'doing' && task.timerStartedAt) {
        stoppedTimerSeconds = this.elapsedTimerSeconds(task);
        task.activeSeconds = (task.activeSeconds ?? 0) + stoppedTimerSeconds;
        task.timerStartedAt = null;
      }
    }

    const completedNow =
      taskFields.status === 'done' && before.status !== 'done';
    const startedNow =
      taskFields.status === 'doing' && before.status !== 'doing';
    const autoPaused: TaskEntity[] = [];
    const reassignedTo =
      taskFields.assigneeId && taskFields.assigneeId !== before.assigneeId
        ? taskFields.assigneeId
        : null;

    // The task, its hours, the handoff task, the chain step and every
    // notification commit together or not at all.
    const savedTask = await this.tasksRepository.manager.transaction(
      async (manager) => {
        const transactionalTasks = manager.getRepository(TaskEntity);
        const transactionalNotifications =
          manager.getRepository(NotificationEntity);
        const transactionalUpdates = manager.getRepository(TaskUpdateEntity);

        const saved = await transactionalTasks.save(task);
        await this.recordTimerSeconds(
          saved.id,
          before.assigneeId,
          stoppedTimerSeconds,
          transactionalUpdates,
        );

        if (startedNow && saved.assigneeId) {
          // One person, one running timer. Starting this task pauses whatever
          // else they had running and banks the time it had accumulated, so
          // hours are never counted twice and nothing is lost.
          const alsoRunning = await transactionalTasks.find({
            where: { assigneeId: saved.assigneeId, status: 'doing' },
          });
          for (const other of alsoRunning) {
            if (other.id === saved.id) {
              continue;
            }
            const seconds = this.elapsedTimerSeconds(other);
            other.activeSeconds = (other.activeSeconds ?? 0) + seconds;
            other.timerStartedAt = null;
            other.status = 'paused';
            await transactionalTasks.save(other);
            await this.recordTimerSeconds(
              other.id,
              other.assigneeId,
              seconds,
              transactionalUpdates,
            );
            autoPaused.push(other);
          }
        }

        if (reassignedTo) {
          await this.notifyAssignees(
            [saved],
            actor.id,
            transactionalNotifications,
            'reassigned',
          );
        }

        if (taskFields.status === 'done' && handoffToUserId) {
          const consequentTask = await this.createTaskWithGeneratedCode(
            {
              projectId: task.projectId,
              parentTaskId: task.parentTaskId ?? task.id,
              activityType: nextActivityType ?? task.activityType,
              title: nextTitle?.trim().length
                ? nextTitle
                : `Continuacion de ${task.title}`,
              description: handoffMessage?.trim().length
                ? handoffMessage
                : `Actividad creada al finalizar ${task.code}.`,
              assigneeId: handoffToUserId,
              createdBy: actor.id,
              status: 'todo',
              priority: task.priority,
              dueDate: nextDueDate ?? task.dueDate,
              estimatedHours:
                typeof nextEstimatedHours === 'number'
                  ? String(nextEstimatedHours)
                  : task.estimatedHours,
            },
            5,
            transactionalTasks,
          );

          await transactionalNotifications.save(
            transactionalNotifications.create({
              userId: handoffToUserId,
              taskId: consequentTask.id,
              title: 'Nueva tarea subsecuente asignada',
              message: `Se te asigno ${consequentTask.title} como continuidad de ${task.code}.`,
              isRead: false,
            }),
          );

          const today = todayKey();
          const consequentAssigneeLabel = handoffToUserId.slice(0, 8);
          const continuityComment = handoffMessage?.trim().length
            ? `Tarea finalizada y derivada a ${consequentTask.code} para ${consequentAssigneeLabel}. Nota: ${handoffMessage}`
            : `Tarea finalizada y derivada a ${consequentTask.code} para ${consequentAssigneeLabel}.`;

          const existingContinuityUpdate = await transactionalUpdates.findOne({
            where: { taskId: task.id, userId: actor.id, updateDate: today },
          });

          if (existingContinuityUpdate) {
            // Keep the hours already logged today; only append the note.
            const previousComments =
              existingContinuityUpdate.comments?.trim() ?? '';
            existingContinuityUpdate.progressPercent = '100';
            existingContinuityUpdate.comments =
              previousComments.length > 0
                ? `${previousComments}\n${continuityComment}`
                : continuityComment;
            await transactionalUpdates.save(existingContinuityUpdate);
          } else {
            await transactionalUpdates.save(
              transactionalUpdates.create({
                taskId: task.id,
                userId: actor.id,
                updateDate: today,
                workedHours: '0',
                progressPercent: '100',
                comments: continuityComment,
              }),
            );
          }
        }

        if (completedNow && saved.chainId) {
          const nextTask = await transactionalTasks.findOne({
            where: {
              chainId: saved.chainId,
              chainOrder: (saved.chainOrder ?? 0) + 1,
            },
          });

          if (nextTask && nextTask.status === 'blocked') {
            nextTask.status = 'todo';
            nextTask.activatedAt = new Date();
            await transactionalTasks.save(nextTask);

            if (nextTask.assigneeId) {
              await transactionalNotifications.save(
                transactionalNotifications.create({
                  userId: nextTask.assigneeId,
                  taskId: nextTask.id,
                  title: 'Siguiente paso activado',
                  message: `Ya puedes iniciar ${nextTask.title}. El paso anterior del flujo fue completado.`,
                  isRead: false,
                }),
              );
            }
          }

          if (!nextTask) {
            const chainCreatorTask = await transactionalTasks.findOne({
              where: { chainId: saved.chainId, chainOrder: 1 },
            });

            if (chainCreatorTask?.createdBy) {
              await transactionalNotifications.save(
                transactionalNotifications.create({
                  userId: chainCreatorTask.createdBy,
                  taskId: saved.id,
                  title: 'Flujo completado',
                  message: `La cadena ${saved.chainId.slice(0, 8)} se completo exitosamente.`,
                  isRead: false,
                }),
              );
            }
          }
        }

        return saved;
      },
    );

    if (actor.role === 'manager') {
      const changes: Record<string, { before: unknown; after: unknown }> = {};

      if (
        taskFields.projectId !== undefined &&
        before.projectId !== savedTask.projectId
      ) {
        changes.projectId = {
          before: before.projectId,
          after: savedTask.projectId,
        };
      }

      if (taskFields.title !== undefined && before.title !== savedTask.title) {
        changes.title = { before: before.title, after: savedTask.title };
      }

      const resolvedDescription = savedTask.description ?? null;
      if (
        taskFields.description !== undefined &&
        before.description !== resolvedDescription
      ) {
        changes.description = {
          before: before.description,
          after: resolvedDescription,
        };
      }

      const resolvedAssignee = savedTask.assigneeId ?? null;
      if (
        taskFields.assigneeId !== undefined &&
        before.assigneeId !== resolvedAssignee
      ) {
        changes.assigneeId = {
          before: before.assigneeId,
          after: resolvedAssignee,
        };
      }

      if (
        taskFields.status !== undefined &&
        before.status !== savedTask.status
      ) {
        changes.status = { before: before.status, after: savedTask.status };
      }

      if (
        taskFields.priority !== undefined &&
        before.priority !== savedTask.priority
      ) {
        changes.priority = {
          before: before.priority,
          after: savedTask.priority,
        };
      }

      const resolvedDueDate = savedTask.dueDate ?? null;
      if (
        taskFields.dueDate !== undefined &&
        before.dueDate !== resolvedDueDate
      ) {
        changes.dueDate = { before: before.dueDate, after: resolvedDueDate };
      }

      if (Object.keys(changes).length > 0) {
        await this.recordManagerAudit({
          actorId: actor.id,
          action: 'task_updated',
          entityType: 'task',
          entityId: savedTask.id,
          entityLabel: `${savedTask.code} - ${savedTask.title}`,
          changes,
        });
      }
    }

    if (stoppedTimerSeconds > 0 || completedNow) {
      await this.timeExtensionsService.flagOverrunIfNeeded(savedTask.id);
    }
    for (const paused of autoPaused) {
      await this.timeExtensionsService.flagOverrunIfNeeded(paused.id);
    }

    // Tell the client which of the person's other tasks were paused for it.
    return autoPaused.length > 0
      ? Object.assign(savedTask, { pausedTasks: autoPaused })
      : savedTask;
  }

  async markNotCompleted(
    taskId: string,
    dto: MarkTaskNotCompletedDto,
    actor: {
      id: string;
      role: 'manager' | 'lead' | 'worker';
      specialty?: ProjectScope | null;
      specialties?: ProjectScope[] | null;
    },
  ) {
    if (actor.role === 'worker') {
      throw new ForbiddenException(
        'Only managers and leads can mark tasks as not completed',
      );
    }

    const task = await this.tasksRepository.findOne({ where: { id: taskId } });
    if (!task) {
      throw new NotFoundException('Task not found');
    }

    const project = await this.projectsRepository.findOne({
      where: { id: task.projectId },
    });
    if (actor.role === 'lead') {
      const leadSpecialties = await this.resolveLeadSpecialties(actor);
      const isLeadAssignee = task.assigneeId === actor.id;
      if (
        !isLeadAssignee &&
        (leadSpecialties.length === 0 ||
          !project?.scope ||
          !leadSpecialties.includes(project.scope))
      ) {
        throw new ForbiddenException(
          'Leads can only update tasks within their specialties',
        );
      }
    }

    if (!task.assigneeId) {
      throw new BadRequestException(
        'The task must have an assignee before it can be marked as not completed',
      );
    }

    const reason = dto.reason.trim();
    if (!reason) {
      throw new BadRequestException('A non-completion reason is required');
    }
    const previousAssigneeId = task.assigneeId;
    let reassignedUser: UserEntity | null = null;

    if (dto.reassignToUserId) {
      if (dto.reassignToUserId === task.assigneeId) {
        throw new BadRequestException('Select a different assignee');
      }
      reassignedUser = await this.usersRepository.findOne({
        where: { id: dto.reassignToUserId, isActive: true },
      });
      if (!reassignedUser) {
        throw new NotFoundException('Reassignment user not found');
      }
    }

    let stoppedTimerSeconds = 0;
    if (task.status === 'doing' && task.timerStartedAt) {
      stoppedTimerSeconds = this.elapsedTimerSeconds(task);
      task.activeSeconds = (task.activeSeconds ?? 0) + stoppedTimerSeconds;
    }
    task.timerStartedAt = null;

    if (reassignedUser) {
      task.assigneeId = reassignedUser.id;
      task.status = 'todo';
      task.completedAt = null;
      task.completionOutcome = null;
    } else {
      task.status = 'done';
      task.completedAt = new Date();
      task.completionOutcome = 'not_completed';
    }

    const today = todayKey();
    const historyMessage = reassignedUser
      ? `Tarea no completada. Motivo: ${reason}. Reasignada a ${reassignedUser.fullName}.`
      : `Tarea no completada. Motivo: ${reason}.`;
    const savedTask = await this.tasksRepository.manager.transaction(
      async (manager) => {
        const transactionalTasksRepository = manager.getRepository(TaskEntity);
        const transactionalUpdatesRepository =
          manager.getRepository(TaskUpdateEntity);
        const saved = await transactionalTasksRepository.save(task);
        await this.recordTimerSeconds(
          task.id,
          previousAssigneeId,
          stoppedTimerSeconds,
          transactionalUpdatesRepository,
        );
        if (reassignedUser) {
          await this.notifyAssignees(
            [saved],
            actor.id,
            manager.getRepository(NotificationEntity),
            'reassigned',
          );
        }
        const existingUpdate = await transactionalUpdatesRepository.findOne({
          where: {
            taskId: task.id,
            userId: previousAssigneeId,
            updateDate: today,
          },
        });

        if (existingUpdate) {
          existingUpdate.blockerReason = existingUpdate.blockerReason || reason;
          existingUpdate.comments = existingUpdate.comments
            ? `${existingUpdate.comments}\n${historyMessage}`
            : historyMessage;
          await transactionalUpdatesRepository.save(existingUpdate);
        } else {
          const historyUpdate = transactionalUpdatesRepository.create({
            taskId: task.id,
            userId: previousAssigneeId,
            updateDate: today,
            workedHours: '0',
            progressPercent: '0',
            blockerReason: reason,
            comments: historyMessage,
          });
          await transactionalUpdatesRepository.save(historyUpdate);
        }

        return saved;
      },
    );

    if (stoppedTimerSeconds > 0) {
      await this.timeExtensionsService.flagOverrunIfNeeded(savedTask.id);
    }

    if (actor.role === 'manager') {
      await this.recordManagerAudit({
        actorId: actor.id,
        action: 'task_not_completed',
        entityType: 'task',
        entityId: savedTask.id,
        entityLabel: `${savedTask.code} - ${savedTask.title}`,
        changes: {
          completionOutcome: {
            before: null,
            after: reassignedUser ? 'reassigned' : 'not_completed',
          },
          assigneeId: {
            before: previousAssigneeId,
            after: savedTask.assigneeId ?? null,
          },
          reason: { before: null, after: reason },
        },
      });
    }

    return savedTask;
  }

  async remove(
    taskId: string,
    actor: {
      id: string;
      role: 'manager' | 'lead' | 'worker';
    },
  ) {
    const task = await this.tasksRepository.findOne({ where: { id: taskId } });
    if (!task) {
      throw new NotFoundException('Task not found');
    }

    if (actor.role !== 'manager' && task.createdBy !== actor.id) {
      throw new ForbiddenException(
        'Users can only delete tasks created by themselves',
      );
    }

    // Deleting cascades to task_updates and would erase logged hours from the
    // dashboard and reports, so tasks with time on them cannot be deleted.
    if (await this.hasLoggedTime(task)) {
      throw new ConflictException(
        'Esta tarea tiene horas registradas. Para no perder el historial de horas, marcala como no completada en lugar de borrarla.',
      );
    }

    await this.tasksRepository.delete({ id: taskId });
    return { deleted: true, taskId };
  }
}
