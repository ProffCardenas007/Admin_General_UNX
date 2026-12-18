import { NotFoundException } from '@nestjs/common';
import {
  applyImportedSessionBase,
  ImportsService,
  shouldRemoveStaleImportedSession,
} from './imports.service';

describe('ImportsService', () => {
  let service: ImportsService;
  let importsRepository: { findOne: jest.Mock };
  let importErrorsRepository: { find: jest.Mock };

  beforeEach(() => {
    importsRepository = { findOne: jest.fn() };
    importErrorsRepository = { find: jest.fn().mockResolvedValue([]) };

    // Only the repositories exercised here matter; the rest are not touched.
    const unused = {} as any;
    service = new ImportsService(
      importsRepository as any,
      importErrorsRepository as any,
      unused,
      unused,
      unused,
      unused,
      unused,
      unused,
      unused,
      unused,
    );
  });

  it('returns an import by id', async () => {
    importsRepository.findOne.mockResolvedValue({ id: 'imp-1', status: 'done' });

    await expect(service.getImportById('imp-1')).resolves.toEqual({
      id: 'imp-1',
      status: 'done',
    });
    expect(importsRepository.findOne).toHaveBeenCalledWith({ where: { id: 'imp-1' } });
  });

  it('404s when the import does not exist', async () => {
    importsRepository.findOne.mockResolvedValue(null);
    await expect(service.getImportById('missing')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('lists import errors in row order', async () => {
    await service.getImportErrors('imp-1');
    expect(importErrorsRepository.find).toHaveBeenCalledWith({
      where: { importId: 'imp-1' },
      order: { rowNumber: 'ASC' },
    });
  });

  it('updates imported fields without overwriting a manual coverage incidence', () => {
    const current = {
      courseId: 'old-course',
      subjectId: 'old-subject',
      teacherUserId: 'titular-1',
      classDate: '2026-12-18',
      startTime: '08:00',
      endTime: '09:00',
      classroom: 'Aula 1',
      notes: 'old',
      coverTeacherUserId: 'cover-1',
      coverageNote: 'Incapacidad',
    };

    applyImportedSessionBase(current, {
      courseId: 'new-course',
      subjectId: 'new-subject',
      teacherUserId: 'titular-2',
      classDate: '2026-12-18',
      startTime: '08:00',
      endTime: '09:00',
      classroom: 'Aula 2',
      notes: 'new',
    });

    expect(current).toMatchObject({
      courseId: 'new-course',
      teacherUserId: 'titular-2',
      coverTeacherUserId: 'cover-1',
      coverageNote: 'Incapacidad',
    });
  });

  it('keeps stale imported sessions that contain a manual coverage incidence', () => {
    expect(
      shouldRemoveStaleImportedSession({
        coverTeacherUserId: 'cover-1',
        coverageNote: 'Incapacidad',
      }),
    ).toBe(false);
    expect(
      shouldRemoveStaleImportedSession({
        coverTeacherUserId: null,
        coverageNote: 'Cambio extraordinario',
      }),
    ).toBe(false);
    expect(
      shouldRemoveStaleImportedSession({
        coverTeacherUserId: null,
        coverageNote: null,
      }),
    ).toBe(true);
  });
});
