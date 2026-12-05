/** Clave única de un terreno en el cliente: la clave del lote puede repetirse entre proyectos. */
export function terrenoKey(proyectoId: string, idTerreno: string): string {
  return `${proyectoId}:${idTerreno}`;
}
