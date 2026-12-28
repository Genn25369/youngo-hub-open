// The worker evaluates whole UTC hours. Convert the next occurrence,
// including any change of local day or daylight-saving offset.
export function nextDigestSlot(day, hour, now = new Date()) {
  const slot = new Date(now)
  slot.setUTCHours(hour, 0, 0, 0)
  slot.setUTCDate(slot.getUTCDate() + ((day - slot.getUTCDay() + 7) % 7))
  if (slot <= now) slot.setUTCDate(slot.getUTCDate() + 7)
  return slot
}
