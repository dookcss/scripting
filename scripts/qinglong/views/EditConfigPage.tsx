import { type VirtualNode } from "scripting"
import { getConfigFileContent, saveConfigFile } from "../api"
import { CodeEditorPage } from "./CodeEditorPage"

export function EditConfigPage(props: { name: string; title?: string }): VirtualNode {
  const displayName = props.title || props.name
  return (
    <CodeEditorPage
      title={displayName}
      filename={props.name}
      loadContent={() => getConfigFileContent(props.name)}
      saveContent={content => saveConfigFile(props.name, content)}
      savedMessage={`${displayName} 已更新。`}
    />
  )
}

export default EditConfigPage
