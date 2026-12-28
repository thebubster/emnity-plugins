(() => {
    const registerPlugin =
        window.enmity?.plugins?.registerPlugin || globalThis.registerPlugin;
    const { getByProps, getByName } = window.enmity.modules;
    const { React, Dialog, Toasts, Messages } = window.enmity.modules.common;
    const { create } = window.enmity.patcher;

    const Patcher = create("ServerInfo");

    const GuildStore = getByProps("getGuild", "getGuilds");
    const GuildMemberStore = getByProps("getMembers", "getMember", "isMember");
    const GuildRoleStore = getByProps("getRoles", "getRole");
    const RelationshipStore = getByProps("isFriend", "isBlocked", "getRelationships");
    const UserStore = getByProps("getUser", "getCurrentUser");
    const ChannelStore = getByProps("getChannels", "getChannel");
    const SelectedGuildStore = getByProps("getGuildId", "getLastSelectedGuildId");

    function resolveUserLabel(guildId, uid) {
        const u = UserStore?.getUser?.(uid);
        const nick = GuildMemberStore?.getNick?.(guildId, uid);
        if (u && nick) return `${nick} (@${u.username})`;
        if (u) return `@${u.username}`;
        if (nick) return `${nick} (${uid})`;
        return `ID: ${uid}`;
    }

    function getGuildDetails(guildId) {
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
    }

    function openServerInfoModal(guildId) {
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
    }

    const ServerInfoPlugin = {
        name: "ServerInfo",
        version: "1.0.3",
        description: "View detailed server info, friends, and blocked users in a server.",
        authors: [{ name: "Custom Port", id: "000000000000000000" }],

        onStart() {
            const ActionSheet = getByName("ActionSheet", { default: false });

            if (ActionSheet?.default) {
                Patcher.before(ActionSheet, "default", (_, args) => {
                    const props = args[0];
                    if (!props?.children) return;

                    const guildId = SelectedGuildStore?.getGuildId?.();
                    const guild = guildId ? GuildStore?.getGuild?.(guildId) : null;
                    if (!guild) return;

                    const titleText =
                        typeof props?.header?.title === "string"
                            ? props.header.title
                            : props?.header?.props?.title;

                    if (titleText !== guild.name) return;

                    const childrenArray = Array.isArray(props.children)
                        ? props.children
                        : [props.children];

                    if (childrenArray.some((c) => c?.key === "enmity-server-info-btn")) return;

                    const ActionSheetRow = getByProps("ActionSheetRow")?.ActionSheetRow;
                    if (ActionSheetRow) {
                        childrenArray.unshift(
                            React.createElement(ActionSheetRow, {
                                key: "enmity-server-info-btn",
                                label: "Server Info",
                                onPress: () => {
                                    ActionSheet.hideActionSheet?.();
                                    setTimeout(() => openServerInfoModal(guildId), 250);
                                },
                            })
                        );
                        props.children = childrenArray;
                    }
                });
            }

            if (Messages?.sendMessage) {
                Patcher.instead(Messages, "sendMessage", (self, args, orig) => {
                    const [, msg] = args;
                    if (msg?.content?.trim().toLowerCase() === ".serverinfo") {
                        const guildId = SelectedGuildStore?.getGuildId?.();
                        if (guildId) {
                            openServerInfoModal(guildId);
                        } else {
                            Toasts?.open?.({ content: "Open a server channel first." });
                        }
                        return;
                    }
                    return orig.apply(self, args);
                });
            }
        },

        onStop() {
            Patcher.unpatchAll();
        },
    };

    if (registerPlugin) {
        registerPlugin(ServerInfoPlugin);
    }
})();
