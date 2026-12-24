import { cfRequest, getConfig } from "./client"

export interface SecretSummary {
  name: string
  type: string
}

export async function listSecrets(scriptName: string): Promise<SecretSummary[]> {
  return cfRequest<SecretSummary[]>("GET", `/accounts/${(await getConfig()).accountId}/workers/scripts/${encodeURIComponent(scriptName)}/secrets`)
}

export async function putSecret(scriptName: string, secretName: string, text: string): Promise<void> {
  await cfRequest("PUT", `/accounts/${(await getConfig()).accountId}/workers/scripts/${encodeURIComponent(scriptName)}/secrets/${encodeURIComponent(secretName)}`, {
    name: secretName,
    text,
    type: "secret_text",
  })
}

export async function deleteSecret(scriptName: string, secretName: string): Promise<void> {
  await cfRequest("DELETE", `/accounts/${(await getConfig()).accountId}/workers/scripts/${encodeURIComponent(scriptName)}/secrets/${encodeURIComponent(secretName)}`)
}

