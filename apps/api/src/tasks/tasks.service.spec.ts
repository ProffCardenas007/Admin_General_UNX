import { UpdateTaskDto } from './dto/update-task.dto';
import { TasksService } from './tasks.service';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';

describe('TasksService', () => {
  let service: TasksService;
  let tasksRepository: any;
  let qb: any;
  let projectsRepository: any;
  let notificationsRepository: any;
  let taskUpdatesRepository: any;
  let usersRepository: any;
  let auditLogsRepository: any;
  let teamsRepository: any;
  let teamMembersRepository: any;
  let specialtiesRepository: any;
  let timeExtensionsService: any;
  let loggedRowsQb: any;

  beforeEach(() => {
    qb = {
      select: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      orderBy: jest.fn().mockReturnThis(),
      getMany: jest.fn().mockResolvedValue([]),
      getRawMany: jest.fn().mockResolvedValue([]),
    };

    tasksRepository = {
      createQueryBuilder: jest.fn().mockReturnValue(qb),
      find: jest.fn().mockResolvedValue([]),
      findOne: jest.fn(),
      save: jest.fn(),
      create: jest.fn(),
      manager: {
        transaction: jest.fn(async (callback) =>
          callback({
            getRepository: jest.fn((entity) =>
              entity.name === 'TaskEntity'
                ? tasksRepository
                : entity.name === 'NotificationEntity'
                  ? notificationsRepository
                  : taskUpdatesRepository,
            ),
          }),
        ),
      },
    };
    projectsRepository = {
      findOne: jest
        .fn()
        .mockResolvedValue({ id: 'project-1', scope: 'creacion' }),
      find: jest.fn().mockResolvedValue([]),
      create: jest.fn((input) => input),
      save: jest.fn(async (input) => ({ id: 'project-1', ...input })),
    };
    notificationsRepository = {
      create: jest.fn((input) => input),
      save: jest.fn().mockResolvedValue(undefined),
    };
    loggedRowsQb = {
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      getCount: jest.fn().mockResolvedValue(0),
    };
    taskUpdatesRepository = {
      createQueryBuilder: jest.fn().mockReturnValue(loggedRowsQb),
      create: jest.fn((input) => input),
      findOne: jest.fn().mockResolvedValue(null),
      save: jest.fn().mockResolvedValue(undefined),
    };
    usersRepository = {
      findOne: jest
        .fn()
        .mockResolvedValue({ id: 'manager-1', role: 'manager' }),
      find: jest.fn().mockResolvedValue([{ id: 'user-1' }, { id: 'user-2' }]),
    };
    auditLogsRepository = {
      create: jest.fn((input) => input),
      save: jest.fn().mockResolvedValue(undefined),
    };
    teamsRepository = { findOne: jest.fn() };
    teamMembersRepository = { find: jest.fn() };
    specialtiesRepository = {
      findOne: jest
        .fn()
        .mockResolvedValue({
          code: 'paa',
          name: 'PAA Matemáticas',
          isActive: true,
        }),
    };
    timeExtensionsService = {
      flagOverrunIfNeeded: jest.fn().mockResolvedValue(null),
    };

    service = new TasksService(
      tasksRepository,
      projectsRepository,
      notificationsRepository,
      taskUpdatesRepository,
      usersRepository,
      auditLogsRepository,
      teamsRepository,
      teamMembersRepository,
      specialtiesRepository,
      timeExtensionsService,
    );
  });

  it('creates and starts one administrative task for the current fortnight', async () => {
    projectsRepository.findOne.mockResolvedValue({
      id: 'admin-project',
      name: 'Administración - PAA Matemáticas',
      scope: 'paa',
      status: 'active',
    });
    tasksRepository.findOne.mockResolvedValue(null);
    tasksRepository.create.mockImplementation((input: any) => input);
    tasksRepository.save.mockImplementation(async (input: any) => ({
      id: 'admin-task',
      ...input,
    }));
    const update = jest
      .spyOn(service, 'update')
      .mockResolvedValue({ id: 'admin-task', status: 'doing' } as any);

    const result = await service.startAdministrativeTimer('paa', {
      id: '11111111-2222-3333-4444-555555555555',
      role: 'lead',
      specialties: ['paa'],
    });

    expect(tasksRepository.create).toHaveBeenCalledWith(
      expect.objectContaining({
        projectId: 'admin-project',
        activityType: 'administrativo',
        assigneeId: '11111111-2222-3333-4444-555555555555',
        status: 'paused',
      }),
    );
    expect(update).toHaveBeenCalledWith(
      'admin-task',
      { status: 'doing' },
      expect.objectContaining({ id: '11111111-2222-3333-4444-555555555555' }),
    );
    expect(result).toEqual({ id: 'admin-task', status: 'doing' });
  });

  it('rejects administrative time for an academy not assigned to the lead', async () => {
    await expect(
      service.startAdministrativeTimer('exani_ii', {
        id: 'lead-1',
        role: 'lead',
        specialties: ['paa'],
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);

    expect(projectsRepository.save).not.toHaveBeenCalled();
    expect(tasksRepository.save).not.toHaveBeenCalled();
  });

  it('shows workers their own tasks and unassigned tasks', async () => {
    await service.findAll(
      { assigneeId: 'someone-else', projectId: 'project-1' },
      { id: 'worker-1', role: 'worker' },
    );

    expect(qb.andWhere).toHaveBeenCalledWith(
      '(task.assignee_id = :assigneeId OR task.assignee_id IS NULL)',
      { assigneeId: 'worker-1' },
    );
  });

  it('shows available tasks from the user subjects plus tasks from other academies', async () => {
    tasksRepository.find.mockResolvedValue([
      { id: 'math', projectId: 'math-project', title: 'Álgebra' },
      { id: 'spanish', projectId: 'spanish-project', title: 'Redacción' },
      { id: 'other', projectId: 'other-project', title: 'Plataforma' },
    ]);
    projectsRepository.find.mockResolvedValue([
      {
        id: 'math-project',
        code: 'MAT',
        name: 'Academia Matemáticas',
      },
      {
        id: 'spanish-project',
        code: 'ESP',
        name: 'Academia Español',
      },
      { id: 'other-project', code: 'SOP', name: 'Soporte general' },
    ]);
    usersRepository.findOne.mockResolvedValue({
      id: 'worker-1',
      classSubjects: ['Matemáticas'],
    });

    const result = await service.findAvailable({
      id: 'worker-1',
      role: 'worker',
    });

    expect(result.map((task) => task.id)).toEqual(['math', 'other']);
  });

  it('claims an unassigned pending task for the current user', async () => {
    tasksRepository.findOne.mockResolvedValue({
      id: 'task-1',
      assigneeId: null,
      status: 'todo',
    });
    tasksRepository.save.mockImplementation(async (task: any) => task);

    const result = await service.claim('task-1', {
      id: 'worker-1',
      role: 'worker',
    });

    expect(result.assigneeId).toBe('worker-1');
    expect(tasksRepository.findOne).toHaveBeenCalledWith({
      where: { id: 'task-1' },
      lock: { mode: 'pessimistic_write' },
    });
  });

  it('rejects claiming a task that another user already took', async () => {
    tasksRepository.findOne.mockResolvedValue({
      id: 'task-1',
      assigneeId: 'worker-2',
      status: 'todo',
    });

    await expect(
      service.claim('task-1', { id: 'worker-1', role: 'worker' }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(tasksRepository.save).not.toHaveBeenCalled();
  });

  it('rejects claiming an unassigned task that is not pending', async () => {
    tasksRepository.findOne.mockResolvedValue({
      id: 'task-1',
      assigneeId: null,
      status: 'blocked',
    });

    await expect(
      service.claim('task-1', { id: 'lead-1', role: 'lead' }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(tasksRepository.save).not.toHaveBeenCalled();
  });

  it('rejects claiming a task from a different subject academy', async () => {
    tasksRepository.findOne.mockResolvedValue({
      id: 'task-1',
      projectId: 'math-project',
      assigneeId: null,
      status: 'todo',
    });
    projectsRepository.findOne.mockResolvedValue({
      id: 'math-project',
      code: 'MAT',
      name: 'Academia Matemáticas',
    });
    usersRepository.findOne.mockResolvedValue({
      id: 'worker-1',
      classSubjects: ['Español'],
    });

    await expect(
      service.claim('task-1', { id: 'worker-1', role: 'worker' }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(tasksRepository.save).not.toHaveBeenCalled();
  });

  it('blocks worker updating task not assigned to them', async () => {
    tasksRepository.findOne.mockResolvedValue({
      id: 'task-1',
      assigneeId: 'worker-2',
    });

    await expect(
      service.update(
        'task-1',
        { status: 'done' },
        { id: 'worker-1', role: 'worker' },
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('blocks worker editing task planning fields', async () => {
    tasksRepository.findOne.mockResolvedValue({
      id: 'task-1',
      projectId: 'project-1',
      assigneeId: 'worker-1',
    });

    await expect(
      service.update(
        'task-1',
        { priority: 'urgent' },
        { id: 'worker-1', role: 'worker' },
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);

    expect(tasksRepository.save).not.toHaveBeenCalled();
  });

  it('allows worker updating the status of their own task', async () => {
    tasksRepository.findOne.mockResolvedValue({
      id: 'task-1',
      projectId: 'project-1',
      assigneeId: 'worker-1',
      status: 'todo',
      priority: 'medium',
      title: 'Task 1',
    });
    tasksRepository.save.mockResolvedValue({ id: 'task-1', status: 'doing' });

    const result = await service.update(
      'task-1',
      { status: 'doing' },
      { id: 'worker-1', role: 'worker' },
    );

    expect(result).toEqual({ id: 'task-1', status: 'doing' });
    expect(tasksRepository.save).toHaveBeenCalled();
  });

  it('allows lead editing planning fields on an assigned task', async () => {
    tasksRepository.findOne.mockResolvedValue({
      id: 'task-1',
      projectId: 'project-1',
      assigneeId: 'lead-1',
      status: 'todo',
      priority: 'medium',
      title: 'Old title',
    });
    tasksRepository.save.mockImplementation(async (task) => task);

    const result = await service.update(
      'task-1',
      { title: 'New title', priority: 'high' },
      { id: 'lead-1', role: 'lead' },
    );

    expect(result.title).toBe('New title');
    expect(result.priority).toBe('high');
  });

  it('allows manager updating any task', async () => {
    tasksRepository.findOne.mockResolvedValue({
      id: 'task-1',
      assigneeId: 'worker-2',
    });
    tasksRepository.save.mockResolvedValue({ id: 'task-1', status: 'done' });

    const result = await service.update(
      'task-1',
      { status: 'done' },
      { id: 'manager-1', role: 'manager' },
    );

    expect(result).toEqual({ id: 'task-1', status: 'done' });
    expect(tasksRepository.save).toHaveBeenCalled();
  });

  it('allows manager moving a task to an existing project', async () => {
    tasksRepository.findOne.mockResolvedValue({
      id: 'task-1',
      code: 'TASK-1',
      title: 'Tarea',
      projectId: 'project-1',
      status: 'todo',
      priority: 'medium',
    });
    projectsRepository.findOne
      .mockResolvedValueOnce({ id: 'project-1', scope: 'paa' })
      .mockResolvedValueOnce({ id: 'project-2', scope: 'exani_ii' });
    tasksRepository.save.mockImplementation(async (task: any) => task);

    const result = await service.update(
      'task-1',
      { projectId: 'project-2' },
      { id: 'manager-1', role: 'manager' },
    );

    expect(result.projectId).toBe('project-2');
    expect(auditLogsRepository.create).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'task_updated',
        changesJson: {
          projectId: { before: 'project-1', after: 'project-2' },
        },
      }),
    );
  });

  it('blocks lead moving a task between projects', async () => {
    tasksRepository.findOne.mockResolvedValue({
      id: 'task-1',
      projectId: 'project-1',
      assigneeId: 'lead-1',
    });

    await expect(
      service.update(
        'task-1',
        { projectId: 'project-2' },
        { id: 'lead-1', role: 'lead', specialties: ['paa'] },
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);

    expect(tasksRepository.save).not.toHaveBeenCalled();
  });

  it('rejects moving a task to a missing project', async () => {
    tasksRepository.findOne.mockResolvedValue({
      id: 'task-1',
      projectId: 'project-1',
    });
    projectsRepository.findOne
      .mockResolvedValueOnce({ id: 'project-1', scope: 'paa' })
      .mockResolvedValueOnce(null);

    await expect(
      service.update(
        'task-1',
        { projectId: 'project-2' },
        { id: 'manager-1', role: 'manager' },
      ),
    ).rejects.toBeInstanceOf(NotFoundException);

    expect(tasksRepository.save).not.toHaveBeenCalled();
  });

  it('starts the timer when a task moves into doing', async () => {
    tasksRepository.findOne.mockResolvedValue({
      id: 'task-1',
      assigneeId: 'worker-1',
      status: 'todo',
      activeSeconds: 0,
      timerStartedAt: null,
    });
    tasksRepository.save.mockImplementation(async (task: any) => task);

    const result = await service.update(
      'task-1',
      { status: 'doing' },
      { id: 'worker-1', role: 'worker' },
    );

    expect(result.timerStartedAt).toBeInstanceOf(Date);
    expect(result.activeSeconds).toBe(0);
  });

  it('accumulates active seconds when pausing a running task', async () => {
    const startedAt = new Date(Date.now() - 5000);
    tasksRepository.findOne.mockResolvedValue({
      id: 'task-1',
      assigneeId: 'worker-1',
      status: 'doing',
      activeSeconds: 10,
      timerStartedAt: startedAt,
    });
    tasksRepository.save.mockImplementation(async (task: any) => task);

    const result = await service.update(
      'task-1',
      { status: 'paused' },
      { id: 'worker-1', role: 'worker' },
    );

    expect(result.timerStartedAt).toBeNull();
    expect(result.activeSeconds).toBeGreaterThanOrEqual(15);
  });

  it('credits timer seconds to the daily hours ledger when pausing', async () => {
    tasksRepository.findOne.mockResolvedValue({
      id: 'task-1',
      assigneeId: 'worker-1',
      status: 'doing',
      activeSeconds: 0,
      timerStartedAt: new Date(Date.now() - 5000),
    });
    tasksRepository.save.mockImplementation(async (task: any) => task);

    await service.update(
      'task-1',
      { status: 'paused' },
      { id: 'worker-1', role: 'worker' },
    );

    expect(taskUpdatesRepository.save).toHaveBeenCalledWith(
      expect.objectContaining({
        taskId: 'task-1',
        userId: 'worker-1',
        workedHours: '0',
        timerSeconds: expect.any(Number),
      }),
    );
    const saved = taskUpdatesRepository.save.mock.calls[0][0];
    expect(saved.timerSeconds).toBeGreaterThanOrEqual(5);
  });

  it('adds timer seconds to an existing same-day ledger row without touching manual hours', async () => {
    const existing = { workedHours: '2', timerSeconds: 100 };
    taskUpdatesRepository.findOne.mockResolvedValue(existing);
    tasksRepository.findOne.mockResolvedValue({
      id: 'task-1',
      assigneeId: 'worker-1',
      status: 'doing',
      activeSeconds: 0,
      timerStartedAt: new Date(Date.now() - 5000),
    });
    tasksRepository.save.mockImplementation(async (task: any) => task);

    await service.update(
      'task-1',
      { status: 'paused' },
      { id: 'worker-1', role: 'worker' },
    );

    expect(existing.workedHours).toBe('2');
    expect(existing.timerSeconds).toBeGreaterThanOrEqual(105);
  });

  it('checks for a time overrun when the timer stops', async () => {
    tasksRepository.findOne.mockResolvedValue({
      id: 'task-1',
      assigneeId: 'worker-1',
      status: 'doing',
      activeSeconds: 0,
      timerStartedAt: new Date(Date.now() - 5000),
    });
    tasksRepository.save.mockImplementation(async (task: any) => task);

    await service.update(
      'task-1',
      { status: 'paused' },
      { id: 'worker-1', role: 'worker' },
    );

    expect(timeExtensionsService.flagOverrunIfNeeded).toHaveBeenCalledWith(
      'task-1',
    );
  });

  describe('remove', () => {
    const unusedTask = {
      id: 'task-1',
      createdBy: 'worker-1',
      activeSeconds: 0,
      timerStartedAt: null,
    };

    beforeEach(() => {
      tasksRepository.delete = jest.fn().mockResolvedValue(undefined);
    });

    it('deletes a task with no logged time', async () => {
      tasksRepository.findOne.mockResolvedValue(unusedTask);

      await expect(
        service.remove('task-1', { id: 'worker-1', role: 'worker' }),
      ).resolves.toEqual({ deleted: true, taskId: 'task-1' });
      expect(tasksRepository.delete).toHaveBeenCalledWith({ id: 'task-1' });
    });

    it('refuses to delete a task whose timer has run, even for managers', async () => {
      tasksRepository.findOne.mockResolvedValue({
        ...unusedTask,
        activeSeconds: 600,
      });

      await expect(
        service.remove('task-1', { id: 'manager-1', role: 'manager' }),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(tasksRepository.delete).not.toHaveBeenCalled();
    });

    it('refuses to delete a task with hours in the ledger', async () => {
      tasksRepository.findOne.mockResolvedValue(unusedTask);
      loggedRowsQb.getCount.mockResolvedValue(1);

      await expect(
        service.remove('task-1', { id: 'worker-1', role: 'worker' }),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(tasksRepository.delete).not.toHaveBeenCalled();
    });

    it('still only lets workers delete tasks they created', async () => {
      tasksRepository.findOne.mockResolvedValue(unusedTask);

      await expect(
        service.remove('task-1', { id: 'worker-2', role: 'worker' }),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });
  });

  describe('one running timer per person', () => {
    const runningTask = (overrides: Record<string, unknown> = {}) => ({
      id: 'task-old',
      assigneeId: 'worker-1',
      status: 'doing',
      activeSeconds: 100,
      timerStartedAt: new Date(Date.now() - 60_000),
      ...overrides,
    });

    beforeEach(() => {
      tasksRepository.save.mockImplementation(async (task: any) => task);
    });

    it('pauses the other running task and banks its time when a new one starts', async () => {
      const previous = runningTask();
      tasksRepository.findOne.mockResolvedValue({
        id: 'task-new',
        assigneeId: 'worker-1',
        status: 'paused',
        activeSeconds: 0,
        timerStartedAt: null,
      });
      tasksRepository.find.mockResolvedValue([
        { id: 'task-new', assigneeId: 'worker-1', status: 'doing' },
        previous,
      ]);

      const result: any = await service.update(
        'task-new',
        { status: 'doing' },
        { id: 'worker-1', role: 'worker' },
      );

      expect(tasksRepository.find).toHaveBeenCalledWith({
        where: { assigneeId: 'worker-1', status: 'doing' },
      });
      expect(previous).toMatchObject({
        status: 'paused',
        timerStartedAt: null,
      });
      expect(previous.activeSeconds).toBeGreaterThanOrEqual(160);
      expect(taskUpdatesRepository.save).toHaveBeenCalledWith(
        expect.objectContaining({ taskId: 'task-old', userId: 'worker-1' }),
      );
      expect(timeExtensionsService.flagOverrunIfNeeded).toHaveBeenCalledWith(
        'task-old',
      );
      expect(result.status).toBe('doing');
      expect(result.pausedTasks.map((t: any) => t.id)).toEqual(['task-old']);
    });

    it('does not add pausedTasks when nothing else was running', async () => {
      tasksRepository.findOne.mockResolvedValue({
        id: 'task-new',
        assigneeId: 'worker-1',
        status: 'todo',
        activeSeconds: 0,
        timerStartedAt: null,
      });
      tasksRepository.find.mockResolvedValue([
        { id: 'task-new', assigneeId: 'worker-1', status: 'doing' },
      ]);

      const result: any = await service.update(
        'task-new',
        { status: 'doing' },
        { id: 'worker-1', role: 'worker' },
      );

      expect(result.pausedTasks).toBeUndefined();
      expect(taskUpdatesRepository.save).not.toHaveBeenCalled();
    });

    it('does nothing to other tasks when the status is not changing to doing', async () => {
      tasksRepository.findOne.mockResolvedValue(runningTask());

      await service.update(
        'task-old',
        { status: 'paused' },
        { id: 'worker-1', role: 'worker' },
      );

      expect(tasksRepository.find).not.toHaveBeenCalled();
    });

    it("only looks at the starting task's own assignee", async () => {
      tasksRepository.findOne.mockResolvedValue({
        id: 'task-new',
        assigneeId: 'worker-2',
        status: 'todo',
        activeSeconds: 0,
        timerStartedAt: null,
      });

      await service.update(
        'task-new',
        { status: 'doing' },
        { id: 'manager-1', role: 'manager' },
      );

      expect(tasksRepository.find).toHaveBeenCalledWith({
        where: { assigneeId: 'worker-2', status: 'doing' },
      });
    });
  });

  describe('assignment notifications', () => {
    const baseDto = {
      projectId: 'project-1',
      activityType: 'edicion' as const,
      title: 'Editar video',
      assigneeId: 'worker-1',
    };

    beforeEach(() => {
      tasksRepository.create.mockImplementation((input: any) => ({ ...input }));
      tasksRepository.save.mockImplementation(async (task: any) => ({
        id: 'task-new',
        ...task,
      }));
    });

    it('tells the assignee when a manager gives them a task', async () => {
      await service.create(baseDto as any, {
        id: 'manager-1',
        role: 'manager',
      });

      expect(notificationsRepository.save).toHaveBeenCalledTimes(1);
      const [saved] = notificationsRepository.save.mock.calls[0][0];
      expect(saved).toMatchObject({
        userId: 'worker-1',
        taskId: 'task-new',
        title: 'Nueva tarea asignada',
        isRead: false,
      });
    });

    it('does not notify when someone assigns the task to themselves', async () => {
      await service.create({ ...baseDto, assigneeId: 'manager-1' } as any, {
        id: 'manager-1',
        role: 'manager',
      });

      expect(notificationsRepository.save).not.toHaveBeenCalled();
    });

    it('sends workers to the approval flow but lets leads assign themselves', async () => {
      await expect(
        service.create(baseDto as any, { id: 'worker-1', role: 'worker' }),
      ).rejects.toThrow('Registrar actividad');
      expect(tasksRepository.save).not.toHaveBeenCalled();

      tasksRepository.save.mockImplementation(async (task: any) => ({
        id: 'task-1',
        ...task,
      }));
      tasksRepository.create.mockImplementation((input: any) => input);
      const created = await service.create(
        { ...baseDto, assigneeId: 'lead-1' } as any,
        { id: 'lead-1', role: 'lead', specialties: ['creacion'] },
      );
      expect(created).toMatchObject({ assigneeId: 'lead-1' });
    });

    it('creates team tasks in one transaction and notifies every member but the actor', async () => {
      teamsRepository.findOne.mockResolvedValue({ id: 'team-1' });
      teamMembersRepository.find.mockResolvedValue([
        { userId: 'user-1' },
        { userId: 'user-2' },
        { userId: 'manager-1' },
      ]);
      usersRepository.find.mockResolvedValue([
        { id: 'user-1' },
        { id: 'user-2' },
        { id: 'manager-1' },
      ]);
      tasksRepository.save.mockImplementation(async (task: any) => ({
        id: `task-${task.assigneeId}`,
        code: 'EDI-001',
        ...task,
      }));

      const result = await service.create(
        { ...baseDto, assigneeId: undefined, teamId: 'team-1' } as any,
        { id: 'manager-1', role: 'manager' },
      );

      expect((result as any).createdCount).toBe(3);
      const recipients = notificationsRepository.save.mock.calls[0][0].map(
        (notification: any) => notification.userId,
      );
      expect(recipients).toEqual(['user-1', 'user-2']);
    });

    it('creates an independent task with the same estimate for each selected person', async () => {
      usersRepository.find.mockResolvedValue([
        { id: 'user-1' },
        { id: 'user-2' },
      ]);
      tasksRepository.save.mockImplementation(async (task: any) => ({
        id: `task-${task.assigneeId}`,
        code: task.assigneeId === 'user-1' ? 'EDI-001' : 'EDI-002',
        ...task,
      }));

      const result = await service.create(
        {
          ...baseDto,
          assigneeId: undefined,
          assigneeIds: ['user-1', 'user-2'],
          estimatedHours: 4,
        } as any,
        { id: 'manager-1', role: 'manager' },
      );

      expect((result as any).createdCount).toBe(2);
      expect((result as any).tasks).toEqual([
        expect.objectContaining({ assigneeId: 'user-1', estimatedHours: '4' }),
        expect.objectContaining({ assigneeId: 'user-2', estimatedHours: '4' }),
      ]);
      expect(notificationsRepository.save).toHaveBeenCalledWith([
        expect.objectContaining({ userId: 'user-1' }),
        expect.objectContaining({ userId: 'user-2' }),
      ]);
    });

    it('does not notify anyone if creating a team task fails midway', async () => {
      teamsRepository.findOne.mockResolvedValue({ id: 'team-1' });
      teamMembersRepository.find.mockResolvedValue([
        { userId: 'user-1' },
        { userId: 'user-2' },
      ]);
      usersRepository.find.mockResolvedValue([
        { id: 'user-1' },
        { id: 'user-2' },
      ]);
      tasksRepository.save
        .mockResolvedValueOnce({ id: 'task-1', assigneeId: 'user-1' })
        .mockRejectedValueOnce(new Error('db down'));

      await expect(
        service.create(
          { ...baseDto, assigneeId: undefined, teamId: 'team-1' } as any,
          { id: 'manager-1', role: 'manager' },
        ),
      ).rejects.toThrow('db down');
      expect(notificationsRepository.save).not.toHaveBeenCalled();
    });

    it('turns a duplicated manual code into a clear 409 instead of a 500', async () => {
      const { QueryFailedError } = jest.requireActual('typeorm');
      const duplicate = Object.assign(
        new QueryFailedError('INSERT', [], new Error('duplicate')),
        { code: '23505', constraint: 'tasks_project_id_code_key' },
      );
      tasksRepository.save.mockRejectedValue(duplicate);

      await expect(
        service.create({ ...baseDto, code: 'EDI-001' } as any, {
          id: 'manager-1',
          role: 'manager',
        }),
      ).rejects.toBeInstanceOf(ConflictException);
    });

    it('tells the new assignee when a task is reassigned', async () => {
      tasksRepository.findOne.mockResolvedValue({
        id: 'task-1',
        code: 'EDI-001',
        title: 'Editar',
        projectId: 'project-1',
        assigneeId: 'worker-1',
        status: 'todo',
      });
      tasksRepository.save.mockImplementation(async (task: any) => task);

      await service.update(
        'task-1',
        { assigneeId: 'worker-2' },
        { id: 'manager-1', role: 'manager' },
      );

      const [saved] = notificationsRepository.save.mock.calls[0][0];
      expect(saved).toMatchObject({
        userId: 'worker-2',
        title: 'Tarea reasignada',
      });
    });
  });

  describe('closing a task with a handoff', () => {
    const doingTask = () => ({
      id: 'task-1',
      code: 'EDI-001',
      title: 'Editar',
      projectId: 'project-1',
      assigneeId: 'worker-1',
      activityType: 'edicion',
      priority: 'medium',
      estimatedHours: '2',
      status: 'doing',
      activeSeconds: 0,
      timerStartedAt: null,
    });

    beforeEach(() => {
      tasksRepository.save.mockImplementation(async (task: any) => ({
        id: task.id ?? 'task-next',
        ...task,
      }));
      tasksRepository.create.mockImplementation((input: any) => ({ ...input }));
    });

    it('keeps the project when the DTO carries omitted fields as undefined', async () => {
      tasksRepository.findOne.mockResolvedValue({
        id: 'task-1',
        projectId: 'project-1',
        title: 'Guion',
        activityType: 'creacion',
        status: 'done',
      });
      const dto = Object.assign(new UpdateTaskDto(), {
        status: 'done',
        handoffToUserId: 'worker-2',
      });
      Object.assign(dto, { projectId: undefined, title: undefined });

      await service.update('task-1', dto, {
        id: 'manager-1',
        role: 'manager',
      });

      expect(tasksRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({
          projectId: 'project-1',
          title: 'Continuacion de Guion',
        }),
      );
    });

    it('runs the whole close-and-handoff inside one transaction', async () => {
      tasksRepository.findOne.mockResolvedValue(doingTask());

      await service.update(
        'task-1',
        { status: 'done', handoffToUserId: 'worker-2' },
        { id: 'worker-1', role: 'worker' },
      );

      expect(tasksRepository.manager.transaction).toHaveBeenCalled();
      const titles = notificationsRepository.save.mock.calls.map(
        (call: any[]) => call[0].title,
      );
      expect(titles).toContain('Nueva tarea subsecuente asignada');
    });

    it('keeps the hours already logged today when it appends the handoff note', async () => {
      tasksRepository.findOne.mockResolvedValue(doingTask());
      const existing = {
        workedHours: '2.5',
        progressPercent: '60',
        comments: 'Avance',
      };
      taskUpdatesRepository.findOne.mockResolvedValue(existing);

      await service.update(
        'task-1',
        {
          status: 'done',
          handoffToUserId: 'worker-2',
          handoffMessage: 'Revisa audio',
        },
        { id: 'worker-1', role: 'worker' },
      );

      expect(existing.workedHours).toBe('2.5');
      expect(existing.progressPercent).toBe('100');
      expect(existing.comments).toContain('Revisa audio');
    });
  });

  it('does not touch the ledger when no timer was running', async () => {
    tasksRepository.findOne.mockResolvedValue({
      id: 'task-1',
      assigneeId: 'worker-1',
      status: 'todo',
      activeSeconds: 0,
      timerStartedAt: null,
    });
    tasksRepository.save.mockImplementation(async (task: any) => task);

    await service.update(
      'task-1',
      { status: 'done' },
      { id: 'worker-1', role: 'worker' },
    );

    expect(taskUpdatesRepository.save).not.toHaveBeenCalled();
  });

  it('accumulates active seconds when finishing a running task', async () => {
    const startedAt = new Date(Date.now() - 3000);
    tasksRepository.findOne.mockResolvedValue({
      id: 'task-1',
      assigneeId: 'worker-1',
      status: 'doing',
      activeSeconds: 0,
      timerStartedAt: startedAt,
    });
    tasksRepository.save.mockImplementation(async (task: any) => task);

    const result = await service.update(
      'task-1',
      { status: 'done' },
      { id: 'worker-1', role: 'worker' },
    );

    expect(result.timerStartedAt).toBeNull();
    expect(result.activeSeconds).toBeGreaterThanOrEqual(3);
    expect(result.completedAt).toBeInstanceOf(Date);
  });

  it('closes a task as not completed and records the previous assignee', async () => {
    tasksRepository.findOne.mockResolvedValue({
      id: 'task-1',
      code: 'TASK-1',
      title: 'Tarea pendiente',
      projectId: 'project-1',
      assigneeId: 'worker-1',
      status: 'doing',
      activeSeconds: 0,
      timerStartedAt: new Date(Date.now() - 2000),
    });
    tasksRepository.save.mockImplementation(async (task: any) => task);

    const result = await service.markNotCompleted(
      'task-1',
      { reason: 'No entregó el material solicitado' },
      { id: 'manager-1', role: 'manager' },
    );

    expect(result).toEqual(
      expect.objectContaining({
        status: 'done',
        completionOutcome: 'not_completed',
        timerStartedAt: null,
      }),
    );
    expect(result.completedAt).toBeInstanceOf(Date);
    expect(taskUpdatesRepository.create).toHaveBeenCalledWith(
      expect.objectContaining({
        taskId: 'task-1',
        userId: 'worker-1',
        blockerReason: 'No entregó el material solicitado',
      }),
    );
  });

  it('records non-completion and reassigns the task as pending', async () => {
    tasksRepository.findOne.mockResolvedValue({
      id: 'task-1',
      code: 'TASK-1',
      title: 'Tarea pendiente',
      projectId: 'project-1',
      assigneeId: 'worker-1',
      status: 'paused',
      activeSeconds: 30,
      timerStartedAt: null,
    });
    tasksRepository.save.mockImplementation(async (task: any) => task);
    usersRepository.findOne.mockImplementation(async ({ where }: any) => {
      if (where.id === 'worker-2') {
        return {
          id: 'worker-2',
          fullName: 'Responsable nuevo',
          isActive: true,
        };
      }
      return { id: 'manager-1', role: 'manager' };
    });

    const result = await service.markNotCompleted(
      'task-1',
      {
        reason: 'No respondió al seguimiento',
        reassignToUserId: 'worker-2',
      },
      { id: 'manager-1', role: 'manager' },
    );

    expect(result).toEqual(
      expect.objectContaining({
        assigneeId: 'worker-2',
        status: 'todo',
        completedAt: null,
        completionOutcome: null,
      }),
    );
    expect(taskUpdatesRepository.create).toHaveBeenCalledWith(
      expect.objectContaining({
        taskId: 'task-1',
        userId: 'worker-1',
        comments: expect.stringContaining('Responsable nuevo'),
      }),
    );
  });

  it('appends non-completion without replacing same-day history', async () => {
    const existingUpdate = {
      id: 'update-1',
      taskId: 'task-1',
      userId: 'worker-1',
      updateDate: '2026-01-01',
      workedHours: '2',
      progressPercent: '40',
      blockerReason: 'Faltó acceso',
      comments: 'Avance parcial',
    };
    tasksRepository.findOne.mockResolvedValue({
      id: 'task-1',
      code: 'TASK-1',
      title: 'Tarea pendiente',
      projectId: 'project-1',
      assigneeId: 'worker-1',
      status: 'todo',
      activeSeconds: 0,
      timerStartedAt: null,
    });
    tasksRepository.save.mockImplementation(async (task: any) => task);
    taskUpdatesRepository.findOne.mockResolvedValue(existingUpdate);

    await service.markNotCompleted(
      'task-1',
      { reason: 'No realizó la entrega final' },
      { id: 'manager-1', role: 'manager' },
    );

    expect(existingUpdate.blockerReason).toBe('Faltó acceso');
    expect(existingUpdate.comments).toContain('Avance parcial');
    expect(existingUpdate.comments).toContain('No realizó la entrega final');
    expect(taskUpdatesRepository.save).toHaveBeenCalledWith(existingUpdate);
  });

  it('links each following step in a chain to the previous task as parent', async () => {
    tasksRepository.create.mockImplementation((input) => ({ ...input }));
    tasksRepository.save.mockImplementation(async (task) => ({
      ...task,
      id: task.chainOrder === 1 ? 'task-1' : 'task-2',
    }));

    const result = await service.createChain(
      {
        projectId: 'project-1',
        steps: [
          {
            activityType: 'creacion',
            title: 'Paso 1',
            description: 'Primera tarea',
            assigneeId: 'user-1',
            status: 'todo',
            priority: 'medium',
            estimatedHours: 2,
          },
          {
            activityType: 'edicion',
            title: 'Paso 2',
            description: 'Siguiente tarea',
            assigneeId: 'user-2',
            status: 'blocked',
            priority: 'medium',
            estimatedHours: 3,
          },
        ],
      },
      { id: 'manager-1', role: 'manager' },
    );

    expect(result.tasks[0].parentTaskId).toBeUndefined();
    expect(result.tasks[1].parentTaskId).toBe('task-1');
    expect(tasksRepository.manager.transaction).toHaveBeenCalled();
  });

  describe('self-reported tasks', () => {
    const today = new Date().toLocaleDateString('en-CA', {
      timeZone: 'America/Mexico_City',
    });

    beforeEach(() => {
      tasksRepository.create.mockImplementation((input: any) => input);
      tasksRepository.save.mockImplementation(async (task: any) => ({
        id: 'task-9',
        ...task,
      }));
      usersRepository.findOne.mockResolvedValue({
        id: 'worker-1',
        fullName: 'Ana Ruiz',
      });
      usersRepository.find.mockResolvedValue([{ id: 'manager-1' }]);
    });

    it('creates an administrative task pending approval and notifies managers', async () => {
      const created = await service.selfReport(
        {
          projectId: 'project-1',
          title: 'Apoyo en inscripciones',
          description: 'Atendí dudas de alumnos',
          workDate: today,
          estimatedHours: 2,
          // A worker cannot pick the category: it is always administrativo.
          ...({ activityType: 'creacion' } as object),
        } as any,
        { id: 'worker-1', role: 'worker' },
      );

      expect(created).toMatchObject({
        activityType: 'administrativo',
        approvalStatus: 'pending',
        assigneeId: 'worker-1',
        createdBy: 'worker-1',
        status: 'done',
        completionOutcome: 'completed',
        dueDate: today,
        estimatedHours: '2',
      });
      expect(created.code).toMatch(/^ADM-/);
      expect(notificationsRepository.save).toHaveBeenCalledWith([
        expect.objectContaining({
          userId: 'manager-1',
          type: 'task_approval_requested',
        }),
      ]);
    });

    it('rejects a finished activity dated in the future', async () => {
      const future = new Date(Date.now() + 3 * 86400000)
        .toISOString()
        .slice(0, 10);
      await expect(
        service.selfReport(
          {
            projectId: 'project-1',
            title: 'X',
            description: 'Y',
            workDate: future,
            estimatedHours: 1,
            status: 'done',
          },
          { id: 'worker-1', role: 'worker' },
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('approves with the final category and a new code, and notifies the person', async () => {
      tasksRepository.findOne.mockResolvedValue({
        id: 'task-9',
        code: 'ADM-004',
        title: 'Apoyo',
        projectId: 'project-1',
        activityType: 'administrativo',
        estimatedHours: '2.00',
        assigneeId: 'worker-1',
        status: 'done',
        approvalStatus: 'pending',
      });
      tasksRepository.save.mockImplementation(async (task: any) => task);

      const result = await service.review(
        'task-9',
        { decision: 'approve', activityType: 'creacion', estimatedHours: 1.5 },
        'manager-1',
      );

      expect(result).toMatchObject({
        approvalStatus: 'approved',
        activityType: 'creacion',
        estimatedHours: '1.5',
        reviewedBy: 'manager-1',
      });
      expect(result.code).toMatch(/^CRE-/);
      expect(notificationsRepository.save).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: 'worker-1',
          type: 'task_approval_approved',
        }),
      );
    });

    it('requires a reason to reject and only reviews pending tasks', async () => {
      tasksRepository.findOne.mockResolvedValue({
        id: 'task-9',
        approvalStatus: 'pending',
      });
      await expect(
        service.review('task-9', { decision: 'reject' }, 'manager-1'),
      ).rejects.toBeInstanceOf(BadRequestException);

      tasksRepository.findOne.mockResolvedValue({
        id: 'task-9',
        approvalStatus: null,
      });
      await expect(
        service.review('task-9', { decision: 'approve' }, 'manager-1'),
      ).rejects.toBeInstanceOf(ConflictException);
    });

    it('does not let the author reclassify a pending task or touch a rejected one', async () => {
      tasksRepository.findOne.mockResolvedValue({
        id: 'task-9',
        projectId: 'project-1',
        assigneeId: 'lead-1',
        approvalStatus: 'pending',
      });
      await expect(
        service.update(
          'task-9',
          { activityType: 'creacion' },
          { id: 'lead-1', role: 'lead' },
        ),
      ).rejects.toBeInstanceOf(ForbiddenException);

      tasksRepository.findOne.mockResolvedValue({
        id: 'task-9',
        projectId: 'project-1',
        assigneeId: 'worker-1',
        approvalStatus: 'rejected',
      });
      await expect(
        service.update(
          'task-9',
          { status: 'doing' },
          { id: 'worker-1', role: 'worker' },
        ),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });
  });
});
