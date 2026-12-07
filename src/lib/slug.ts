/** "Lomas del Valle 2" -> "lomas-del-valle-2" (formato que exige la tabla proyectos). */
export function slugDe(nombre: string): string {
  const s = nombre
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 100)
    .replace(/-+$/g, '');
  return s || 'proyecto';
}
