const COLOR_STYLES = [
  "border-black/70 bg-blue-200/90",
  "border-black/70 bg-orange-200/90",
  "border-black/70 bg-emerald-200/90",
  "border-black/70 bg-violet-200/90",
  "border-black/70 bg-rose-200/90",
  "border-black/70 bg-yellow-200/90",
  "border-black/70 bg-red-200/90",
  "border-black/70 bg-cyan-200/90",
  "border-black/70 bg-indigo-200/90",
  "border-black/70 bg-teal-200/90",
  "border-black/70 bg-lime-200/90",
  "border-black/70 bg-fuchsia-200/90",
  "border-black/70 bg-sky-200/90",
  "border-black/70 bg-amber-200/90",
  "border-black/70 bg-purple-200/90",
  "border-black/70 bg-pink-200/90",
] as const;

const FAMILY_DEFINITIONS = [
  { key: "integral", label: "Integral", colorIndex: 0, matches: (value: string) => /\bintegral\b/.test(value) },
  { key: "exponencial", label: "Exponencial", colorIndex: 1, matches: (value: string) => /\bexponencial\b/.test(value) },
  { key: "asesorias", label: "Asesorías", colorIndex: 2, matches: (value: string) => /\basesorias?\b/.test(value) },
  { key: "taller", label: "Taller", colorIndex: 3, matches: (value: string) => /\btaller\b/.test(value) },
  { key: "radical", label: "Radical", colorIndex: 4, matches: (value: string) => /\bradical\b/.test(value) },
  {
    key: "regularizacion",
    label: "Regularización",
    colorIndex: 5,
    matches: (value: string) => /\bregularizacion\b/.test(value) || /^reg(?:\.|\s|$)/.test(value),
  },
  {
    key: "aplicacion",
    label: "Aplicación",
    colorIndex: 7,
    matches: (value: string) => value.startsWith("aplicacion"),
  },
  {
    key: "exani",
    label: "EXANI",
    colorIndex: 6,
    matches: (value: string) => value.startsWith("exani") || value.startsWith("30 preguntas exani"),
  },
  { key: "50-plus", label: "50+", colorIndex: 8, matches: (value: string) => value.startsWith("50+") },
  { key: "absoluto", label: "Absoluto", colorIndex: 9, matches: (value: string) => value.startsWith("absoluto") },
  { key: "temas", label: "Temas", colorIndex: 10, matches: (value: string) => value.startsWith("temas") },
  { key: "circulo", label: "Círculo", colorIndex: 11, matches: (value: string) => value.startsWith("circulo") },
  { key: "ejercicios", label: "Ejercicios", colorIndex: 12, matches: (value: string) => value.startsWith("ejercicios") },
  { key: "manual", label: "Manual", colorIndex: 13, matches: (value: string) => value.startsWith("manual") },
  { key: "repaso", label: "Repaso", colorIndex: 14, matches: (value: string) => value.startsWith("repaso") },
  { key: "tepa", label: "TEPA", colorIndex: 15, matches: (value: string) => value.startsWith("tepa") },
] as const;

export type ClassScheduleColor = {
  key: string;
  label: string;
  className: string;
};

function normalizeClassName(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();
}

function colorIndex(value: string) {
  return [...value].reduce((total, character) => total + character.charCodeAt(0), 0) % COLOR_STYLES.length;
}

export function classScheduleColor(courseName: string, subjectName = ""): ClassScheduleColor {
  const normalizedCourseName = normalizeClassName(courseName);
  const definition = FAMILY_DEFINITIONS.find((family) => family.matches(normalizedCourseName));

  if (definition) {
    return {
      key: definition.key,
      label: definition.label,
      className: COLOR_STYLES[definition.colorIndex],
    };
  }

  const fallbackSource = normalizedCourseName || normalizeClassName(subjectName) || "otra";
  const key = fallbackSource.split(/\s+/)[0];
  const originalLabel = (courseName.trim() || subjectName.trim() || "Otra").split(/\s+/)[0];

  return {
    key,
    label: originalLabel,
    className: COLOR_STYLES[colorIndex(key)],
  };
}
