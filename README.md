# Enmity Server Info Plugin

A plugin for Enmity that displays detailed server information including owner, creation date, member count, channels, roles, boosts, and cached friends and blocked users.

## Installation

### Option 1: One-Click Install (Recommended)

Visit the plugin store page and click the **Install plugin** button:

👉 **[https://thebubster.github.io/emnity-plugins/](https://thebubster.github.io/emnity-plugins/)**

The button will automatically open Enmity and install the plugin.

### Option 2: Direct Plugin URL

Copy this URL and use Enmity's **Install plugin from URL** option:

```text
https://raw.githubusercontent.com/thebubster/emnity-plugins/main/ServerInfo.js
```

## Usage

After installing, open any server channel and type:

```
/serverinfo   (or send: .serverinfo)
```

A modal will appear displaying:
- 🆔 Server ID
- 👑 Owner name and ID
- 📅 Creation date
- 👥 Member count
- 💬 Channel and role counts
- 🚀 Boost level and count
- 📝 Server description (if available)
- 🤝 Cached friends in the server
- 🚫 Cached blocked users in the server

## Troubleshooting

If the plugin doesn't appear after installation:
1. Restart the Discord/Enmity app
2. Check Enmity's console for `[ServerInfo]` logs
3. Ensure you're using the latest version of Enmity

## Version

**2.0.0** - Rewritten for Hermes compatibility; adds a `/serverinfo` slash command.

## Support

If you encounter issues, please check the console logs (look for `[ServerInfo]` prefix) for debugging information.
