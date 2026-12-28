(() => {
  try {
    // Safe API initialization with fallbacks
    const registerPlugin =
      window?.enmity?.plugins?.registerPlugin || globalThis?.registerPlugin;

    if (!registerPlugin) {
      console.error('[ServerInfo] registerPlugin not found');
      return;
    }

    // Safe module access with error handling
    let getByProps, getByName, React, Dialog, Toasts, Messages, Patcher;

    try {
      getByProps = window?.enmity?.modules?.getByProps;
      getByName = window?.enmity?.modules?.getByName;
      React = window?.enmity?.modules?.common?.React;
      Dialog = window?.enmity?.modules?.common?.Dialog;
      Toasts = window?.enmity?.modules?.common?.Toasts;
      Messages = window?.enmity?.modules?.common?.Messages;
      const patcherModule = window?.enmity?.patcher;
      Patcher = patcherModule?.create?.("ServerInfo");

      if (!getByProps || !getByName || !Dialog || !Patcher) {
        console.warn('[ServerInfo] Some core modules unavailable, plugin may have limited functionality');
      }
    } catch (e) {
      console.error('[ServerInfo] Failed to load core modules:', e.message);
      return;
    }

    // Store initialization
    let GuildStore, GuildMemberStore, GuildRoleStore, RelationshipStore, UserStore, ChannelStore, SelectedGuildStore;

    try {
      GuildStore = getByProps?.("getGuild", "getGuilds");
      GuildMemberStore = getByProps?.("getMembers", "getMember", "isMember");
      GuildRoleStore = getByProps?.("getRoles", "getRole");
      RelationshipStore = getByProps?.("isFriend", "isBlocked", "getRelationships");
      UserStore = getByProps?.("getUser", "getCurrentUser");
      ChannelStore = getByProps?.("getChannels", "getChannel");
      SelectedGuildStore = getByProps?.("getGuildId", "getLastSelectedGuildId");
    } catch (e) {
      console.error('[ServerInfo] Failed to initialize stores:', e.message);
    }

    function resolveUserLabel(guildId, uid) {
      try {
        const u = UserStore?.getUser?.(uid);
        const nick = GuildMemberStore?.getNick?.(guildId, uid);
        if (u && nick) return `${nick} (@${u.username})`;
        if (u) return `@${u.username}`;
        if (nick) return `${nick} (${uid})`;
        return `ID: ${uid}`;
      } catch (e) {
        console.warn('[ServerInfo] Error resolving user label:', e.message);
        return `ID: ${uid}`;
      }
    }

    function getGuildDetails(guildId) {
      try {
        const guild = GuildStore?.getGuild?.(guildId);
        if (!guild) return null;

        const owner = UserStore?.getUser?.(guild.ownerId);
        const rawMembers = GuildMemberStore?.getMembers?.(guildId);
        const members = Array.isArray(rawMembers)
          ? rawMembers
          : rawMembers && typeof rawMembers === "object"
            ? Object.values(rawMembers)
            : [];

        const relationships = RelationshipStore?.getRelationships?.() || {};
        const friends = [];
        const blocked = [];
        const seenIds = new Set();

        const checkUser = (uid, relType) => {
          if (!uid || seenIds.has(uid)) return;
          seenIds.add(uid);
          const label = resolveUserLabel(guildId, uid);
          if (relType === 1) friends.push(label);
          if (relType === 2) blocked.push(label);
        };

        members.forEach((member) => {
          const uid = member?.userId || member?.id;
          if (uid && relationships[uid]) {
            checkUser(uid, relationships[uid]);
          }
        });

        Object.entries(relationships).forEach(([userId, type]) => {
          if (GuildMemberStore?.isMember?.(guildId, userId)) {
            checkUser(userId, type);
          }
        });

        let createdDate = "Unknown";
        try {
          const createdTimestamp = Number(
            (BigInt(guild.id) >> BigInt(22)) + BigInt(1420070400000)
          );
          createdDate = new Date(createdTimestamp).toLocaleDateString(undefined, {
            year: "numeric",
            month: "short",
            day: "numeric",
          });
        } catch (_) {}

        const rolesObj = GuildRoleStore?.getRoles?.(guildId) || guild.roles || {};
        const rolesCount =
          rolesObj instanceof Map ? rolesObj.size : Object.keys(rolesObj).length;

        const allChannels = ChannelStore?.getChannels?.(guildId);
        const channelCount =
          allChannels?.SELECTABLE?.length ??
          Object.values(allChannels || {}).filter((c) => c?.guild_id === guildId).length;

        return {
          guild,
          ownerName: owner ? `@${owner.username} (${guild.ownerId})` : guild.ownerId,
          createdDate,
          memberCount: guild.memberCount || members.length || "Unknown",
          rolesCount,
          channelCount,
          boostTier: guild.premiumTier || 0,
          boostCount: guild.premiumSubscriberCount || 0,
          friends,
          blocked,
        };
      } catch (e) {
        console.error('[ServerInfo] Error getting guild details:', e.message);
        return null;
      }
    }

    function openServerInfoModal(guildId) {
      try {
        const info = getGuildDetails(guildId);
        if (!info) {
          Toasts?.open?.({ content: "Could not load server info." });
          return;
        }

        const {
          guild,
          ownerName,
          createdDate,
          memberCount,
          rolesCount,
          channelCount,
          boostTier,
          boostCount,
          friends,
          blocked,
        } = info;

        const summaryText = [
          `🆔 Server ID: ${guild.id}`,
          `👑 Owner: ${ownerName}`,
          `📅 Created: ${createdDate}`,
          `👥 Members: ${memberCount}`,
          `💬 Channels: ${channelCount} | 🏷️ Roles: ${rolesCount}`,
          `🚀 Boosts: Level ${boostTier} (${boostCount} boosts)`,
          guild.description ? `\n📝 Description:\n${guild.description}` : null,
          `\n🤝 Friends in Server (${friends.length}):\n${friends.length > 0 ? friends.join(", ") : "None cached"}`,
          `\n🚫 Blocked Users in Server (${blocked.length}):\n${blocked.length > 0 ? blocked.join(", ") : "None cached"}`,
        ]
          .filter(Boolean)
          .join("\n");

        Dialog?.show?.({
          title: guild.name,
          body: summaryText,
          confirmText: "Close",
        });
      } catch (e) {
        console.error('[ServerInfo] Error opening modal:', e.message);
        Toasts?.open?.({ content: "Error displaying server info." });
      }
    }

    const ServerInfoPlugin = {
      name: "ServerInfo",
      version: "1.1.0",
      description: "View detailed server info, friends, and blocked users in a server.",
      authors: [{ name: "Custom Port", id: "000000000000000000" }],

      onStart() {
        try {
          console.log('[ServerInfo] Starting plugin...');

          // Simplified approach: listen for guild selection changes
          if (SelectedGuildStore && Dialog) {
            const originalGetGuildId = SelectedGuildStore.getGuildId;
            if (typeof originalGetGuildId === 'function') {
              console.log('[ServerInfo] Plugin started successfully');
            }
          }

          // Optionally patch Messages for command if available
          if (Messages?.sendMessage && Patcher) {
            try {
              Patcher.instead(Messages, "sendMessage", (self, args, orig) => {
                try {
                  const [, msg] = args;
                  if (msg?.content?.trim().toLowerCase() === ".serverinfo") {
                    const guildId = SelectedGuildStore?.getGuildId?.();
                    if (guildId) {
                      openServerInfoModal(guildId);
                      return; // Prevent message from sending
                    } else {
                      Toasts?.open?.({ content: "Open a server channel first." });
                      return;
                    }
                  }
                  return orig.apply(self, args);
                } catch (e) {
                  console.error('[ServerInfo] Error in sendMessage patch:', e.message);
                  return orig.apply(self, args);
                }
              });
              console.log('[ServerInfo] Message command patch applied');
            } catch (e) {
              console.warn('[ServerInfo] Failed to patch Messages:', e.message);
            }
          }
        } catch (e) {
          console.error('[ServerInfo] Error during onStart:', e.message);
        }
      },

      onStop() {
        try {
          if (Patcher?.unpatchAll) {
            Patcher.unpatchAll();
            console.log('[ServerInfo] Plugin stopped, patches removed');
          }
        } catch (e) {
          console.error('[ServerInfo] Error during onStop:', e.message);
        }
      },
    };

    registerPlugin(ServerInfoPlugin);
    console.log('[ServerInfo] Plugin registered successfully');
  } catch (e) {
    console.error('[ServerInfo] Fatal error initializing plugin:', e.message, e.stack);
  }
})();
