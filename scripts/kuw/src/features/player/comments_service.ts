import { CommentListResult, getSongComments } from "../../infrastructure/kugou/api"
import { getSharedDeviceContext } from "../../infrastructure/kugou/sign"
import { sessionGet } from "../../infrastructure/persistence/session_bus"

export async function loadSongComments(
  albumAudioId: string,
  page: number,
  pageSize = 20,
): Promise<CommentListResult | null> {
  const session = sessionGet<{ userid: string; token: string }>("kuw_session")
  return getSongComments(
    getSharedDeviceContext(),
    session?.userid ?? "0",
    session?.token ?? "",
    albumAudioId,
    page,
    pageSize,
  )
}

export type { CommentItem, CommentListResult } from "../../infrastructure/kugou/api"
