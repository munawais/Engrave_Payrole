export const AUTH_NOTICE_KEY = 'engrave.signInNotice';

export function authNotice(payload: unknown): string | undefined {
  if (!payload || typeof payload !== 'object' || !('code' in payload)) return;
  switch (payload.code) {
    case 'WORKSPACE_INACTIVE': return 'Your workspace has been deactivated. Please contact the platform administrator.';
    case 'ACCOUNT_INACTIVE': return 'Your account has been deactivated. Please contact your workspace administrator.';
    case 'SESSION_REVOKED': return 'Your session has ended. Please sign in again.';
  }
}
