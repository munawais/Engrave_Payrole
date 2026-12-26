import { BadRequestException } from '@nestjs/common';
export function parseDate(value: string, label = 'date'): Date {
  const parsed = typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T00:00:00.000Z`) : new Date(NaN);
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) throw new BadRequestException(`A valid ${label} is required`);
  return parsed;
}
