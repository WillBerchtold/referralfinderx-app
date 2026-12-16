export const CODE_LENGTH = 6

/** Six digits, no spaces -- authenticator apps show groups and people paste them. */
export const normalizeCode = (raw: string) => raw.replace(/\D/g, '').slice(0, CODE_LENGTH)
