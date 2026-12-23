// Made-up log events in the shape Claude Code writes. Nothing here comes from a real run.

export const at = (clock: string) => `2026-01-31T${clock}.000Z`;
export const ms = (clock: string) => Date.parse(at(clock));

interface From {
  time?: string;
  agent?: string;
}
const from = ({ time, agent }: From) => ({
  parent_tool_use_id: agent ?? null,
  ...(time && { timestamp: at(time) }),
});

export const says = (text: string, options: From = {}) =>
  JSON.stringify({ type: "assistant", ...from(options), message: { content: [{ type: "text", text }] } });

export const calls = (id: string, name: string, input: object, options: From = {}) =>
  JSON.stringify({ type: "assistant", ...from(options), message: { content: [{ type: "tool_use", id, name, input }] } });

export const result = (id: string, options: From & { error?: string } = {}) =>
  JSON.stringify({
    type: "user",
    ...from(options),
    message: { content: [{ type: "tool_result", tool_use_id: id, content: options.error ?? "ok", is_error: !!options.error }] },
  });

export const taskEnds = (id: string, status: string, time: string) =>
  JSON.stringify({ type: "system", subtype: "task_notification", tool_use_id: id, status, written_at: at(time) });

export const usage = (windows: object, time?: string) =>
  JSON.stringify({ type: "rate_limit_event", rate_limit_info: { unifiedWindows: windows }, ...(time && { written_at: at(time) }) });
