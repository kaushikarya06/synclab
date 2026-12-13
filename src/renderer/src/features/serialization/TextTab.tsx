import { useMemo, useState } from 'react'
import { toHex } from '@shared/serialization/encodings'
import { describeUtf8, textSizes, utf8Decode, utf8Encode, Utf8DecodeError } from '@shared/serialization/utf8'
import { ByteGrid, type Segment } from '../../components/ui/ByteGrid'
import { Card } from '../../components/ui/Card'
import { ErrorLine, Explain, inputClass, Label, Pill, Stat } from '../../components/ui/FormParts'

const PRESETS: Array<[string, string]> = [
  ['English', 'hello'],
  ['Accents', 'héllo wörld'],
  ['Chinese', '你好，世界'],
  ['Emoji', 'ok 👋🏽'],
  ['Mixed', 'héllo 👋 世界']
]

export function TextTab() {
  const [text, setText] = useState('héllo 👋 世界')
  const [cut, setCut] = useState(false)
  const [strict, setStrict] = useState(true)

  const rows = useMemo(() => describeUtf8(text), [text])
  const bytes = useMemo(() => utf8Encode(text), [text])
  const sizes = useMemo(() => textSizes(text), [text])

  const segments: Segment[] = []
  let offset = 0
  rows.forEach((r, i) => {
    segments.push({ start: offset, length: r.bytes.length, label: `${r.char} ${r.codePoint}`, tone: i % 2 })
    offset += r.bytes.length
  })

  const received = cut ? bytes.slice(0, Math.max(0, bytes.length - 1)) : bytes
  let decoded: string | null = null
  let decodeError: string | null = null
  try {
    decoded = utf8Decode(received, strict)
  } catch (err) {
    decodeError = err instanceof Utf8DecodeError ? err.message : String(err)
  }

  return (
    <div className="space-y-4">
      <Card title="1. Text becomes bytes" subtitle="Type anything. Every character is turned into 1 to 4 bytes by UTF-8.">
        <div className="mb-2 flex flex-wrap gap-2">
          {PRESETS.map(([name, value]) => (
            <Pill key={name} active={text === value} onClick={() => setText(value)}>
              {name}
            </Pill>
          ))}
        </div>
        <Label htmlFor="text-input">Text</Label>
        <textarea
          id="text-input"
          data-testid="text-input"
          rows={2}
          value={text}
          onChange={(e) => setText(e.target.value)}
          className={`${inputClass} resize-y`}
          spellCheck={false}
        />
        <div className="mt-3 grid grid-cols-3 gap-3">
          <Stat label="Characters" value={String(sizes.characters)} hint="what you see" testId="size-characters" />
          <Stat label="JavaScript length" value={String(sizes.utf16Units)} hint="UTF-16 units" testId="size-utf16" />
          <Stat label="Bytes on the wire" value={String(sizes.utf8Bytes)} hint="UTF-8" testId="size-bytes" />
        </div>
        <p className="mt-2 text-[12px] text-fg-muted">
          Three different numbers for the same text. A network message limit is always about <b className="text-fg">bytes</b>, never
          characters.
        </p>
      </Card>

      <Card title="2. The bytes, character by character">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-[12.5px]" data-testid="codepoint-table">
            <thead>
              <tr className="border-b border-line text-[10px] uppercase tracking-wide text-fg-subtle">
                <th className="py-1.5 pr-4 font-medium">Character</th>
                <th className="py-1.5 pr-4 font-medium">Unicode number</th>
                <th className="py-1.5 pr-4 font-medium">UTF-8 bytes (hex)</th>
                <th className="py-1.5 font-medium">Count</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line font-mono">
              {rows.slice(0, 40).map((r, i) => (
                <tr key={i}>
                  <td className="py-1 pr-4 text-fg">{r.char === ' ' ? '(space)' : r.char === '\n' ? '(newline)' : r.char}</td>
                  <td className="py-1 pr-4 text-fg-muted">{r.codePoint}</td>
                  <td className="py-1 pr-4 text-fg">{toHex(r.bytes)}</td>
                  <td className="py-1 text-fg-muted">{r.bytes.length}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {rows.length > 40 && <p className="mt-1 text-[11px] text-fg-subtle">... {rows.length - 40} more characters</p>}
        </div>
        <div className="mt-3">
          <ByteGrid bytes={bytes} segments={segments.slice(0, 40)} ariaLabel="UTF-8 bytes of the text" testId="utf8-grid" />
        </div>
        <p className="mt-2 text-[12px] text-fg-muted">
          Plain English letters need 1 byte. Accented letters need 2, most Chinese characters 3, emoji 4. UTF-8 was designed so
          that old ASCII text is already valid UTF-8.
        </p>
      </Card>

      <Card title="3. Damage experiment" subtitle="What happens when bytes go missing on the way?">
        <div className="mb-3 flex flex-wrap gap-2">
          <Pill active={cut} onClick={() => setCut(!cut)} testId="cut-toggle">
            Lose the last byte
          </Pill>
          <Pill active={strict} onClick={() => setStrict(!strict)} testId="strict-toggle">
            Strict decoding
          </Pill>
        </div>
        <div className="space-y-2">
          <ByteGrid bytes={received} ariaLabel="Received bytes" />
          {decodeError ? (
            <ErrorLine testId="decode-error">{decodeError}</ErrorLine>
          ) : (
            <p className="rounded-md border border-line bg-canvas px-3 py-2 font-mono text-[13px] text-fg" data-testid="decoded-text">
              {decoded}
            </p>
          )}
          <Explain>
            Try it with "Mixed" or "Emoji" text: losing one byte cuts the last character in half. With strict decoding the receiver
            notices and reports an error. With lenient decoding it quietly shows the replacement character (�) and carries on,
            which hides the damage. Prefer strict for data that matters.
          </Explain>
        </div>
      </Card>
    </div>
  )
}
