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

  it('shows who made the reservation to every user without exposing private details', async () => {
    const { service } = setup();
    const from = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const to = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);

    const result = await service.listReservations(
      from.toISOString(),
      to.toISOString(),
      { id: 'teacher-2', role: 'worker' },
    );

    expect(result).toEqual([
      expect.objectContaining({ reservedBy: 'Ana Pérez' }),
    ]);
    expect(result[0]).not.toHaveProperty('className');
    expect(result[0]).not.toHaveProperty('notes');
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

  it('does not let an administrative user create a reservation', async () => {
    const { service } = setup();

    await expect(
      service.createReservation(
        {
          resourceId: 'resource-1',
          startAt: futureStart.toISOString(),
          endAt: futureEnd.toISOString(),
        },
        { id: 'admin-1', role: 'administrative' },
      ),
    ).rejects.toThrow('El personal administrativo no puede apartar material');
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
      {} as never,
      dataSource as never,
    );

    await expect(service.deleteResource('resource-1')).rejects.toThrow(
      'No puedes eliminar un recurso con historial de reservas',
    );
    expect(manager.remove).not.toHaveBeenCalled();
  });

  it('stores a print request with its temporary file', async () => {
    const printRequestsRepository = {
      create: jest.fn((value) => value),
      save: jest.fn((value) =>
        Promise.resolve({
          ...value,
          id: 'print-1',
          createdAt: new Date('2026-12-15T18:00:00.000Z'),
        }),
      ),
    };
    const service = new AcademicReservationsService(
      {} as never,
      {} as never,
      printRequestsRepository as never,
      {} as never,
    );
    const file = {
      originalname: 'guia.pdf',
      mimetype: 'application/pdf',
      size: 4,
      buffer: Buffer.from('test'),
    };

    await expect(
      service.createPrintRequest(
        file,
        { quantity: 20, neededBy: '2099-12-20' },
        { id: 'teacher-1', role: 'worker' },
      ),
    ).resolves.toEqual(
      expect.objectContaining({
        id: 'print-1',
        fileName: 'guia.pdf',
        fileSize: 4,
        neededBy: '2099-12-20',
        quantity: 20,
      }),
    );
    expect(printRequestsRepository.create).toHaveBeenCalledWith(
      expect.objectContaining({
        requestedById: 'teacher-1',
        fileData: file.buffer,
        neededBy: '2099-12-20',
      }),
    );
  });

  it('rejects a print request needed in the past', async () => {
    const printRequestsRepository = {
      create: jest.fn(),
      save: jest.fn(),
    };
    const service = new AcademicReservationsService(
      {} as never,
      {} as never,
      printRequestsRepository as never,
      {} as never,
    );

    await expect(
      service.createPrintRequest(
        {
          originalname: 'guia.pdf',
          mimetype: 'application/pdf',
          size: 4,
          buffer: Buffer.from('test'),
        },
        { quantity: 20, neededBy: '2000-01-01' },
        { id: 'teacher-1', role: 'worker' },
      ),
    ).rejects.toThrow('La fecha requerida no puede estar en el pasado');
    expect(printRequestsRepository.save).not.toHaveBeenCalled();
  });

  it('deletes the file when a print request is completed', async () => {
    const request = { id: 'print-1', fileName: 'guia.pdf' };
    const printRequestsRepository = {
      findOne: jest.fn().mockResolvedValue(request),
      remove: jest.fn().mockResolvedValue(request),
    };
    const service = new AcademicReservationsService(
      {} as never,
      {} as never,
      printRequestsRepository as never,
      {} as never,
    );

    await expect(service.completePrintRequest('print-1')).resolves.toEqual({
      id: 'print-1',
    });
    expect(printRequestsRepository.remove).toHaveBeenCalledWith(request);
  });
});
