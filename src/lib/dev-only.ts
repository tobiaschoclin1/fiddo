// Bloquea endpoints/páginas de prueba en producción.
export function isProduction(): boolean {
  return process.env.NODE_ENV === 'production';
}
