<img src="admin/admin.svg" width="100" height="100" />

# ioBroker.admin

![Number of Installations](http://iobroker.live/badges/admin-installed.svg)
![Number of Installations](http://iobroker.live/badges/admin-stable.svg)
[![NPM version](http://img.shields.io/npm/v/iobroker.admin.svg)](https://www.npmjs.com/package/iobroker.admin)

![Test and Release](https://github.com/ioBroker/ioBroker.admin/workflows/Test%20and%20Release/badge.svg)
[![Translation status](https://weblate.iobroker.net/widgets/adapters/-/admin/svg-badge.svg)](https://weblate.iobroker.net/engage/adapters/?utm_source=widget)
[![Downloads](https://img.shields.io/npm/dm/iobroker.admin.svg)](https://www.npmjs.com/package/iobroker.admin)

User interface for configuration and administration of ioBroker.

**This adapter uses Sentry libraries to automatically report exceptions and code errors to the developers.** For more details and for information on how to disable the error reporting, see [Sentry-Plugin Documentation](https://github.com/ioBroker/plugin-sentry#plugin-sentry)! Sentry reporting is used starting with js-controller 3.0.

## JSON config schema

The JSON config schema description can be found at [JSON config schema](/packages/jsonConfig/README.md).

## Using common.localLink

-   `%ip%` - ioBroker ip address (address of the admin)
-   `%secure%` or `%protocol%` - read from `native.secure` the value and use http or https
-   `%web_protocol%` - looking for the first instance of web (e.g., `web.0`) and get `native.secure` from `system.adapter.web.0`
-   `%instance%` - instance of the adapter
-   `%someField%` - get someField from `native` of this adapter instance
-   `%web.0_bind%` - get `native.bind` from `system.adapter.web.0`
-   `%native_someField%` - get someField from `native` of this adapter instance

## Scheduled restart

Some adapters are not stable, or the connection disappears after one or two days.
To fix this, there is a scheduled restart setting.
To activate scheduled restart, just define CRON condition when to restart adapter.

It is suggested to restart in the night, when no one uses the adapter, e.g. `0 3 * * *` - at 3:00 every day.

## Let's Encrypt Certificates

To manage and update, let's encrypt certificates you need to use [`iobroker.acme`](https://github.com/iobroker-community-adapters/ioBroker.acme) adapter.

You will have so-called "collections" of certificates. Each collection has its own domains.
You can select in the configuration of the admin adapter if and which a collection to use.

## Simple instance's settings page

The user has the possibility to limit the access to the instance configuration dialog.
For that, the option "Allow access only to specific instances" must be activated.
It could be found on the "Access to the instances" tab.
Additionally, the allowed instances should be selected in the appeared configuration table.

If this option is disabled, the simple configuration page could be accessed under `http://IP:8081/configs.html`

## AI assistant

The admin interface includes an AI assistant (the floating button in the lower-right corner). It can answer
questions about your ioBroker system, recommend adapters for a device or service, and — in "Actions" mode — make
changes after your explicit confirmation. The assistant must first be enabled in the admin instance settings
(`native.disableMcp` must be off); then pick an AI provider, credential and model in the assistant settings dialog.

### Using the assistant without an API key (external MCP client)

If you do not want to configure an AI provider/API key inside ioBroker, you can instead drive the assistant from
an external AI client (Claude Desktop, Codex, Gemini CLI, …). The client connects directly to ioBroker through the
MCP (Model Context Protocol) server.

Open the assistant and click the **"Use without an API key"** button (the cable icon in the header). The dialog
walks you through three steps:

1.  **Install the MCP server** — install the `iobroker.mcp` adapter, ideally as a web extension of your `web`
    (or `admin`) instance. It exposes ioBroker's tools to any MCP-compatible AI client. The dialog shows whether
    the adapter is already installed.
2.  **Add the MCP server in your AI client** — register a new MCP server in your client using the URL shown in the
    dialog, e.g. `http(s)://<host>:<port>/mcp`. The dialog lists the actual endpoint(s) of your installation (the
    embedded admin endpoint and any `web`/`mcp` instances) together with a copy button.
3.  **System prompt** — the same dialog also shows the exact system prompt the built-in assistant uses, with a
    read-only/actions toggle and a copy button. It is intentionally not reproduced here; copy it from the dialog and
    paste it as the system/instructions prompt in your AI client to get the same behaviour.

## Reverse proxy

The reverse proxy documentation can be found at [Reverse proxy](REVERSE_PROXY.md).

## Used icons

This project uses icons from [Flaticon](https://www.flaticon.com/).

ioBroker GmbH has a valid license for all used icons.
The icons may not be reused in other projects without the proper flaticon license or flaticon subscription.

[Older changelog](CHANGELOG_OLD.md)

## Changelog
<!--
    Placeholder for the next version (at the beginning of the line):
    ### **WORK IN PROGRESS**
-->
### **WORK IN PROGRESS**
- (@GermanBluefox) Shows where states and objects are used (tab "Usage", markers and filter in the objects tab, warning before deleting)
- (@GermanBluefox) Sentry no longer sends a session on every page load (session tracking off, only errors are reported)
- (@GermanBluefox) The filter of the quick access tab stays at the top while the cards scroll

### 8.3.27 (2026-12-10)
- (@GermanBluefox) Symbol in the menu while an AI client accesses ioBroker over MCP (#3783)
- (@GermanBluefox) No backup hint in Docker if BackItUp is not installed
- (@GermanBluefox) Warn and require confirmation when installing a listed adapter from a different GitHub repository (fork) (#3774)
- (@GermanBluefox) Booleans show the texts of `common.states` with the keys "0"/"1" in the objects tab and in the value editor (#3771, #3772)
- (@GermanBluefox) Fixed German translation of "Create a copy" (#3788)
- (@ofri-peretz) Log search: a compressed log file that disappears while it is read no longer crashes the adapter
- (@GermanBluefox) Role `indicator.maintenance.unreach` in the object editor (#3792)

### 8.3.26 (2026-12-04)
- (@GermanBluefox) Audit log: icons of the adapters and users
- (@GermanBluefox) Multihost: adapter updates also cover the other hosts with an older version
- (@GermanBluefox) Log tab: "Clear on disk permanent" also works with "All hosts"
- (@GermanBluefox) Ports that the adapter does not report itself, taken from `native.port`, are marked as assumed; with `common.declareUsedResources: false` no port is shown
- (@GermanBluefox) Log tab: errors and warnings can be marked as read, the counters then count only new ones (#3631)
- (@GermanBluefox) The objects warning limit of an instance can be changed in the instance list (expert mode) and directly at the warning of js-controller

### 8.3.25 (2026-12-02)
- (@GermanBluefox) Supports the repositories of js-controller 8, which keeps the content of a repository as a file of `system.repositories.files` instead of in `system.repositories`: the number of updates, the automatic update of the repository, the name and the read time of the repository in the adapter tab and the repository settings work with both versions. Saving the system settings keeps what the host read of a repository (also the file of js-controller 8) only as long as its link is unchanged, so a changed link is read anew
- (@GermanBluefox) Updated `@iobroker/socket-classes` to 2.13.1, which answers the repository for the GUI from these files instead of asking the host for all of it, and `@iobroker/mcp-server` to 1.10.4, whose tools `search_adapter_repository`, `list_adapter_updates` and `upgrade_adapter` read them

### 8.3.24 (2026-12-02)
- (@GermanBluefox) Shorter name of the tab "Audit log" in the other languages, e.g. "Änderungen" in German
- (@GermanBluefox) Audit log: changes made over MCP are shown as "MCP via <instance>"
- (@GermanBluefox) Audit log: restarts of instances are shown, with a filter of their own (with a js-controller that logs them)
- (@GermanBluefox) The AI chat marks what it changes with `from` = `system.adapter.admin.0.mcp` (`@iobroker/mcp-server` 1.10.3)

### 8.3.23 (2026-12-01)
- (@muetze303) The width of the title column in the instance list can be changed and is remembered (#3773)
- (@GermanBluefox) "Install a specific version" marks the version installed before as "(previous)", with js-controller 8 (#3751)
- (@GermanBluefox) The data points of the overview chart can be chosen from `system.*` also without expert mode (#3768)
- (@GermanBluefox) The "System status" tile shows "Attention" with open system notifications of the host, e.g. an OS without security updates; a click shows them (#3535)
- (@oweitman) Object edit dialog: a dialog edits `common.states` of number, string and boolean states, checked against `min`, `max` and `step` (#3770)
- (@GermanBluefox) Improved authentication
- (@GermanBluefox) New tab "Audit log": installed, updated and deleted adapters and instances and their changed settings, from the js-controller with audit log (#3775)

## License

The MIT License (MIT)

Copyright (c) 2014-2026 bluefox <dogafox@gmail.com>

[Full license text](LICENSE)
