(function () {
  var TAG = "[ServerInfo]";
  try {
    var enmity = window.enmity;
    if (!enmity || !enmity.plugins || !enmity.plugins.registerPlugin) {
      console.log(TAG + " window.enmity not found");
      return;
    }

    var modules, common, Dialog, Toasts, React, Patcher;
    var GuildStore, GuildMemberStore, GuildMemberCountStore, GuildRoleStore, RelationshipStore;
    var UserStore, ChannelStore, GuildChannelStore, SelectedGuildStore, SelectedChannelStore;
    var ready = false;

    function find() {
      try {
        return modules.getByProps.apply(null, arguments);
      } catch (e) {
        return undefined;
      }
    }

    // Module lookups run lazily so a failure here can never stop the plugin from registering.
    function init() {
      if (ready) return;
      ready = true;
      modules = enmity.modules || {};
      common = modules.common || {};
      Dialog = common.Dialog;
      Toasts = common.Toasts;
      React = common.React;
      try {
        Patcher = enmity.patcher.create("ServerInfo");
      } catch (e) {
        console.log(TAG + " patcher unavailable", e && e.message);
      }

      GuildStore = find("getGuild", "getGuilds");
      GuildMemberStore = find("getMember", "getNick", "isMember");
      GuildMemberCountStore = find("getMemberCount");
      GuildRoleStore = find("getRoles", "getRole");
      RelationshipStore = find("isFriend", "getRelationships");
      UserStore = find("getUser", "getCurrentUser");
      ChannelStore = find("getChannel", "getMutableGuildChannelsForGuild") || find("getChannel");
      GuildChannelStore = find("getChannels", "getDefaultChannel") || find("getChannels");
      SelectedGuildStore = find("getGuildId", "getLastSelectedGuildId");
      SelectedChannelStore = find("getChannelId", "getLastSelectedChannelId");
    }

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
      init();
      if (!Dialog || !Dialog.show) return console.log(TAG + " Dialog module not found");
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

    function setup() {
        var sheets = find("openLazy", "hideActionSheet");
        var rowModule = find("ActionSheetRow");
        var ActionSheetRow = rowModule && rowModule.ActionSheetRow;
        if (!sheets || !ActionSheetRow || !React) {
          console.log(TAG + " action sheet modules not found; use /serverinfo");
          toast("ServerInfo: menu modules not found. Use /serverinfo.");
          return;
        }

        var patched = new WeakSet();

        function isRowGroup(el) {
          var c = el && el.props && el.props.children;
          return Array.isArray(c) && c.length > 0 && c.every(function (r) {
            return r && r.props && typeof r.props.label === "string";
          });
        }

        function findGroup(node, depth) {
          if (!node || depth > 12) return null;
          if (Array.isArray(node)) {
            for (var i = 0; i < node.length; i++) {
              var f = findGroup(node[i], depth + 1);
              if (f) return f;
            }
            return null;
          }
          if (typeof node !== "object") return null;
          if (isRowGroup(node)) return node;
          return findGroup(node.props && node.props.children, depth + 1);
        }

        function makeRow(guildId, sheetKey) {
          var row = React.createElement(ActionSheetRow, {
            key: "serverinfo-row",
            label: "Server Info",
            onPress: function () {
              try { sheets.hideActionSheet(sheetKey); } catch (e) {}
              setTimeout(function () { show(guildId); }, 350);
            }
          });
          var Group = rowModule.ActionSheetRowGroup || ActionSheetRow.Group;
          return Group ? React.createElement(Group, { key: "serverinfo-group" }, row) : row;
        }

        // Current layout: the actions list is a View whose children are components that all receive a `guild` prop.
        function findActionsList(node, depth) {
          if (!node || typeof node !== "object" || depth > 14) return null;
          if (Array.isArray(node)) {
            for (var i = 0; i < node.length; i++) {
              var f = findActionsList(node[i], depth + 1);
              if (f) return f;
            }
            return null;
          }
          var c = node.props && node.props.children;
          if (Array.isArray(c)) {
            var withGuild = c.filter(function (x) { return x && x.props && x.props.guild; });
            if (withGuild.length >= 3) return c;
          }
          return findActionsList(c, depth + 1);
        }

        var warned = false;

        function findAnyList(node, depth) {
          if (!node || typeof node !== "object" || depth > 14) return null;
          if (Array.isArray(node)) {
            var els = node.filter(function (x) { return x && typeof x === "object" && x.props; });
            if (els.length >= 3) return node;
            for (var i = 0; i < node.length; i++) {
              var f = findAnyList(node[i], depth + 1);
              if (f) return f;
            }
            return null;
          }
          return findAnyList(node.props && node.props.children, depth + 1);
        }

        function inject(result, guildId, sheetKey) {
          try {
            var list = findActionsList(result, 0);
            if (list) {
              var has = list.some(function (x) { return x && (x.key === "serverinfo-group" || x.key === "serverinfo-row"); });
              if (!has) list.splice(Math.min(3, list.length), 0, makeRow(guildId, sheetKey));
              return result;
            }
            // Older layout: a group of labelled rows
            var group = findGroup(result, 0);
            if (group) {
              var rows = group.props.children;
              if (!rows.some(function (r) { return r && r.key === "serverinfo-row"; })) {
                rows.splice(Math.min(1, rows.length), 0, makeRow(guildId, sheetKey));
              }
              return result;
            }
            // Last resort: any list of three or more sibling elements
            var any = findAnyList(result, 0);
            if (any) {
              var dup = any.some(function (x) { return x && (x.key === "serverinfo-group" || x.key === "serverinfo-row"); });
              if (!dup) any.splice(Math.min(3, any.length), 0, makeRow(guildId, sheetKey));
              return result;
            }
            if (!warned) {
              warned = true;
              toast("ServerInfo: couldn't add the menu row. Use /serverinfo.");
            }
          } catch (e) {
            console.log(TAG + " inject error", e && e.message);
          }
          return result;
        }

        function onRender(self, args, res) {
          var props = args && args[0];
          var id = props && props.guild && props.guild.id;
          return id ? inject(res, id, "GuildActionSheet:" + id) : res;
        }

        // The sheet default export is either a plain function or a React.memo/forwardRef wrapper.
        function patchInstance(instance) {
          var def = instance.default;
          if (typeof def === "function") {
            Patcher.after(instance, "default", onRender);
          } else if (def && typeof def.type === "function") {
            Patcher.after(def, "type", onRender);
          } else if (def && typeof def.render === "function") {
            Patcher.after(def, "render", onRender);
          } else {
            console.log(TAG + " unknown sheet component shape");
            toast("ServerInfo: unknown menu shape. Use /serverinfo.");
          }
        }

        if (!Patcher) return;
        Patcher.before(sheets, "openLazy", function (self, args) {
          try {
            var promise = args[0];
            var sheetKey = args[1];
            if (typeof sheetKey !== "string" || sheetKey.indexOf("GuildActionSheet") !== 0) return;
            if (!promise || typeof promise.then !== "function") return;
            promise.then(function (instance) {
              if (!instance || patched.has(instance)) return;
              patched.add(instance);
              patchInstance(instance);
            });
          } catch (e) {
            console.log(TAG + " openLazy patch error", e && e.message);
          }
        });
      }

    var ServerInfo = {
      name: "ServerInfo",
      version: "2.1.0",
      description: "Long-press a server icon and tap 'Server Info' (or run /serverinfo) to see details about it.",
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
        try {
          init();
          setup();
        } catch (e) {
          console.log(TAG + " onStart failed", e && e.message);
        }
      },
      onStop: function () {
        if (Patcher) Patcher.unpatchAll();
      }
    };

    enmity.plugins.registerPlugin(ServerInfo);
  } catch (e) {
    console.log(TAG + " failed to load", e && e.message);
  }
})();
