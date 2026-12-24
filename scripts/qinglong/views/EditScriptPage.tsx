import { type VirtualNode } from "scripting"
import { getScriptContent, saveScriptContent } from "../api"
import { CodeEditorPage } from "./CodeEditorPage"

export function EditScriptPage(props: { file: string; path: string }): VirtualNode {
  return (
    <CodeEditorPage
      title={props.file}
      filename={props.file}
      loadContent={() => getScriptContent(props.file, props.path)}
      saveContent={content => saveScriptContent(props.file, props.path, content)}
      savedMessage={`${props.file} 已更新。`}
    />
  )
}
