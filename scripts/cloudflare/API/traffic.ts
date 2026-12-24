import { analyticsSince, graphqlRequest, zoneNode } from "./graphql"

export type AccessDimension = "country" | "status" | "path" | "host"

export interface AccessRankItem {
  key: string
  count: number
  bytes: number
}

interface DimensionSpec {
  dimensionField: string
  sumBytes: boolean
}

const DIMENSION_SPECS: Record<AccessDimension, DimensionSpec> = {
  country: { dimensionField: "clientCountryName", sumBytes: true },
  status: { dimensionField: "edgeResponseStatus", sumBytes: false },
  path: { dimensionField: "clientRequestPath", sumBytes: true },
  host: { dimensionField: "clientRequestHTTPHost", sumBytes: true },
}

function buildDimensionQuery(spec: DimensionSpec): string {
  const sumBlock = spec.sumBytes ? "sum { edgeResponseBytes }" : ""
  return `
    query AccessRank($zoneTag: string!, $since: Time!, $limit: Int!) {
      viewer {
        zones(filter: { zoneTag: $zoneTag }) {
          rows: httpRequestsAdaptiveGroups(
            filter: { datetime_geq: $since }
            limit: $limit
            orderBy: [count_DESC]
          ) {
            count
            ${sumBlock}
            dimensions { ${spec.dimensionField} }
          }
        }
      }
    }
  `
}

export async function listAccessRank(
  zoneId: string,
  dimension: AccessDimension,
  hours = 24,
  limit = 8,
): Promise<AccessRankItem[]> {
  const spec = DIMENSION_SPECS[dimension]
  const since = analyticsSince(hours)

  const data = await graphqlRequest<any>(buildDimensionQuery(spec), {
    zoneTag: zoneId,
    since,
    limit: Math.min(Math.max(limit, 1), 100),
  })

  const rows = zoneNode(data)?.rows ?? []
  if (!Array.isArray(rows)) return []

  return rows
    .map((r: any): AccessRankItem => ({
      key: String(r?.dimensions?.[spec.dimensionField] ?? ""),
      count: Number(r?.count ?? 0),
      bytes: Number(r?.sum?.edgeResponseBytes ?? 0),
    }))
    .filter(item => item.key !== "" && item.count > 0)
}

const TOTAL_QUERY = `
  query AccessTotal($zoneTag: string!, $since: Time!) {
    viewer {
      zones(filter: { zoneTag: $zoneTag }) {
        rows: httpRequestsAdaptiveGroups(filter: { datetime_geq: $since }, limit: 1) {
          count
        }
      }
    }
  }
`

export async function getAccessTotal(zoneId: string, hours = 24): Promise<number> {
  const since = analyticsSince(hours)
  const data = await graphqlRequest<any>(TOTAL_QUERY, { zoneTag: zoneId, since })
  const rows = zoneNode(data)?.rows ?? []
  return Number(rows?.[0]?.count ?? 0)
}

export function accessDimensionLabel(dimension: AccessDimension): string {
  switch (dimension) {
    case "country": return "国家/地区"
    case "status": return "状态码"
    case "path": return "路径"
    case "host": return "主机名"
  }
}
