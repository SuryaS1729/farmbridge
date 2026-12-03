import { MagnifyingGlassIcon } from '@phosphor-icons/react'
import { useEffect, useRef, useState } from 'react'

import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group'

/** Finds farmers. Searches shortly after typing stops. `value` is the search in the URL. */
export function SearchBox({
  value,
  label,
  onSearch,
}: {
  value: string
  label: string
  onSearch: (value: string) => void
}) {
  const [text, setText] = useState(value)
  const lastSent = useRef(value)
  const timer = useRef<number | undefined>(undefined)

  // The URL changed from outside this box (Clear, or the menu link), so show what it says now.
  useEffect(() => {
    if (value === lastSent.current) return
    window.clearTimeout(timer.current)
    lastSent.current = value
    setText(value)
  }, [value])

  useEffect(() => () => window.clearTimeout(timer.current), [])

  return (
    <InputGroup className="sm:w-72">
      <InputGroupAddon>
        <MagnifyingGlassIcon aria-hidden />
      </InputGroupAddon>
      <InputGroupInput
        type="search"
        placeholder="Name, phone, village or mandal"
        aria-label={label}
        maxLength={100}
        value={text}
        onChange={(event) => {
          const next = event.target.value
          setText(next)
          window.clearTimeout(timer.current)
          timer.current = window.setTimeout(() => {
            lastSent.current = next.trim()
            onSearch(next.trim())
          }, 300)
        }}
      />
    </InputGroup>
  )
}
