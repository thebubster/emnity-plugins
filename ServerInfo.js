(function () {
  var TAG = "[ServerInfo]";
  try {
    var enmity = window.enmity;
    if (!enmity || !enmity.plugins || !enmity.plugins.registerPlugin) {
      console.log(TAG + " window.enmity not found");
      return;
    }

    var modules = enmity.modules;
    var common = modules.common || {};
    var Dialog = common.Dialog;
    var Toasts = common.Toasts;
    var Messages = common.Messages;
    var Patcher = enmity.patcher.create("ServerInfo");

    function find() {
      try {
        return modules.getByProps.apply(null, arguments);
      } catch (e) {
        return undefined;
      }
    }

    var GuildStore = find("getGuild", "getGuilds");
    var GuildMemberStore = find("getMember", "getNick", "isMember");
    var GuildMemberCountStore = find("getMemberCount");
    var GuildRoleStore = find("getRoles", "getRole");
    var RelationshipStore = find("isFriend", "getRelationships");
    var UserStore = find("getUser", "getCurrentUser");
    var ChannelStore = find("getChannel", "getMutableGuildChannelsForGuild") || find("getChannel");
    var GuildChannelStore = find("getChannels", "getDefaultChannel") || find("getChannels");
    var SelectedGuildStore = find("getGuildId", "getLastSelectedGuildId");
    var SelectedChannelStore = find("getChannelId", "getLastSelectedChannelId");

    function toast(text) {
      try {
        if (Toasts && Toasts.open) Toasts.open({ content: text });
      } catch (e) {}
    }

    function userLabel(uid) {
      var u = UserStore && UserStore.getUser ? UserStore.getUser(uid) : null;
      if (!u) return "ID: " + uid;
      return "@" + (u.username || uid);
    }

    function createdDate(id) {
      // Discord snowflake: ms since 2015-01-01 is the id >> 22
      var ms = Math.floor(Number(id) / 4194304) + 1420070400000;
      return new Date(ms).toLocaleDateString(undefined, {
        year: "numeric",
        month: "short",
        day: "numeric"
      });
    }

    function countRoles(guildId, guild) {
      var roles = (GuildRoleStore && GuildRoleStore.getRoles && GuildRoleStore.getRoles(guildId)) || guild.roles || {};
      return roles instanceof Map ? roles.size : Object.keys(roles).length;
    }

    function countChannels(guildId) {
      try {
        var all = GuildChannelStore && GuildChannelStore.getChannels && GuildChannelStore.getChannels(guildId);
        if (!all) return "?";
        var total = 0;
        ["SELECTABLE", "VOCAL"].forEach(function (key) {
          if (Array.isArray(all[key])) total += all[key].length;
        });
        return total;
      } catch (e) {
        return "?";
      }
    }

    function relationships(guildId) {
      var friends = [];
      var blocked = [];
      try {
        var rels = (RelationshipStore && RelationshipStore.getRelationships && RelationshipStore.getRelationships()) || {};
        var entries = rels instanceof Map ? Array.from(rels.entries()) : Object.keys(rels).map(function (k) { return [k, rels[k]]; });
        entries.forEach(function (entry) {
          var uid = entry[0];
          var type = entry[1];
          if (type !== 1 && type !== 2) return;
          if (GuildMemberStore && GuildMemberStore.isMember && !GuildMemberStore.isMember(guildId, uid)) return;
          (type === 1 ? friends : blocked).push(userLabel(uid));
        });
      } catch (e) {
        console.log(TAG + " relationships error", e && e.message);
      }
      return { friends: friends, blocked: blocked };
    }

    function buildSummary(guildId) {
      var guild = GuildStore && GuildStore.getGuild ? GuildStore.getGuild(guildId) : null;
      if (!guild) return null;

      var members = GuildMemberCountStore && GuildMemberCountStore.getMemberCount
        ? GuildMemberCountStore.getMemberCount(guildId)
        : guild.memberCount;
      var rel = relationships(guildId);
      var lines = [
        "Server ID: " + guild.id,
        "Owner: " + userLabel(guild.ownerId),
        "Created: " + createdDate(guild.id),
        "Members: " + (members || "Unknown"),
        "Channels: " + countChannels(guildId) + " | Roles: " + countRoles(guildId, guild),
        "Boosts: Level " + (guild.premiumTier || 0) + " (" + (guild.premiumSubscriberCount || 0) + " boosts)"
      ];
      if (guild.description) lines.push("", "Description:", guild.description);
      lines.push("", "Friends in server (" + rel.friends.length + "):", rel.friends.length ? rel.friends.join(", ") : "None");
      lines.push("", "Blocked in server (" + rel.blocked.length + "):", rel.blocked.length ? rel.blocked.join(", ") : "None");
      return { title: guild.name, body: lines.join("\n") };
    }

    function currentGuildId(message) {
      var id = message && message.guild && message.guild.id;
      if (id) return id;
      id = SelectedGuildStore && SelectedGuildStore.getGuildId && SelectedGuildStore.getGuildId();
      if (id) return id;
      var channelId = (message && message.channel && message.channel.id) ||
        (SelectedChannelStore && SelectedChannelStore.getChannelId && SelectedChannelStore.getChannelId());
      var channel = channelId && ChannelStore && ChannelStore.getChannel ? ChannelStore.getChannel(channelId) : null;
      return channel ? channel.guild_id : null;
    }

    function show(guildId) {
      if (!guildId) return toast("Open a server channel first.");
      var info;
      try {
        info = buildSummary(guildId);
      } catch (e) {
        console.log(TAG + " build error", e && e.message);
      }
      if (!info) return toast("Could not load server info.");
      Dialog.show({ title: info.title, body: info.body, confirmText: "Close" });
    }

    var ServerInfo = {
      name: "ServerInfo",
      version: "2.0.0",
      description: "Adds /serverinfo (or typing .serverinfo) to show details about the current server.",
      authors: [{ name: "thebubster", id: "0" }],

      commands: [
        {
          name: "serverinfo",
          description: "Show information about the current server",
          options: [],
          execute: function (args, message) {
            show(currentGuildId(message));
          }
        }
      ],

      onStart: function () {
        if (!Messages || !Messages.sendMessage) return;
        Patcher.instead(Messages, "sendMessage", function (self, args, orig) {
          var msg = args[1];
          if (msg && typeof msg.content === "string" && msg.content.trim().toLowerCase() === ".serverinfo") {
            show(currentGuildId(null));
            return;
          }
          return orig.apply(self, args);
        });
      },

      onStop: function () {
        Patcher.unpatchAll();
      }
    };

    enmity.plugins.registerPlugin(ServerInfo);
  } catch (e) {
    console.log(TAG + " failed to load", e && e.message);
  }
})();
