// Runs when an agent starts in an unattended run, set up by run-settings.json.
// Tells the agent how to keep its place when its context is trimmed.
import { mkdirSync, readFileSync } from 'node:fs'

const { UNATTENDED_KIT: kit, UNATTENDED_RUN: run } = process.env
if (kit && run) {
  const scratch = `${run}/scratch`
  const notes = `${scratch}/notes`
  mkdirSync(notes, { recursive: true })
  const additionalContext = readFileSync(`${kit}/agent-context.md`, 'utf8')
    .replaceAll('{notes}', notes)
    .replaceAll('{scratch}', scratch)
  console.log(JSON.stringify({ hookSpecificOutput: { hookEventName: 'SubagentStart', additionalContext } }))
}
