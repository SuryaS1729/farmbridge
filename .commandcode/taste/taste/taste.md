# Taste
- Prefers the agent to actually run setup/CLI steps itself (e.g. configuring an MCP server) rather than only handing over instructions to paste. Confidence: 0.55
- Writes terse, high-level prompts ("yeah", "continue", "make a small mockup of X using the MCP") and expects the agent to proceed through multi-step work autonomously without checking in for confirmation. Confidence: 0.6
- Wants each independent change committed separately ("commit them separately") rather than bundled into one commit, and pushes only when asked. Confidence: 0.7
- Wants shadcn/ui components for the web app, but NOT on mobile — mobile UI is styled by hand. Confidence: 0.7
- Optimises the farmer mobile app for light mode first (most farmers use light mode); dislikes dark/coloured card backgrounds there. Confidence: 0.7
- Dislikes prefilled default values in dialogs that commit something (e.g. an accept dialog auto-filling a pickup date) — a stray click would trigger it; leave such fields empty/optional. Confidence: 0.7
