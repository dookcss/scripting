export type FieldKind = "string" | "number" | "ip" | "country"

export interface FieldDef {

  tag: string

  label: string

  cf: string
  kind: FieldKind
  placeholder: string
}

export interface OpDef {
  tag: string
  label: string
  kinds: FieldKind[]
}

 const EXPR_OPS: OpDef[] = [
  { tag: "eq", label: "等于", kinds: ["string", "number", "ip", "country"] },
  { tag: "ne", label: "不等于", kinds: ["string", "number", "ip", "country"] },
  { tag: "contains", label: "包含", kinds: ["string"] },
  { tag: "not_contains", label: "不包含", kinds: ["string"] },
  { tag: "starts_with", label: "开头是", kinds: ["string"] },
  { tag: "ends_with", label: "结尾是", kinds: ["string"] },
  { tag: "in", label: "属于", kinds: ["string", "number", "ip", "country"] },
  { tag: "not_in", label: "不属于", kinds: ["string", "number", "ip", "country"] },
  { tag: "lt", label: "小于", kinds: ["number"] },
  { tag: "le", label: "小于等于", kinds: ["number"] },
  { tag: "gt", label: "大于", kinds: ["number"] },
  { tag: "ge", label: "大于等于", kinds: ["number"] },
  { tag: "wildcard", label: "通配符匹配", kinds: ["string"] },
]

export interface CondRow {
  id: string
  field: string
  op: string
  value: string
}

