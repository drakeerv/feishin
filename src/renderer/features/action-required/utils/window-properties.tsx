export const isLegacyAuth = () =>
    window.LEGACY_AUTHENTICATION === true || window.LEGACY_AUTHENTICATION === 'true';

export const isServerLock = () => window.SERVER_LOCK === true || window.SERVER_LOCK === 'true';

export const isSsoEnabled = () => window.SSO_ENABLED === true || window.SSO_ENABLED === 'true';
