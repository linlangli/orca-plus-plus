import { isRecord } from '../validation/record'
export type MobilePushFilter = {
  onlyWhenDesktopAway?: boolean
  onlyWhenAgentNeedsInput?: boolean
  sound?: boolean
  /** The phone app keeps its icon count current, so it can be sent one. */
  badge?: boolean
}

export const MOBILE_PUSH_TOKEN_DIGEST_MAX_CHARS = 128

/** Persisted on the paired DeviceEntry so a host restart can push without the phone re-registering. */
export type MobilePushRegistration = {
  registrationId: string
  filter: MobilePushFilter
  expiresAt: number
  /** Same phone token, same digest on every host, so a mirroring host can tell which phones the owning host pushes. */
  tokenDigest?: string
}

function parseFilter(value: unknown): MobilePushFilter | null {
  if (!isRecord(value)) {
    return null
  }
  const filter = value
  if (
    (filter.onlyWhenDesktopAway !== undefined && typeof filter.onlyWhenDesktopAway !== 'boolean') ||
    (filter.onlyWhenAgentNeedsInput !== undefined &&
      typeof filter.onlyWhenAgentNeedsInput !== 'boolean') ||
    (filter.sound !== undefined && typeof filter.sound !== 'boolean') ||
    (filter.badge !== undefined && typeof filter.badge !== 'boolean')
  ) {
    return null
  }
  return {
    ...(typeof filter.onlyWhenDesktopAway === 'boolean'
      ? { onlyWhenDesktopAway: filter.onlyWhenDesktopAway }
      : {}),
    ...(typeof filter.onlyWhenAgentNeedsInput === 'boolean'
      ? { onlyWhenAgentNeedsInput: filter.onlyWhenAgentNeedsInput }
      : {}),
    ...(typeof filter.sound === 'boolean' ? { sound: filter.sound } : {}),
    ...(typeof filter.badge === 'boolean' ? { badge: filter.badge } : {})
  }
}

/** Invalid persisted registration means no push for this device, without failing the registry load. */
export function parseMobilePushRegistration(value: unknown): MobilePushRegistration | undefined {
  if (!isRecord(value)) {
    return undefined
  }
  const registration = value
  const filter = parseFilter(registration.filter)
  if (
    typeof registration.registrationId !== 'string' ||
    registration.registrationId.length === 0 ||
    !filter ||
    typeof registration.expiresAt !== 'number' ||
    !Number.isFinite(registration.expiresAt)
  ) {
    return undefined
  }
  return {
    registrationId: registration.registrationId,
    filter,
    expiresAt: registration.expiresAt,
    ...(typeof registration.tokenDigest === 'string' &&
    registration.tokenDigest.length > 0 &&
    registration.tokenDigest.length <= MOBILE_PUSH_TOKEN_DIGEST_MAX_CHARS
      ? { tokenDigest: registration.tokenDigest }
      : {})
  }
}
