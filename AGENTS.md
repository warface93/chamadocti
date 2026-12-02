# Architecture rules
- Equipment loans and returns must use the database loan/return RPCs rather than directly changing inventory status, so stock updates remain atomic and history is preserved.
- Share scheduling, equipment selection, location-description and quantity validation helpers between meeting forms and their tests to keep creation and editing consistent.
- Keep meeting cancellation audit server-owned and retain outstanding loans until the existing return RPC records physical returns, so cancellation cannot fabricate stock availability.
- Derive equipment labels and addable options from the shared catalog, with server availability mappings; inventory loans and returns stay type-agnostic to preserve stock history.
- Bound dialogs and alerts centrally and scroll only their body while keeping headers and explicit footers outside it, so forms fit short viewports without per-page fixes.
- Store administrative request alerts separately with server-owned shared reads and private per-admin broadcast doorbells; keep message notifications unchanged so request alerts cannot interfere with chat or user permissions.
- Mount request notification subscriptions once in the persistent header; debounce refetches, resync on reconnect, and deduplicate alerts across tabs so navigation and bursts do not replay sounds.
