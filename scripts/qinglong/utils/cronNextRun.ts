const MONTH_NAMES: Record<string, number> = {
  jan: 1,
  feb: 2,
  mar: 3,
  apr: 4,
  may: 5,
  jun: 6,
  jul: 7,
  aug: 8,
  sep: 9,
  oct: 10,
  nov: 11,
  dec: 12,
}

const WEEKDAY_NAMES: Record<string, number> = {
  sun: 0,
  mon: 1,
  tue: 2,
  wed: 3,
  thu: 4,
  fri: 5,
  sat: 6,
}

const ALIASES: Record<string, string> = {
  "@yearly": "0 0 0 1 1 *",
  "@annually": "0 0 0 1 1 *",
  "@monthly": "0 0 0 1 * *",
  "@weekly": "0 0 0 * * 0",
  "@daily": "0 0 0 * * *",
  "@midnight": "0 0 0 * * *",
  "@hourly": "0 0 * * * *",
  "@minutely": "0 * * * * *",
}

const MAX_SEARCH_DAYS = 366 * 8

type FieldSpec = {
  min: number
  max: number
  names?: Record<string, number>
}

const FIELD_SPECS: FieldSpec[] = [
  { min: 0, max: 59 },
  { min: 0, max: 59 },
  { min: 0, max: 23 },
  { min: 1, max: 31 },
  { min: 1, max: 12, names: MONTH_NAMES },
  { min: 0, max: 7, names: WEEKDAY_NAMES },
]

type ParsedField = {

  values: Set<number>

  wildcard: boolean
}

function parseValue(text: string, spec: FieldSpec): number | null {
  const named = spec.names?.[text]
  if (named !== undefined) return named
  if (!/^\d+$/.test(text)) return null
  const value = Number(text)
  return value >= spec.min && value <= spec.max ? value : null
}

function expandAtom(
  atom: string,
  spec: FieldSpec,
  isDayOfWeek: boolean,
): number[] | null {
  const segments = atom.split("/")
  if (segments.length > 2) return null

  const step = segments.length === 2 ? Number(segments[1]) : 1
  if (!Number.isInteger(step) || step <= 0) return null

  const head = segments[0]

  if (segments.length === 1 && head !== "*" && head !== "?") {
    const low = head.includes("-") ? null : parseValue(head, spec)
    if (low !== null) return [isDayOfWeek ? low % 7 : low]
    if (!head.includes("-")) return null
  }

  let from: number
  let to: number

  if (head === "*" || head === "?") {
    from = spec.min
    to = spec.max
  } else if (head.includes("-")) {
    const [lowText, highText] = head.split("-")
    const low = parseValue(lowText, spec)
    let high = parseValue(highText, spec)
    if (low === null || high === null) return null

    if (isDayOfWeek && high === 0 && low >= 1 && low <= 6) {
      high = 7
    }
    if (low > high) return null
    from = low
    to = high
  } else {
    const single = parseValue(head, spec)
    if (single === null) return null

    from = single
    to = spec.max
  }

  const expanded: number[] = []
  for (let value = from; value <= to; value += step) {
    if (isDayOfWeek && value === 7 && !expanded.includes(0)) {
      expanded.push(0)
    }
    if (!expanded.includes(value)) expanded.push(value)
  }

  return expanded
}

function parseField(source: string, spec: FieldSpec, fieldIndex: number): ParsedField | null {
  const text = source.trim().toLowerCase()
  if (!text) return null

  const isDayOfWeek = fieldIndex === 5

  if (!isDayOfWeek && fieldIndex !== 3 && text.includes("?")) return null

  const expanded: number[] = []

  for (const atom of text.split(",")) {
    if (!atom) return null
    const values = expandAtom(atom, spec, isDayOfWeek)
    if (!values) return null
    expanded.push(...values)
  }

  const wildcardSize = spec.max - spec.min + 1
  return {
    values: new Set(expanded),
    wildcard: expanded.length === wildcardSize,
  }
}

function matchesWeekday(field: ParsedField, weekday: number): boolean {
  return field.values.has(weekday) || (weekday === 0 && field.values.has(7))
}

function matchesDay(
  date: Date,
  month: ParsedField,
  dayOfMonth: ParsedField,
  dayOfWeek: ParsedField,
): boolean {
  if (!month.values.has(date.getMonth() + 1)) return false

  const domMatched = dayOfMonth.values.has(date.getDate())
  const dowMatched = matchesWeekday(dayOfWeek, date.getDay())

  if (dayOfMonth.wildcard && dayOfWeek.wildcard) return true
  if (dayOfMonth.wildcard) return dowMatched
  if (dayOfWeek.wildcard) return domMatched
  return domMatched || dowMatched
}

function sortedValues(field: ParsedField): number[] {
  return Array.from(field.values).sort((a, b) => a - b)
}

function parseNextDate(source: string | undefined, now: Date): Date | null {
  const text = source?.trim()
  if (!text) return null

  if (text.startsWith("@")) {
    const alias = ALIASES[text.toLowerCase()]

    return alias ? parseNextDate(alias, now) : null
  }

  const parts = text.split(/\s+/)
  const hasSecondField = parts.length === 6
  if (parts.length === 5) parts.unshift("0")
  if (parts.length !== 6) return null

  const fields: ParsedField[] = []
  for (let index = 0; index < parts.length; index++) {
    const field = parseField(parts[index], FIELD_SPECS[index], index)
    if (!field) return null
    fields.push(field)
  }

  const [second, minute, hour, dayOfMonth, month, dayOfWeek] = fields

  const cursor = new Date(now.getTime())
  cursor.setMilliseconds(0)
  if (hasSecondField) {
    cursor.setSeconds(cursor.getSeconds() + 1)
  } else {

    cursor.setSeconds(0)
    cursor.setMinutes(cursor.getMinutes() + 1)
  }

  const seconds = sortedValues(second)
  const minutes = sortedValues(minute)
  const hours = sortedValues(hour)
  const cursorTime = cursor.getTime()

  for (let dayOffset = 0; dayOffset <= MAX_SEARCH_DAYS; dayOffset++) {
    const day = new Date(
      cursor.getFullYear(),
      cursor.getMonth(),
      cursor.getDate() + dayOffset,
    )
    if (!matchesDay(day, month, dayOfMonth, dayOfWeek)) continue

    for (const hourValue of hours) {
      if (dayOffset === 0 && hourValue < cursor.getHours()) continue
      for (const minuteValue of minutes) {
        if (
          dayOffset === 0 &&
          hourValue === cursor.getHours() &&
          minuteValue < cursor.getMinutes()
        ) {
          continue
        }
        for (const secondValue of seconds) {
          if (
            dayOffset === 0 &&
            hourValue === cursor.getHours() &&
            minuteValue === cursor.getMinutes() &&
            secondValue < cursor.getSeconds()
          ) {
            continue
          }
          const candidate = new Date(
            day.getFullYear(),
            day.getMonth(),
            day.getDate(),
            hourValue,
            minuteValue,
            secondValue,
          )
          if (candidate.getTime() >= cursorTime) return candidate
        }
      }
    }
  }

  return null
}

export function getNextRunTime(
  schedule?: string | null,
  extraSchedules?: Array<{ schedule: string }> | null,
  now: Date = new Date(),
): Date | null {
  let next = parseNextDate(schedule ?? undefined, now)

  for (const extra of extraSchedules ?? []) {
    const candidate = parseNextDate(extra?.schedule, now)
    if (candidate && (!next || candidate.getTime() < next.getTime())) {
      next = candidate
    }
  }

  return next
}
