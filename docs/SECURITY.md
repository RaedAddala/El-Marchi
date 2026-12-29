# Security

## Reporting a weakness

Do not open an issue. Use **Report a vulnerability** on the Security tab of this repository, and say what you did, what happened and how to repeat it. Test on [a store of your own](../infra/README.md), never on somebody else's. Only the newest version gets fixes.

## What protects a store

- **Signing in.** Passwords have at least 12 characters and are stored with argon2id. Wrong ones slow down the account and the address. Codes by mail can be offered, or required of staff. Changing a password ends all other sessions, and sensitive actions ask for it again.
- **Sessions.** An `HttpOnly` cookie bound to the store's address and replaced every hour. The database holds only hashes of sessions, links and codes.
- **Requests.** Changes must come from the store's own pages, as JSON. Every route says who may call it, and the owner of an object is checked as well as the role.
- **Pages.** The content security policy allows only the store's own scripts. Inline styles are allowed, because Angular writes them.
- **Pictures** are decoded and encoded again: neither the upload nor its metadata is kept.
- **Payments.** Card details never reach the store, and a provider's message is always checked with the provider.
- **Containers.** Only the proxy can be reached from outside. Proxy, web server and API run without root on a read-only file system.
- **Logs** leave out passwords, codes, addresses and search texts.

## What is up to whoever runs it

Keep `.env` private, install new versions, and never load the example data into a public store: its passwords are in this repository.
