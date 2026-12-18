import { canAccessTaskAcademy, inferTaskAcademy } from './task-academy';

describe('task academy', () => {
  it('infers mathematics and Spanish without depending on accents', () => {
    expect(inferTaskAcademy({ code: 'MAT', name: 'Curso de Álgebra' })).toBe(
      'mathematics',
    );
    expect(inferTaskAcademy({ code: 'ESP', name: 'Comprensión lectora' })).toBe(
      'spanish',
    );
    expect(
      inferTaskAcademy({ code: 'SOP', name: 'Soporte de plataforma' }),
    ).toBe('other');
  });

  it('allows assigned subjects and makes other tasks visible to everyone', () => {
    expect(canAccessTaskAcademy(['Matemáticas'], 'mathematics')).toBe(true);
    expect(canAccessTaskAcademy(['Matemáticas'], 'spanish')).toBe(false);
    expect(canAccessTaskAcademy(['Matemáticas', 'Español'], 'spanish')).toBe(
      true,
    );
    expect(canAccessTaskAcademy([], 'other')).toBe(true);
  });
});
