export type TaskAcademy = 'mathematics' | 'spanish' | 'other';

type ProjectAcademySource = {
  code?: string | null;
  name?: string | null;
};

const normalize = (value: string) =>
  value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

const includesAny = (value: string, keywords: string[]) =>
  keywords.some((keyword) => value.includes(keyword));

export const inferTaskAcademy = (
  project?: ProjectAcademySource | null,
): TaskAcademy => {
  const text = normalize(`${project?.code ?? ''} ${project?.name ?? ''}`);

  if (
    includesAny(text, [
      'matematic',
      'algebra',
      'aritmet',
      'calculo',
      'estadistic',
      'geometr',
      'probabilidad',
      'trigonometr',
    ])
  ) {
    return 'mathematics';
  }

  if (
    includesAny(text, [
      'espanol',
      'comprension lectora',
      'gramatic',
      'habilidad verbal',
      'literatur',
      'redaccion',
    ])
  ) {
    return 'spanish';
  }

  return 'other';
};

export const canAccessTaskAcademy = (
  classSubjects: string[] | null | undefined,
  academy: TaskAcademy,
) => {
  if (academy === 'other') {
    return true;
  }

  const normalizedSubjects = (classSubjects ?? []).map(normalize);
  return academy === 'mathematics'
    ? normalizedSubjects.some((subject) => subject.includes('matematic'))
    : normalizedSubjects.some((subject) => subject.includes('espanol'));
};
