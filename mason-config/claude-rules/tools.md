# Tools

- Cloudflare: use the `cf` CLI unless the project has a Wrangler configuration file.
- Local dev servers and test runs on Mason's PC listen on `127.0.0.1`, not all interfaces. Windows asks him to allow network access for any program that listens beyond localhost. Before starting something that can't be bound to localhost, tell him to expect the prompt.
- Python: install packages in a virtual environment (`python -m venv .venv`), never with a plain `pip install` into the system Python. For one-off scripts, put the environment in the scratchpad. Never install packages into the Python bundled with KiCad or another app.
