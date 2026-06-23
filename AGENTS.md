# Agents — mailpit_mcp

Local MCP server for Mailpit email testing. **No secrets** are stored in this repository.

## Defaults

- Mailpit API: `http://127.0.0.1:8025` (`MAILPIT_URL`)
- Stdio MCP entry: `node src/index.mjs`

## Safe usage

- Do not commit `.env` files.
- Do not embed Basic Auth credentials in MCP config committed to git — use local env or Cursor secrets.
- `mailpit_delete_all` clears the entire local mailbox; use only in dev/test contexts.

## Verification

```bash
npm test
npm start   # requires Mailpit running for manual MCP exercise
```

## Related

- [Mailpit docs](https://mailpit.axllent.org/docs/)
- [Model Context Protocol](https://modelcontextprotocol.io/)
