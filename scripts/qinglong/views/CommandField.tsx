import {
  Button,
  HStack,
  Image,
  Navigation,
  NavigationStack,
  TextField,
  type VirtualNode,
} from "scripting"
import { formatTaskCommand } from "../api"
import { GREEN } from "../utils/constants"
import { tapFeedback } from "../utils/feedback"
import { ScriptsBrowser } from "./ScriptsPage"

export function CommandField(props: {
  value: string
  onChanged: (value: string) => void
}): VirtualNode {
  async function pickScript() {
    tapFeedback()
    await Navigation.present({
      element: (
        <NavigationStack>
          <ScriptsBrowser
            path=""
            title="选择脚本"
            onPickFile={(path, filename) => {
              props.onChanged(formatTaskCommand(path, filename))
            }}
          />
        </NavigationStack>
      ),
      modalPresentationStyle: "fullScreen",
    })
  }

  return (
    <HStack alignment="center" spacing={8}>
      <TextField
        title="命令"
        prompt="task xxx.js"
        value={props.value}
        onChanged={props.onChanged}
        textInputAutocapitalization="never"
      />
      <Button
        action={() => void pickScript()}
        buttonStyle="borderless"
        accessibilityLabel="选择脚本"
      >
        <HStack
          alignment="center"
          frame={{ width: 36, height: 36, alignment: "center" }}
          contentShape={{ kind: "interaction", shape: "rect" }}
        >
          <Image systemName="folder" font={17} foregroundStyle={GREEN} />
        </HStack>
      </Button>
    </HStack>
  )
}
