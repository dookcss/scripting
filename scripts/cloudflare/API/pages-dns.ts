import { CFError } from "./client"
import { listZones, type CFZone } from "./zones"
import {
  listDNSRecords,
  createDNSRecord,
  deleteDNSRecord,
  updateDNSRecord,
  type DNSRecord,
} from "./dns"
import type { PagesDomain, PagesProject } from "./pages"

export type DNSPlanAction = "create" | "skip" | "delete-create" | "update"

export interface DNSPlanItem {
  action: DNSPlanAction
  type: "CNAME" | "TXT"
  name: string
  content: string
  proxied?: boolean
  reason?: string
  conflicts?: DNSRecord[]
  recordId?: string
}

export interface DNSPlanResult {
  zone: CFZone
  items: DNSPlanItem[]
  alreadyDone: boolean
  needsConfirm: boolean
  diagnosis: string
}

export interface DNSApplyResult {
  created: number
  deleted: number
  updated: number
  skipped: number
}

function normDomain(s: string): string {
  return s.trim().toLowerCase().replace(/\.$/, "")
}

 function pagesCnameTargetOf(project: PagesProject): string {
  const subdomain = (project.subdomain || project.name).trim().replace(/\.$/, "")
  return subdomain.endsWith(".pages.dev") ? subdomain : `${subdomain}.pages.dev`
}

 async function matchZoneForDomain(domain: PagesDomain): Promise<CFZone> {
  const zones = await listZones().catch(() => [] as CFZone[])
  const name = normDomain(domain.name)

  if (domain.zone_tag) {
    const hit = zones.find(z => z.id === domain.zone_tag)
    if (hit) return hit
  }

  const candidates = zones
    .filter(z => name === normDomain(z.name) || name.endsWith(`.${normDomain(z.name)}`))
    .sort((a, b) => b.name.length - a.name.length)

  if (candidates.length > 0) return candidates[0]!

  throw new CFError(
    `域名「${domain.name}」不在当前账户的任何站点中。` +
      "请先在 Cloudflare Dashboard 添加该站点并完成 NS 接入，再回到此处配置 DNS。",
    0,
    []
  )
}

async function listSameNameRecords(zone: CFZone, fqdn: string): Promise<DNSRecord[]> {
  const name = normDomain(fqdn)
  const zoneName = normDomain(zone.name)
  const label =
    name === zoneName ? "@" : name.endsWith(`.${zoneName}`) ? name.slice(0, -(zoneName.length + 1)) : name

  const byFqdn = await listDNSRecords(zone.id, { name, per_page: 100 }).catch(() => [] as DNSRecord[])
  let rows = byFqdn.filter(r => normDomain(r.name) === name)

  if (rows.length === 0 && label && label !== name) {
    const byLabel = await listDNSRecords(zone.id, { name: label, per_page: 100 }).catch(
      () => [] as DNSRecord[]
    )
    rows = byLabel.filter(r => normDomain(r.name) === name || normDomain(r.name) === label)
  }

  if (rows.length === 0) {
    const broad = await listDNSRecords(zone.id, { per_page: 100 }).catch(() => [] as DNSRecord[])
    rows = broad.filter(r => {
      const rn = normDomain(r.name)
      return rn === name || rn === label || rn === `${label}.${zoneName}`
    })
  }
  return rows
}

function contentEquals(a: string, b: string): boolean {
  return normDomain(a) === normDomain(b)
}

