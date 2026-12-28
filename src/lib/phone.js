import { AsYouType, parsePhoneNumberFromString } from 'libphonenumber-js/min'

export function formatPhoneWhileTyping(value, countryCode) {
  const supplied = String(value || '')
  if (!supplied.replaceAll('+', '').trim()) return '+ '

  const international = supplied.trimStart().startsWith('+')
  const raw = international
    ? `+${supplied.replaceAll('+', '').trimStart()}`
    : supplied
  const formatted = new AsYouType(
    international ? undefined : countryCode || undefined,
  ).input(raw)
  return international ? `+ ${formatted.slice(1).trimStart()}` : formatted
}

export function normalizePhone(value, countryCode) {
  const raw = String(value || '').trim()
  if (!raw || !/\d/.test(raw)) return ''

  const parsed = parsePhoneNumberFromString(raw, countryCode || undefined)
  return parsed?.isValid() ? parsed.number : raw
}
