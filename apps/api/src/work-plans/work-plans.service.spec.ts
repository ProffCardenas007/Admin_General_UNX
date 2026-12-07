import { WorkPlansService } from './work-plans.service';

const actor = { id: 'boss', role: 'manager' as const };

function setup(task: Record<string, unknown>) {
  const cell = {
    id: 'c',
    rowId: 'r',
    taskId: 't',
    status: 'assigned',
    endDate: '2026-11-20',
    suggestedAssignee: 'Ana',
  };
  const repo = (value: unknown) => ({
    findOne: jest.fn().mockResolvedValue(value),
    save: jest.fn((entity: unknown) => Promise.resolve(entity)),
    update: jest.fn(),
  });
  const update = jest.fn();
  const service = new WorkPlansService(
    repo({ id: 'p' }) as never,
    repo(null) as never,
    repo({ id: 's', planId: 'p' }) as never,
    repo({ id: 'r', sectionId: 's' }) as never,
    repo(cell) as never,
    repo(null) as never,
    repo({ id: 'u2', fullName: 'Luis' }) as never,
    repo({ id: 't', assigneeId: 'u1', ...task }) as never,
    { update } as never,
  );
  return { service, update };
}

describe('updateCellTask', () => {
  it('restarts a running task when it is reassigned', async () => {
    const { service, update } = setup({ status: 'doing' });
    const saved = await service.updateCellTask(
      'c',
      { assigneeId: 'u2', dueDate: '2026-11-27' },
      actor,
    );
    expect(update).toHaveBeenCalledWith(
      't',
      { assigneeId: 'u2', dueDate: '2026-11-27', status: 'todo' },
      actor,
    );
    expect(saved.suggestedAssignee).toBe('Luis');
    expect(saved.endDate).toBe('2026-11-27');
  });

  it('keeps the status when only the deadline changes', async () => {
    const { service, update } = setup({ status: 'doing' });
    await service.updateCellTask('c', { dueDate: '2026-11-27' }, actor);
    expect(update).toHaveBeenCalledWith('t', { dueDate: '2026-11-27' }, actor);
  });

  it('rejects changes to a completed task', async () => {
    const { service, update } = setup({
      status: 'done',
      completionOutcome: 'completed',
    });
    await expect(
      service.updateCellTask('c', { assigneeId: 'u2' }, actor),
    ).rejects.toThrow('finalizada');
    expect(update).not.toHaveBeenCalled();
  });
});

describe('renaming a plan', () => {
  function setupRename(projectName: string, duplicate: unknown = null) {
    const plan = { id: 'p', name: 'Álgebra', projectId: 'pr', ownerId: 'boss' };
    const project = { id: 'pr', name: projectName, status: 'active' };
    const query = {
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      getOne: jest.fn().mockResolvedValue(duplicate),
    };
    const plans = {
      findOne: jest.fn().mockResolvedValue(plan),
      save: jest.fn(),
    };
    const projects = {
      findOne: jest.fn().mockResolvedValue(project),
      save: jest.fn(),
      createQueryBuilder: jest.fn(() => query),
    };
    const unused = {} as never;
    const service = new WorkPlansService(
      plans as never,
      unused,
      unused,
      unused,
      unused,
      projects as never,
      unused,
      unused,
      unused,
    );
    jest.spyOn(service as any, 'load').mockResolvedValue(plan);
    return { service, plans, projects, project };
  }

  it('renames the project that shares its name', async () => {
    const { service, projects, project } = setupRename('Álgebra');
    await service.update('p', { name: 'Geometría' }, actor);
    expect(project.name).toBe('Geometría');
    expect(projects.save).toHaveBeenCalledWith(project);
  });

  it('leaves a project with its own name untouched', async () => {
    const { service, projects } = setupRename('Cartera 2026');
    await service.update('p', { name: 'Geometría' }, actor);
    expect(projects.save).not.toHaveBeenCalled();
  });

  it('rejects a name already used by another project', async () => {
    const { service, plans, projects } = setupRename('Álgebra', { id: 'x' });
    await expect(
      service.update('p', { name: 'Geometría' }, actor),
    ).rejects.toThrow('Ya existe');
    expect(plans.save).not.toHaveBeenCalled();
    expect(projects.save).not.toHaveBeenCalled();
  });
});
