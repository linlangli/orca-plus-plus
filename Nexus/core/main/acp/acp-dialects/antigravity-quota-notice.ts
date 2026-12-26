// agy's notice lines, e.g. "<warning sign> Individual quota reached. Please upgrade your
// subscription to increase your limits. Resets in 2h30m0s." The bundle must stay ASCII, so the
// sign is escaped. Only these leads are agy's: other warning prose naming quota is the model's.
const QUOTA_NOTICE_LEAD =
  /^\u26a0 (?:Individual quota reached|You have exhausted your (?:quota|capacity) on this model)\b/
// agy's lines are far shorter; a longer chunk is the model's reply.
const MAX_NOTICE_LENGTH = 2_048

/** A reply chunk that is wholly agy's notice that the account or model ran out of quota. */
export function isAntigravityQuotaNotice(text: string): boolean {
  if (text.length > MAX_NOTICE_LENGTH) {
    return false
  }
  const line = text.trim()
  return !line.includes('\n') && QUOTA_NOTICE_LEAD.test(line)
}
