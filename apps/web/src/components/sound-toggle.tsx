import { SpeakerHighIcon, SpeakerLowIcon, SpeakerSlashIcon } from '@phosphor-icons/react'

import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
  setSoundEnabled,
  setSoundLevel,
  setSoundTheme,
  useSoundSettings,
  type SoundLevel,
  type SoundTheme,
} from '@/lib/sound'

const themeOptions: ReadonlyArray<{ value: SoundTheme; label: string }> = [
  { value: 'default', label: 'Glass' },
  { value: 'mech', label: 'Mechanical' },
  { value: 'bubble', label: 'Soft' },
]

const levelOptions: ReadonlyArray<{ value: SoundLevel; label: string }> = [
  { value: 'normal', label: 'Standard' },
  { value: 'subtle', label: 'Quiet' },
]

export function SoundToggle() {
  const { enabled, theme, level } = useSoundSettings()

  const Icon = !enabled ? SpeakerSlashIcon : level === 'subtle' ? SpeakerLowIcon : SpeakerHighIcon

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={enabled ? 'Sound settings (sounds on)' : 'Sound settings (sounds off)'}
            title={enabled ? 'Sounds on' : 'Sounds off'}
          />
        }
      >
        <Icon className={enabled ? undefined : 'text-muted-foreground'} aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-44">
        <DropdownMenuCheckboxItem
          checked={enabled}
          onCheckedChange={(checked) => setSoundEnabled(Boolean(checked))}
        >
          Interface sounds
        </DropdownMenuCheckboxItem>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          <DropdownMenuLabel>Sound feel</DropdownMenuLabel>
          <DropdownMenuRadioGroup
            value={theme}
            onValueChange={(value) => setSoundTheme(value as SoundTheme)}
          >
            {themeOptions.map((option) => (
              <DropdownMenuRadioItem key={option.value} value={option.value}>
                {option.label}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          <DropdownMenuLabel>Volume</DropdownMenuLabel>
          <DropdownMenuRadioGroup
            value={level}
            onValueChange={(value) => setSoundLevel(value as SoundLevel)}
          >
            {levelOptions.map((option) => (
              <DropdownMenuRadioItem key={option.value} value={option.value}>
                {option.label}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
