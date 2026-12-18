import {
  ClassPlanningService,
  classifyCourseActivity,
  classifyCourseProgram,
} from './class-planning.service';

describe('class hour classification', () => {
  it('classifies explicit EXANI courses separately from the PAA workbook default', () => {
    expect(
      classifyCourseProgram({
        code: 'Curso',
        name: '30 Preguntas EXANI',
      }),
    ).toBe('EXANI-II');
    expect(
      classifyCourseProgram({
        code: 'Curso',
        name: 'Taller de Comprensión de Textos',
      }),
    ).toBe('PAA');
  });

  it('distinguishes every teaching activity used by the imported schedule', () => {
    expect(
      classifyCourseActivity({ code: 'Curso', name: 'Taller PAA' }),
    ).toBe('Clase regular');
    expect(
      classifyCourseActivity({
        code: 'Regularización',
        name: 'Regularización 1',
      }),
    ).toBe('Regularización');
    expect(
      classifyCourseActivity({ code: 'Asesorías', name: 'Asesorías EXANI' }),
    ).toBe('Asesoría');
    expect(
      classifyCourseActivity({
        code: 'Examen',
        name: 'Aplicación Examen A PAA',
      }),
    ).toBe('Aplicación de examen');
    expect(
      classifyCourseActivity({
        code: 'Examen',
        name: 'Aplicación y Explicación Examen A PAA',
      }),
    ).toBe('Explicación de examen');
  });

  it('attributes covered class hours to the person who actually covers them', async () => {
    const queryBuilder = {
      andWhere: jest.fn().mockReturnThis(),
      getMany: jest.fn().mockResolvedValue([
        {
          id: 'session-1',
          courseId: 'course-1',
          subjectId: 'subject-1',
          teacherUserId: 'titular-1',
          coverTeacherUserId: null,
          startTime: '08:00',
          endTime: '09:00',
        },
        {
          id: 'session-2',
          courseId: 'course-1',
          subjectId: 'subject-1',
          teacherUserId: 'titular-1',
          coverTeacherUserId: 'cover-1',
          startTime: '09:00',
          endTime: '10:30',
        },
      ]),
    };
    const service = new ClassPlanningService(
      {
        find: jest.fn().mockResolvedValue([
          { id: 'course-1', code: 'Curso', name: 'Taller PAA' },
        ]),
      } as never,
      {
        find: jest.fn().mockResolvedValue([
          { id: 'subject-1', name: 'Matemáticas' },
        ]),
      } as never,
      { createQueryBuilder: jest.fn().mockReturnValue(queryBuilder) } as never,
      {} as never,
      {} as never,
    );

    await expect(
      service.getSessionHours({
        from: '2026-12-01',
        to: '2026-12-31',
      }),
    ).resolves.toEqual([
      expect.objectContaining({
        userId: 'cover-1',
        classHours: 1.5,
        sessionsCount: 1,
      }),
      expect.objectContaining({
        userId: 'titular-1',
        classHours: 1,
        sessionsCount: 1,
      }),
    ]);
  });
});
