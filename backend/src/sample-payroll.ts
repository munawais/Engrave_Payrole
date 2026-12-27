export function samplePayrollVisible(organizationId: string, env: NodeJS.ProcessEnv = process.env): boolean {
  if (env.NODE_ENV !== 'production') return true;
  return (env.SAMPLE_WORKSPACE_IDS || '').split(',').map(id => id.trim()).filter(Boolean).includes(organizationId);
}