export async function planPagesDomainDNS(
  project: PagesProject,
  domain: PagesDomain
): Promise<DNSPlanResult> {
  const zone = await matchZoneForDomain(domain)
  const name = normDomain(domain.name)
  const cnameTarget = pagesCnameTargetOf(project)
  const sameName = await listSameNameRecords(zone, name)

  const items: DNSPlanItem[] = []
  const notes: string[] = []

  const correctCname = sameName.find(
    r => r.type === "CNAME" && contentEquals(r.content, cnameTarget)
  )
  const wrongCnames = sameName.filter(
    r => r.type === "CNAME" && !contentEquals(r.content, cnameTarget)
  )
  const blocking = sameName.filter(r =>
    ["A", "AAAA", "CNAME"].includes(String(r.type).toUpperCase()) &&
    !(r.type === "CNAME" && contentEquals(r.content, cnameTarget))
  )

  if (correctCname && wrongCnames.length === 0 && blocking.length === 0) {
    if (correctCname.proxied === true) {
      items.push({
        action: "skip",
        type: "CNAME",
        name,
        content: cnameTarget,
        proxied: true,
        reason: "CNAME 已指向 Pages 且已开启代理",
      })
      notes.push("CNAME 已就绪")
    } else {
      items.push({
        action: "update",
        type: "CNAME",
        name,
        content: cnameTarget,
        proxied: true,
        recordId: correctCname.id,
        reason: "CNAME 目标正确但未开启代理，将打开橙云代理",
      })
      notes.push("将开启代理（proxied）")
    }
  } else if (blocking.length > 0) {
    items.push({
      action: "delete-create",
      type: "CNAME",
      name,
      content: cnameTarget,
      proxied: true,
      reason:
        `存在冲突记录：` +
        blocking.map(c => `${c.type}→${c.content}`).join("；") +
        `，需删除后改为指向 ${cnameTarget}`,
      conflicts: blocking,
    })
    notes.push(`检测到 ${blocking.length} 条冲突记录`)
  } else {
    items.push({
      action: "create",
      type: "CNAME",
      name,
      content: cnameTarget,
      proxied: true,
      reason: `新建 CNAME → ${cnameTarget}（代理开启）`,
    })
    notes.push("将新建 CNAME")
  }

  const vd = domain.validation_data ?? {}
  const txtName = vd.txt_name != null ? String(vd.txt_name) : ""
  const txtValue = vd.txt_value != null ? String(vd.txt_value) : ""
  if (txtName && txtValue) {
    const txtRecords =
      normDomain(txtName) === name
        ? sameName
        : await listSameNameRecords(zone, txtName)
    const txtExist = txtRecords.some(
      r =>
        r.type === "TXT" &&
        normDomain(r.name) === normDomain(txtName) &&
        String(r.content).replace(/^"|"$/g, "") === txtValue.replace(/^"|"$/g, "")
    )
    items.push(
      txtExist
        ? {
            action: "skip",
            type: "TXT",
            name: txtName,
            content: txtValue,
            reason: "TXT 验证记录已存在",
          }
        : {
            action: "create",
            type: "TXT",
            name: txtName,
            content: txtValue,
            reason: "添加域名验证 TXT",
          }
    )
  }

  const alreadyDone = items.every(i => i.action === "skip")
  const needsConfirm = items.some(i => i.action === "delete-create")
  const diagnosis = alreadyDone
    ? `DNS 已指向 ${cnameTarget}。若仍 pending/522，请稍后刷新域名状态；证书签发通常需几分钟。`
    : `${notes.join("；")}。目标：${cnameTarget} @ ${zone.name}`

  return { zone, items, alreadyDone, needsConfirm, diagnosis }
}

export async function applyPagesDomainDNS(
  plan: DNSPlanResult,
  includeDelete: boolean
): Promise<DNSApplyResult> {
  const result: DNSApplyResult = { created: 0, deleted: 0, updated: 0, skipped: 0 }

  for (const item of plan.items) {
    if (item.action === "skip") {
      result.skipped++
      continue
    }

    if (item.action === "update") {
      if (!item.recordId) {
        throw new CFError("缺少待更新记录 ID", 0, [])
      }
      await updateDNSRecord(
        item.recordId,
        {
          type: item.type,
          name: item.name,
          content: item.content,
          ttl: 1,
          proxied: item.type === "CNAME" ? true : undefined,
          comment: "Pages 自定义域名（Scripting 修正代理）",
        },
        plan.zone.id
      )
      result.updated++
      continue
    }

    if (item.action === "delete-create") {
      if (!includeDelete) {
        result.skipped++
        continue
      }
      for (const c of item.conflicts ?? []) {
        await deleteDNSRecord(c.id, plan.zone.id)
        result.deleted++
      }
    }

    if (item.action === "create" || item.action === "delete-create") {
      if (item.type === "CNAME") {
        const leftover = await listSameNameRecords(plan.zone, item.name)
        const still = leftover.filter(r =>
          ["A", "AAAA", "CNAME"].includes(String(r.type).toUpperCase())
        )
        if (still.length > 0) {
          if (!includeDelete && item.action === "create") {
            throw new CFError(
              `无法创建 CNAME：仍存在 ${still.map(s => s.type).join("/")} 记录，请先清理冲突`,
              0,
              []
            )
          }
          for (const c of still) {
            await deleteDNSRecord(c.id, plan.zone.id)
            result.deleted++
          }
        }
      }

      await createDNSRecord(
        {
          type: item.type,
          name: item.name,
          content: item.content,
          ttl: 1,
          proxied: item.type === "CNAME" ? item.proxied ?? true : undefined,
          comment: "Pages 自定义域名（由 Scripting 自动创建）",
        },
        plan.zone.id
      )
      result.created++
    }
  }
  return result
}

export async function ensurePagesDomainDNS(
  project: PagesProject,
  domain: PagesDomain,
  opts?: { includeDelete?: boolean }
): Promise<{ plan: DNSPlanResult; applied: DNSApplyResult | null }> {
  const plan = await planPagesDomainDNS(project, domain)
  if (plan.alreadyDone) {
    return {
      plan,
      applied: { created: 0, deleted: 0, updated: 0, skipped: plan.items.length },
    }
  }
  if (plan.needsConfirm && !opts?.includeDelete) {
    return { plan, applied: null }
  }
  const applied = await applyPagesDomainDNS(plan, !!opts?.includeDelete || !plan.needsConfirm)
  return { plan, applied }
}
