import { Button, HStack, Image, SecureField, TextField } from "scripting"

type SecretFieldProps = {
  title: string
  prompt: string
  value: string
  revealed: boolean
  onChanged: (value: string) => void
  onToggleReveal: () => void
}

const TOGGLE_WIDTH = 44

export function SecretField({
  title,
  prompt,
  value,
  revealed,
  onChanged,
  onToggleReveal,
}: SecretFieldProps) {
  return (
    <HStack spacing={8}>
      {revealed ? (
        <TextField
          title={title}
          prompt={prompt}
          value={value}
          textInputAutocapitalization="never"
          onChanged={onChanged}
        />
      ) : (
        <SecureField title={title} prompt={prompt} value={value} onChanged={onChanged} />
      )}

      <HStack buttonStyle="borderless">
        <Button
          accessibilityLabel={revealed ? "隐藏内容" : "显示内容"}
          frame={{ width: TOGGLE_WIDTH }}
          action={onToggleReveal}
        >
          <Image
            systemName={revealed ? "eye.slash" : "eye"}
            foregroundStyle="systemBlue"
          />
        </Button>
      </HStack>
    </HStack>
  )
}
