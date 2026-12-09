import { SpeakerHighIcon, SpeakerSlashIcon } from '@phosphor-icons/react'

import { Button } from '@/components/ui/button'
import { setSoundEnabled, useSoundEnabled } from '@/lib/sound'

export function SoundToggle() {
  const enabled = useSoundEnabled()

  return (
    <Button
      variant="ghost"
      size="icon-sm"
      aria-label={enabled ? 'Turn interface sounds off' : 'Turn interface sounds on'}
      aria-pressed={enabled}
      title={enabled ? 'Sounds on' : 'Sounds off'}
      onClick={() => setSoundEnabled(!enabled)}
    >
      {enabled ? <SpeakerHighIcon aria-hidden /> : <SpeakerSlashIcon aria-hidden />}
    </Button>
  )
}
