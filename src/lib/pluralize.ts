/**
 * Russian pluralization helper.
 * pluralize(1, 'задание', 'задания', 'заданий') → '1 задание'
 * pluralize(3, 'задание', 'задания', 'заданий') → '3 задания'
 * pluralize(5, 'задание', 'задания', 'заданий') → '5 заданий'
 */
export function pluralize(n: number, one: string, few: string, many: string): string {
  const abs = Math.abs(n);
  const mod10 = abs % 10;
  const mod100 = abs % 100;
  if (mod100 >= 11 && mod100 <= 19) return `${n} ${many}`;
  if (mod10 === 1) return `${n} ${one}`;
  if (mod10 >= 2 && mod10 <= 4) return `${n} ${few}`;
  return `${n} ${many}`;
}

/** Common Russian noun forms used across the app */
export const ru = {
  assignment: (n: number) => pluralize(n, 'задание', 'задания', 'заданий'),
  student: (n: number) => pluralize(n, 'ученик', 'ученика', 'учеников'),
  teacher: (n: number) => pluralize(n, 'учитель', 'учителя', 'учителей'),
  class: (n: number) => pluralize(n, 'класс', 'класса', 'классов'),
  exercise: (n: number) => pluralize(n, 'упражнение', 'упражнения', 'упражнений'),
  gap: (n: number) => pluralize(n, 'пропуск', 'пропуска', 'пропусков'),
  request: (n: number) => pluralize(n, 'запрос', 'запроса', 'запросов'),
  publication: (n: number) => pluralize(n, 'публикация', 'публикации', 'публикаций'),
  attempt: (n: number) => pluralize(n, 'попытка', 'попытки', 'попыток'),
  pair: (n: number) => pluralize(n, 'пара', 'пары', 'пар'),
  question: (n: number) => pluralize(n, 'вопрос', 'вопроса', 'вопросов'),
  variant: (n: number) => pluralize(n, 'вариант', 'варианта', 'вариантов'),
};
