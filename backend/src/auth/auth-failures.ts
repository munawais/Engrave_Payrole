const messages = {
  WORKSPACE_INACTIVE: 'Your workspace has been deactivated. Please contact the platform administrator.',
  ACCOUNT_INACTIVE: 'Your account has been deactivated. Please contact your workspace administrator.',
  SESSION_REVOKED: 'Your session has ended. Please sign in again.',
} as const;

export function authFailure(code: keyof typeof messages, statusCode: 401 | 403 = 401) {
  return { statusCode, error: statusCode === 403 ? 'Forbidden' : 'Unauthorized', code, message: messages[code] };
}
