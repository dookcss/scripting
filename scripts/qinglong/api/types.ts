export type Server = {
  id: string
  name: string
  baseUrl: string
  clientId: string
  clientSecret: string
  adminUsername?: string
  adminPassword?: string
  createdAt?: number
}

export type MultiServerConfig = {
  activeId: string
  servers: Server[]
}

export type Settings = Server

export type ApiResponse<T> = {
  code: number
  data: T
  message?: string
}

export type TokenData = {
  token: string
  token_type?: string
  expiration: number
}

export type Cron = {
  id: number
  name: string
  command: string
  schedule: string
  status: number
  labels?: string[]
  isDisabled?: number
  isPinned?: number
  isSystem?: number
  pid?: number | null
  sub_id?: number | null
  log_path?: string
  log_name?: string | null
  task_before?: string | null
  task_after?: string | null
  extra_schedules?: Array<{ schedule: string }> | null
  allow_multiple_instances?: number | null
  work_dir?: string | null
  last_running_time?: number
  last_execution_time?: number
  createdAt?: string
  updatedAt?: string
}

export type CronPayload = {
  command: string
  schedule: string
  name?: string
  labels?: string[]
  sub_id?: number | null
  extra_schedules?: Array<{ schedule: string }>
  task_before?: string
  task_after?: string
  log_name?: string
  allow_multiple_instances?: 0 | 1
  work_dir?: string
}

export type CreateCronBody = CronPayload

export type UpdateCronBody = CronPayload & {
  id: number
}

export type Env = {
  id: number
  name: string
  value: string
  remarks?: string
  labels?: string[]
  status: number
}

export type CreateEnvBody = {
  name: string
  value: string
  remarks?: string
}

export type UpdateEnvBody = {
  id: number
  name: string
  value: string
  remarks?: string | null
  labels?: string[] | null
}

export type Subscription = {
  id: number
  name?: string
  alias: string
  url: string
  type?: string
  schedule?: string
  schedule_type?: string
  interval_schedule?: { type: string; value: number } | null
  status: number
  is_disabled?: number
  branch?: string
  whitelist?: string | null
  blacklist?: string | null
  autoAddCron?: number | boolean | null
  autoDelCron?: number | boolean | null
}

export type CreateSubscriptionBody = {
  type: string
  url: string
  alias: string
  schedule_type: string
  name?: string | null
  schedule?: string | null
  interval_schedule?: { type: string; value: number } | null
  whitelist?: string | null
  blacklist?: string | null
  branch?: string | null
  dependences?: string | null
  autoAddCron?: boolean
  autoDelCron?: boolean
  proxy?: string | null
}

export type UpdateSubscriptionBody = Omit<CreateSubscriptionBody, "schedule_type"> & {
  id: number
  schedule_type?: string
}

export type ScriptFile = {
  title: string
  key: string
  type: "directory" | "file"
  createTime?: number | string
  mtime?: number | string
  mtimeMs?: number
  updateTime?: string | number
  updatedAt?: string | number
  modifyTime?: string | number
  lastModified?: string | number
  time?: string | number
  size?: number
  children?: ScriptFile[]
  isLeaf?: boolean
  [key: string]: unknown
}

export type DependenceType = 0 | 1 | 2

export type DependenceStatus = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7

export type Dependence = {
  id: number
  name: string
  type: DependenceType
  status: DependenceStatus
  remark?: string
  log?: string[]
  timestamp?: string
  createdAt?: string
  updatedAt?: string
}

export type CreateDependenceBody = {
  name: string
  type: DependenceType
  remark?: string
}
