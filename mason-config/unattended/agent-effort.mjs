// Runs before every Agent call in an unattended run, set up by run-settings.json.
// Refuses an effort level outside the range run.ps1 allows. With no level, the agent runs at the run's own.
import { readFileSync } from 'node:fs'

const allowed = (process.env.UNATTENDED_EFFORTS ?? '').split(' ').filter(Boolean)
const effort = JSON.parse(readFileSync(0, 'utf8')).tool_input?.effort

if (allowed.length && effort && !allowed.includes(effort)) {
  console.log(
    JSON.stringify({
      hookSpecificOutput: {
        hookEventName: 'PreToolUse',
        permissionDecision: 'deny',
        permissionDecisionReason: `This run allows only these effort levels: ${allowed.join(', ')}. Make the call again with one of them.`,
      },
    }),
  )
}
