/**
 * Patrón "contiene" listo para interpolar en `.or()`, con el texto tomado literal.
 *
 * Dos escapes, en este orden: comodines de LIKE (`%`, `_`, `\`) y después las
 * comillas de PostgREST, sin las cuales `,` `.` `(` `)` añadirían condiciones.
 */
export function containsPattern(term: string): string {
  const like = `%${term.replace(/[\\%_]/g, '\\$&')}%`;
  return `"${like.replace(/[\\"]/g, '\\$&')}"`;
}
