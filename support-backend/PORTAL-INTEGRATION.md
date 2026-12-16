# Support portal integration

The staging widget in assets/kpm-support.js activates only at the exact staging origin configured in wrangler.toml. The customer, partner and admin pages need their existing KPM login and support scripts. The widget checks window.KPMAuth.getUser() and the matching sessionStorage entry when opened. Signing out clears the inbox and stops audio. Other hosts retain the existing preview widget.

The Worker validates each bearer token through GET /api/auth/account/me at the configured HTTPS KPM account origin. No alternate signing secret is needed. Customer and partner sessions are scoped to their own conversations. An administrator must open the widget once to register a support user. A Super Admin can then grant or revoke inbox access in Admin permissions. An enabled administrator can view unassigned conversations and conversations assigned to them. Super Admin can review all conversations. Access grants are specific to this service.

Use New request to create a conversation. The message list polls every five seconds while visible. The inbox returns the latest 100 conversations and 300 messages per conversation. Unread counts persist across sessions. This is not external push or email delivery. Staff can claim an inquiry and create a ticket. Voice requires an assigned administrator, microphone permission and both participants viewing the same thread. Call controls use direct WebRTC audio with no TURN relay. Test only with synthetic records.

Keep the staging host private until the portal routes, authentication configuration and release gates in README.md have been reviewed.
