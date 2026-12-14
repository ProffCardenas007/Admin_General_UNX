import { AcademicReservationsService } from './academic-reservations.service';

describe('AcademicReservationsService administrative access', () => {
  const futureStart = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  const futureEnd = new Date(futureStart.getTime() + 60 * 60 * 1000);
  const reservation = {
    id: 'reservation-1',
    resourceId: 'resource-1',
    userId: 'teacher-1',
    startAt: futureStart,
    endAt: futureEnd,
    className: 'Matemáticas',
    notes: 'Entregar control',
    status: 'confirmed',
    resource: { name: 'Pantalla' },
    user: { fullName: 'Ana Pérez' },
  };

  const setup = () => {
    const reservationsRepository = {
      find: jest.fn().mockResolvedValue([reservation]),
      findOne: jest.fn().mockResolvedValue({ ...reservation }),
      save: jest.fn((value) => Promise.resolve(value)),
    };
    const service = new AcademicReservationsService(
      {} as never,
      reservationsRepository as never,
      {} as never,
    );
    return { service, reservationsRepository };
  };

  it('shows all reservation details to an administrative user', async () => {
    const { service } = setup();
    const from = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const to = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);

    await expect(
      service.listReservations(
        from.toISOString(),
        to.toISOString(),
        { id: 'admin-1', role: 'administrative' },
      ),
    ).resolves.toEqual([
      expect.objectContaining({
        className: 'Matemáticas',
        notes: 'Entregar control',
        reservedBy: 'Ana Pérez',
      }),
    ]);
  });

  it('lets an administrative user cancel another user reservation', async () => {
    const { service, reservationsRepository } = setup();

    await expect(
      service.cancelReservation('reservation-1', {
        id: 'admin-1',
        role: 'administrative',
      }),
    ).resolves.toEqual({
      id: 'reservation-1',
      status: 'cancelled',
    });
    expect(reservationsRepository.save).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'cancelled' }),
    );
  });

  it('updates the site assigned to an existing resource', async () => {
    const resource = {
      id: 'resource-1',
      name: 'Pantalla',
      location: null,
      quantity: 1,
      isActive: true,
    };
    const manager = {
      findOne: jest.fn().mockResolvedValue(resource),
      save: jest.fn((value) => Promise.resolve(value)),
    };
    const dataSource = {
      transaction: jest.fn((callback) => callback(manager)),
    };
    const service = new AcademicReservationsService(
      {} as never,
      {} as never,
      dataSource as never,
    );

    await expect(
      service.updateResource('resource-1', { location: 'Medicina' }),
    ).resolves.toEqual(expect.objectContaining({ location: 'Medicina' }));
    expect(manager.save).toHaveBeenCalledWith(
      expect.objectContaining({ location: 'Medicina' }),
    );
  });

  it('renames an existing resource', async () => {
    const resource = {
      id: 'resource-1',
      name: 'Pantalla',
      location: 'López Cotilla',
      quantity: 1,
      isActive: true,
    };
    const manager = {
      findOne: jest.fn().mockResolvedValue(resource),
      save: jest.fn((value) => Promise.resolve(value)),
    };
    const dataSource = {
      transaction: jest.fn((callback) => callback(manager)),
    };
    const service = new AcademicReservationsService(
      {} as never,
      {} as never,
      dataSource as never,
    );

    await expect(
      service.updateResource('resource-1', { name: 'Pantalla principal' }),
    ).resolves.toEqual(
      expect.objectContaining({ name: 'Pantalla principal' }),
    );
  });

  it('deletes a resource without reservation history', async () => {
    const resource = { id: 'resource-1', name: 'Pantalla' };
    const manager = {
      findOne: jest.fn().mockResolvedValue(resource),
      count: jest.fn().mockResolvedValue(0),
      remove: jest.fn().mockResolvedValue(resource),
    };
    const dataSource = {
      transaction: jest.fn((callback) => callback(manager)),
    };
    const service = new AcademicReservationsService(
      {} as never,
      {} as never,
      dataSource as never,
    );

    await expect(service.deleteResource('resource-1')).resolves.toEqual({
      id: 'resource-1',
    });
    expect(manager.remove).toHaveBeenCalledWith(resource);
  });

  it('preserves resources that have reservation history', async () => {
    const resource = { id: 'resource-1', name: 'Pantalla' };
    const manager = {
      findOne: jest.fn().mockResolvedValue(resource),
      count: jest.fn().mockResolvedValue(1),
      remove: jest.fn(),
    };
    const dataSource = {
      transaction: jest.fn((callback) => callback(manager)),
    };
    const service = new AcademicReservationsService(
      {} as never,
      {} as never,
      dataSource as never,
    );

    await expect(service.deleteResource('resource-1')).rejects.toThrow(
      'No puedes eliminar un recurso con historial de reservas',
    );
    expect(manager.remove).not.toHaveBeenCalled();
  });
});
