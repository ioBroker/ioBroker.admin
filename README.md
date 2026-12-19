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
- (@GermanBluefox) Health: "Free up disk space" shows what can go on a host (old backups, log files, temporary files, npm cache) and deletes it after a confirmation; what needs root, and everything on another host, is offered as commands for the shell
- (@GermanBluefox) Christmas: from the 1st of December to the 5th of January the logo wears a hat and Mio dresses up; the tree button in the menu hides it in this browser
- (@GermanBluefox) Added a switch to turn off the pop-ups of the system status while the number on "Health" stays (#3822)
- (@dodoshell) An answer of the assistant, Mio, the log search, the usages or the health check for a tab that was closed in the meantime no longer stops admin (#3825)
- (@GermanBluefox) Rating: a comment with a question mark is not sent at once; the dialog says that the developer does not answer ratings and links the forum and the issues of the adapter
- (@GermanBluefox) Health: adapters that are installed on a host without an instance there; Mio uninstalls them on that host
- (@ofri-peretz) Adapter files: requesting a directory under `/adapter/admin/` returns 404 instead of crashing the adapter
- (@GermanBluefox) Assistant: MCP tools that change something (e.g. `clear_notifications`, `start_backup`, `write_log`) are no longer offered in read mode and need confirmation in act mode (#3812)
- (@GermanBluefox) Assistant: the prompt for external MCP clients no longer mentions admin-only tools (#3812)
- (@searchformyusername) Log search includes the last hour of the day when the clocks go back (#3813)
- (@GermanBluefox) Health: "Open" resolves the placeholders of a link (`%web_port%`, ...) as the intro page does, e.g. of a vis-2 view
- (@GermanBluefox) Health: an instance can be hidden in "What Mio checks", with everything that is reported about it or by it
- (@GermanBluefox) Health: the summary of Mio asks the assistant as a free question (`purpose: 'chat'`): its rules read "Seite 21_Alarm" of the findings as a command and set an alarm
- (@GermanBluefox) Health: the scenes in `scene.0` are no longer reported as objects of a deleted instance, so a repair no longer deletes them (#3817)
- (@GermanBluefox) Health: missing members of scenes are found: the check looked for scenes of an adapter `scene` instead of `scenes`
- (@GermanBluefox) Safari over plain HTTP no longer loads the whole page again on a click in the object browser or when a link, Mio, the assistant, the notifications or the usages open another tab (#3819)
- (@GermanBluefox) Updated gui-components to 10.4.17: tooltips for the connection and error icons of a device in the object browser (#3807, #3809)
- (@GermanBluefox) Hosts: a Docker container is updated to the newest image of its tag from admin, through [iob-docker-agent](https://github.com/ioBroker/iob-docker-agent) on the Docker host: a container icon on the host shows a newer image, the dialog checks for one, updates with a backup before and shows the progress and the result; also from the notifications `dockerUpdate` and `dockerImageUpdateFailed`. Needs js-controller 8.1
- (@GermanBluefox) Health: an offline Ping target or MQTT client is reported by itself, and no longer its host or the channel of the clients as unreachable (#3818)
- (@GermanBluefox) Object browser: the usage markers follow a changed alias target, enum, custom setting or script without reopening the tab
- (@GermanBluefox) Health: data points with objects below them, missing folders and channels above the objects of an instance, and objects of adapters that are not installed are reported (#3821)
- (@GermanBluefox) Health: `STICKY_UNREACH` of hm-rpc no longer reports a device as unreachable: only `UNREACH` tells whether it is reachable now

### 8.4.0 (2026-12-17)
- (@GermanBluefox) Hosts: the updates of the operating system can be installed from admin, the listed packages or the whole system (`apt-get full-upgrade`), and admin shows when the system has to be restarted and restarts it after asking; also from the notifications of the host. Needs js-controller 8.1
- (@GermanBluefox) Health: the admin adapter checks all hosts, also without an open browser, writes the result to `admin.0.health.*` and reports new errors as a notification; what Mio checks and what is not reported applies to the whole system and can be changed by administrators only. See [docs/systemHealth.md](docs/systemHealth.md)
- (@GermanBluefox) Health: a picture for every kind of finding, small cards for batteries and sensors, points per repair and "Wake up" for stopped instances
- (@GermanBluefox) Health: the score of an area shows a percent sign (#3804)
- (@GermanBluefox) Log: "requesting/received all objects" only at level debug (#3801)
- (@GermanBluefox) Health: removing the settings of a deleted instance from objects works with js-controller (#3798)
- (@GermanBluefox) Health: the dialog of a repair lists the IDs of the objects that are deleted or changed (#3800)
- (@GermanBluefox) Health: "Open" shows a device or object in the tree of the object browser instead of its JSON (#3802)
- (@GermanBluefox) Health: the ID stands under the name of a device or object, names need not be unique (#3803)
- (@GermanBluefox) Health: "Enabled instances that are not running" instead of "Instances that are not running" (#3805)
- (@GermanBluefox) Health: servers on the same port are taken from the registry of the host (js-controller 8) (#3799)
- (@GermanBluefox) Menu: "Rooms and functions" under the categories, also found by the quick filter (#3810)
- (@GermanBluefox) Health: adapters report their own findings, e.g. a license that expires (`common.supportedMessages.health`, message `getHealth`, see [docs/systemHealth.md](docs/systemHealth.md))
- (@GermanBluefox) Health: certificates of servers that end within 14 days or have ended
- (@GermanBluefox) Health: after a repair, only one Mio is shown
- (@GermanBluefox) Health: devices that are reported show their own icon, with the problem as a badge
- (@GermanBluefox) Health: logins without HTTPS, databases open in the network without a password and the default password of the user admin
- (@GermanBluefox) AI chat: `@iobroker/mcp-server` 1.13.0 with `explain_state`, `storage_usage`, `list_backups` and the security check of `diagnose`
- (@GermanBluefox) Health: talk with Mio by voice or text; he explains the findings and proposes repairs (AI of the system settings, assistant or pi-agent)
- (@GermanBluefox) Health: "Ask Mio" on every finding, and a short summary by the AI after each check
- (@GermanBluefox) Health: a voice mode for Mio like a call; over HTTP he offers his own HTTPS page
- (@GermanBluefox) Health: commands that the device has not confirmed (`ack`), also for unreachable devices and adapters that never confirm
- (@GermanBluefox) Health: Mio can be switched off: a help symbol and plain words instead of the cat
- (@GermanBluefox) Health: devices with a weak radio signal (RSSI, link quality) at two checks in a row
- (@GermanBluefox) Health: own data points that nobody wrote for a year and nothing uses
- (@GermanBluefox) Health: data points of the user with very big values
- (@GermanBluefox) Health: passwords and private keys in plain text in data points
- (@GermanBluefox) Health: exceptions by ID or pattern that are never reported
- (@GermanBluefox) Health: the voice mode reads only the beginning of a long answer and has a stop button

### 8.3.30 (2026-12-15)
- (@GermanBluefox) Objects: usages also from adapters without a running instance, e.g. flow (`common.stateUsagesCollector`)
- (@GermanBluefox) Device manager: media players as one player, cameras with a big view, PTZ and events (dm-gui-components 10.2.0)
- (@GermanBluefox) Categories: names and descriptions in all languages at once (switch "All languages")
- (@GermanBluefox) Categories: name, description, icon and color of the members can be edited
- (@GermanBluefox) Adapters: admin updates itself from a `.tgz` file with the progress page of its host (js-controller with `CONTROLLER_UPGRADE_FROM_FILE`)
- (@GermanBluefox) Health: the cat Mio watches the host while Admin is open and pops up with stopped or disconnected instances; the new page "Health" scores the system, lists the findings by area (devices, batteries, aliases, backups, leftovers, ...) and repairs what the user allows. See [docs/systemHealth.md](docs/systemHealth.md)

### 8.3.29 (2026-12-12)
- (@GermanBluefox) Instances: no port from the configuration for adapters that report their ports themselves, e.g. sonoff with an external broker (sonoff#650)
- (@GermanBluefox) Hosts: the information of a host that comes online is read again instead of staying "offline" (#3795)

### 8.3.28 (2026-12-11)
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

## License

The MIT License (MIT)

Copyright (c) 2014-2026 bluefox <dogafox@gmail.com>

[Full license text](LICENSE)
