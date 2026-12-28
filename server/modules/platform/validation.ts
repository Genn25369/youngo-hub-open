export type Input = Record<string, unknown>
export function fail(status: number, message: string): never {
  throw Object.assign(new Error(message), {
    status,
    code:
      status === 403 ? 'forbidden' : status === 409 ? 'conflict' : 'validation',
  })
}
export function text(
  input: Input,
  key: string,
  max = 200,
  required = true,
): string {
  const value = input[key]
  if (value === undefined && !required) return ''
  if (
    typeof value !== 'string' ||
    value.trim().length > max ||
    (required && !value.trim())
  )
    fail(400, `Check ${key}.`)
  return value.trim()
}
export function uuid(value: unknown): string {
  if (
    typeof value !== 'string' ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      value,
    )
  )
    fail(400, 'Invalid record identifier.')
  return value
}
