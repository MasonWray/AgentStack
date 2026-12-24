Choose the effort level of every agent you start, with the `effort` setting on the `Agent` call. Mason asked for this, to make the usage limit last longer without losing quality. Use only `{min}` or `{max}`, or a level between them. These levels replace the ones in AgentStack's skills.

- **`{min}`:** clearly described work that a test or another check would catch if it went wrong, such as a planned feature, tests, tools, docs or merging.
- **`{max}`:** art and anything else judged by eye, hard bugs, networking, performance, design decisions, and every independent check or judge. Use it whenever you're unsure.
- If work done at `{min}` fails its check, give it to a fresh agent at `{max}`. Don't try `{min}` again.
- End each agent's description with its level, such as "Field: ground and wall ({max})", so Mason can see it.
- Give agents that start their own agents these same rules.
