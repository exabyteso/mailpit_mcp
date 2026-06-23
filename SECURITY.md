# Security

This project is a **local development tool**. It connects only to a Mailpit instance you run (default `http://127.0.0.1:8025`).

## What this repo does not contain

- No API keys, passwords, or tokens are shipped in source code.
- No integration with secret managers (Phantom, 1Password, etc.).
- No project-specific test users, hostnames, or private infrastructure details.

## Configuration

Set credentials **only via environment variables** on your machine (see `.env.example`). Never commit `.env`.

Optional `MAILPIT_AUTH_USER` / `MAILPIT_AUTH_PASS` are read at runtime for Mailpit UI/API basic auth — they are not logged by this server.

## Reporting

Open a GitHub issue on [exabyteso/mailpit_mcp](https://github.com/exabyteso/mailpit_mcp) for security concerns.
