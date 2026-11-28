export const unitsPrimaryKeyConstraint = 'PK_units';

export const unitFieldLimits = {
  name: {
    minLength: 2,
    maxLength: 120,
  },
} as const;

export const unitDefaults = {
  timezone: 'America/Sao_Paulo',
  closingTime: '03:00',
} as const;

export const unitValidationMessages = {
  invalidTimezone: 'timezone deve ser um fuso horário IANA válido.',
} as const;

export const unitsErrorMessages = {
  unityNotFound: 'Unidade não encontrada.',
  settingsAccessDenied: 'INSUFFICIENT_PERMISSION',
  versionConflict: 'UNIT_VERSION_CONFLICT',
};
