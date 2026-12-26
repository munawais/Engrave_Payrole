export function validateEnvironment(env: Record<string, unknown>) {
  if (typeof env.DATABASE_URL !== 'string' || !/^postgres(ql)?:\/\//.test(env.DATABASE_URL)) {
    throw new Error('DATABASE_URL must be a PostgreSQL connection URL');
  }
  if (typeof env.JWT_SECRET !== 'string' || env.JWT_SECRET.length < 32) throw new Error('JWT_SECRET must contain at least 32 characters');
  const port = Number(env.PORT ?? 3001);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('PORT must be between 1 and 65535');
  return { ...env, PORT: port };
}