export interface ParsedExpression {
  matchAll: boolean
  conds: CondRow[]
}

 function newCondId(): string {
  return `c_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`
}

 function escapeCFString(v: string): string {
  return v.replace(/\\/g, "\\\\").replace(/"/g, '\\"')
}

 function splitMultiValues(raw: string): string[] {
  return raw
    .split(/[,，\n]/)
    .map(s => s.trim())
    .filter(Boolean)
}

function formatOperand(field: FieldDef, raw: string): string {
  const v = raw.trim()
  if (field.kind === "number") {
    const n = Number(v)
    return Number.isFinite(n) ? String(n) : "0"
  }
  if (field.kind === "ip") {
    if (/^\d{1,3}(\.\d{1,3}){3}$/.test(v) || v.includes(":")) return v
    return `"${escapeCFString(v)}"`
  }
  return `"${escapeCFString(v)}"`
}

function unescapeCFString(v: string): string {
  return v.replace(/\\"/g, '"').replace(/\\\\/g, "\\")
}

function stripOuterParens(input: string): string {
  let s = input.trim()
  while (s.startsWith("(") && s.endsWith(")")) {
    let depth = 0
    let wraps = true
    for (let i = 0; i < s.length; i++) {
      const ch = s[i]
      if (ch === "(") depth++
      else if (ch === ")") {
        depth--

        if (depth === 0 && i !== s.length - 1) {
          wraps = false
          break
        }
      }
    }
    if (!wraps || depth !== 0) break
    s = s.slice(1, -1).trim()
  }
  return s
}

export interface ExpressionBuilder {
  fields: FieldDef[]
  fieldDef(tag: string): FieldDef
  opsForField(fieldTag: string): OpDef[]
  emptyCond(fieldTag?: string): CondRow
  buildExpression(conds: CondRow[], matchAll: boolean): string
  tryParseExpression(expr: string): ParsedExpression | null
}

export function createExpressionBuilder(
  fields: FieldDef[],
  defaultFieldTag?: string
): ExpressionBuilder {
  if (fields.length === 0) {
    throw new Error("createExpressionBuilder: 字段表不能为空")
  }
  const fallback = fields[0]!

  function fieldDef(tag: string): FieldDef {
    return fields.find(f => f.tag === tag) ?? fallback
  }

  function opsForField(fieldTag: string): OpDef[] {
    const kind = fieldDef(fieldTag).kind
    return EXPR_OPS.filter(o => o.kinds.includes(kind))
  }

  function emptyCond(fieldTag?: string): CondRow {
    const f = fieldDef(fieldTag ?? defaultFieldTag ?? fallback.tag)
    const ops = opsForField(f.tag)
    return { id: newCondId(), field: f.tag, op: ops[0]?.tag ?? "eq", value: "" }
  }

  function buildClause(c: CondRow): string | null {
    const field = fieldDef(c.field)
    const val = c.value.trim()

    if (!val) return null

    switch (c.op) {
      case "eq":
      case "ne":
      case "contains":
      case "wildcard":
      case "lt":
      case "le":
      case "gt":
      case "ge":
        return `${field.cf} ${c.op} ${formatOperand(field, val)}`
      case "not_contains":
        return `not ${field.cf} contains ${formatOperand(field, val)}`
      case "starts_with":
        return `starts_with(${field.cf}, ${formatOperand(field, val)})`
      case "ends_with":
        return `ends_with(${field.cf}, ${formatOperand(field, val)})`
      case "in":
      case "not_in": {
        const parts = splitMultiValues(val)
        if (parts.length === 0) return null
        const list = parts.map(p => formatOperand(field, p)).join(" ")
        const core = `${field.cf} in {${list}}`
        return c.op === "not_in" ? `not ${core}` : core
      }
      default:
        return `${field.cf} eq ${formatOperand(field, val)}`
    }
  }

  function buildExpression(conds: CondRow[], matchAll: boolean): string {
    const clauses = conds.map(buildClause).filter((x): x is string => !!x)
    if (clauses.length === 0) return ""
    if (clauses.length === 1) return clauses[0]!
    const joiner = matchAll ? " and " : " or "
    return clauses.map(c => (/\b(and|or)\b/i.test(c) ? `(${c})` : c)).join(joiner)
  }

  function tryParseExpression(expr: string): ParsedExpression | null {
    const raw = (expr ?? "").trim()
    if (!raw) return { matchAll: true, conds: [emptyCond()] }

    if (/\bnot\s*\(/i.test(raw)) return null

    const hasAnd = /\s+and\s+/i.test(raw)
    const hasOr = /\s+or\s+/i.test(raw)
    let matchAll = true
    let parts: string[]
    if (hasAnd && !hasOr) {
      parts = raw.split(/\s+and\s+/i)
    } else if (hasOr && !hasAnd) {
      matchAll = false
      parts = raw.split(/\s+or\s+/i)
    } else if (!hasAnd && !hasOr) {
      parts = [raw]
    } else {
      return null
    }

    const conds: CondRow[] = []
    for (let p of parts) {
      p = stripOuterParens(p)
      let negated = false
      if (/^not\s+/i.test(p)) {
        negated = true
        p = p.replace(/^not\s+/i, "").trim()
      }

      let m = /^(starts_with|ends_with)\(\s*([a-z0-9_.[\]"']+)\s*,\s*"((?:\\.|[^"\\])*)"\s*\)$/i.exec(p)
      if (m) {
        const f = fields.find(x => x.cf === m![2]!)
        if (!f || negated) return null
        conds.push({
          id: newCondId(),
          field: f.tag,
          op: m[1]!.toLowerCase() === "starts_with" ? "starts_with" : "ends_with",
          value: unescapeCFString(m[3]!),
        })
        continue
      }

      m = /^([a-z0-9_.[\]"']+)\s+in\s*\{\s*([^}]*)\s*\}$/i.exec(p)
      if (m) {
        const f = fields.find(x => x.cf === m![1]!)
        if (!f) return null
        const vals: string[] = []
        const re = /"((?:\\.|[^"\\])*)"|(\S+)/g
        let mm: RegExpExecArray | null
        while ((mm = re.exec(m[2]!.trim()))) {
          if (mm[1] != null) vals.push(unescapeCFString(mm[1]))
          else if (mm[2]) vals.push(mm[2])
        }
        if (vals.length === 0) return null
        conds.push({
          id: newCondId(),
          field: f.tag,
          op: negated ? "not_in" : "in",
          value: vals.join(", "),
        })
        continue
      }

      m = /^([a-z0-9_.[\]"']+)\s+(eq|ne|contains|wildcard|lt|le|gt|ge)\s+(?:"((?:\\.|[^"\\])*)"|(\S+))$/i.exec(p)
      if (m) {
        const f = fields.find(x => x.cf === m![1]!)
        if (!f) return null
        let op = m[2]!.toLowerCase()
        const value = m[3] != null ? unescapeCFString(m[3]) : m[4]!
        if (negated) {
          if (op === "contains") op = "not_contains"
          else if (op === "eq") op = "ne"
          else return null
        }
        conds.push({ id: newCondId(), field: f.tag, op, value })
        continue
      }

      return null
    }

    if (conds.length === 0) return null
    return { matchAll, conds }
  }

  return { fields, fieldDef, opsForField, emptyCond, buildExpression, tryParseExpression }
}
