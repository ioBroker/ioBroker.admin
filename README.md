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

## Documentation of the installation

The button "Export documentation" in the header of the tab "Overview" creates a manual of the installation as a Markdown
file, e.g. for maintenance or a handover. Only administrators see it. The file contains:

- the hosts and instances, the rooms and the devices
- for each device where it is used: scripts, views, scenes, logging, ... A use of an alias is listed at the device that
  the alias points to
- for each script, view or scene what it uses
- the gaps: instances that do not run, did not answer or cannot tell what they use, and aliases without a target

The file contains names and IDs only, no values, no settings of the instances and no source code. The uses are the same
as in the tab "Objects", so an adapter has to support them (`common.supportedMessages.stateUsages`).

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
- (Voodoo2man) Fixed vertical scrolling in legacy adapter settings on narrow screens.
- (@GermanBluefox) Overview: administrators can export a documentation of the installation as Markdown: rooms, devices and what depends on each device (#3886)
- (@GermanBluefox) Overview: the js-controller update in the "System status" tile is no longer cut off
- (@Schimi1983) Base settings: the hosts of a Redis Sentinel stay a list, and settings that the dialog does not show (e.g. `sentinelName`, `fence`, `dbLossTimeout`) are kept
- (@Gaspode69) Health: missing objects in the namespace of an adapter are listed apart as "Adapter diagnostics" and do not count in the score (#3854)
- (@GermanBluefox) Health: the IDs of states without an object show when they were written last and where a kept one is named
- (@GermanBluefox) Health: a room of the channel above a state without an object no longer keeps the state
- (@GermanBluefox) Health: the temporary folder of the system is a kind of its own, on Windows nothing in it is chosen
- (@GermanBluefox) Health: the question to delete in "Free up disk space" stands next to the buttons
- (@GermanBluefox) Health: the house counts the too weak signals apart, "Load the mesh" explains what it does
- (@GermanBluefox) Health: the object IDs in the findings are links to the object browser (#3842)
- (@Schimi1983) Health: a host that crashed or lost its power is reported as offline. If the first admin instance ran on it, another admin instance sends the notification
- (Voodoo2man) Health: improved missing object diagnostics with exact widget IDs and direct links to each affected widget or script location
- (@GermanBluefox) Health: the IDs of states without an object are labelled, and a click on one shows its value, who wrote it and when (#3866)
- (Voodoo2man) Displayed the package and installed adapter versions before TGZ installations, checked file transfer support per host, and allowed explicit confirmation if version verification was unavailable.
- (@Brainbug01) The page is reloaded after admin was updated from npm or a URL in the install dialog; the window with the command stayed open
- (@GermanBluefox) Custom settings of not installed adapters are shown in the object custom dialog and can be deleted (#3843)
- (@GermanBluefox) Instances: an adapter with a web extension and a process of its own (`info.extension` false) is red when its process does not run (#3838)
- (@GermanBluefox) Security: the page of a log file shows HTML in the log as text
- (@GermanBluefox) Security: only the login page itself is delivered without a login
- (@GermanBluefox) Security: a condition in the news of ioBroker is compared and no longer executed
- (@GermanBluefox) Security: sessions end when the user is disabled or deleted or gets a new password
- (@GermanBluefox) Security: without the login, web pages of other hosts cannot connect to admin; exceptions in the instance settings

### 8.4.4 (2026-12-25)
- (@searchformyusername) Quick access: the Node.js update symbol of a host is only shown for an update within the installed major version (#3152)
- (@M1kad0) An adapter listed in `ifInstalledDependencies` is no longer demanded if it is not installed (#3877)
- (@Gaspode69) Health: generic value states such as AES_KEY no longer make push-buttons silent sensors (#3858)
- (@GermanBluefox) Health: states without an object that nobody wrote for 30 days can be deleted, and all IDs of a finding copied
- (@GermanBluefox) Health: Iobix, the power button of the ioBroker logo, can be chosen instead of Mio
- (@GermanBluefox) Health: repeated or garbled text after an answer of the AI is cut off
- (@Brainbug01) Health: "Free up disk space" keeps the newest backups of each adapter instance and each host (#3848)
- (@GermanBluefox) Health: clearer text for commands that a device has not confirmed (#3868)
- (@GermanBluefox) Health: the English texts say "state" instead of "data point" (#3867)
- (@GermanBluefox) Health: old values of js-controller before 7.2.3 on instances (e.g. `hue.0`) are explained and can be deleted (#3860)
- (@GermanBluefox) Health: house view with the radio devices and their problems by room, and the Zigbee mesh
- (@GermanBluefox) Health: a device with an `unreach` state is judged by it, not by `online`, so sleeping Shelly sensors on battery are no longer unreachable
- (@GermanBluefox) Instances: the list can be grouped by the process the instances run in: own process, js-controller or compact group
- (@GermanBluefox) Instances: compact groups can get a name and a color; instances can be moved to another group or host by drag and drop
- (@GermanBluefox) Instances: a daemon with a web extension is no longer shown as running when its host does not run
- (@GermanBluefox) Instances: "default group" in the dialog of the compact group no longer moves the instance into the process of js-controller
- (@GermanBluefox) Instances: dark host icons are shown on white, so they stay visible in the dark theme
- (@GermanBluefox) Objects: the buttons to expand show the open folder again and the buttons to collapse the closed one
- (@GermanBluefox) `@tsconfig/node22` is only a development dependency and outdated e-mail addresses of the authors were removed (#3881)
- (@monlex13) Base settings: "With password" (multi-host) and "No stdout outputs" (log) stay off after saving; they were shown and saved as on again
- (@GermanBluefox) The new state roles `sensor.presence`, `level.mode.custom`, `value.mode.custom`, `value.power.active` and those of cameras can be selected when editing an object or an alias
- (@GermanBluefox) Assignment to rooms and functions: presence sensors are suggested for a function named presence ("Anwesenheit") or security
- (@searchformyusername) The dialog of the Node.js update says that Node.js stays in the installed major version and links to the description of a major upgrade (#2553)

### 8.4.3 (2026-12-21)
- (@GermanBluefox) The prompt for external MCP clients no longer mentions admin-local tools in the knowledge part (#3812)
- (@GermanBluefox) Health: buttons and remote controls are no silent sensors (#3834)
- (@GermanBluefox) Health: a presence (`sensor.presence`) is no silent sensor (#3833)
- (@GermanBluefox) Health: unreachable devices and silent sensors can be hidden until they are reachable again (#3844)
- (@GermanBluefox) Health with Mio can be switched off completely in the settings of admin
- (@GermanBluefox) States can be selected by room and function
- (@GermanBluefox) News condition `number-of-objects` counts the objects in memory instead of loading them all from the database (#3850)
- (@GermanBluefox) System health: missing parents are also checked in 0_userdata.0, alias objects are no longer checked for data points with children (#3821)

### 8.4.2 (2026-12-19)
- (@GermanBluefox) Health: icon and widget sets are no longer adapters without an instance (#3837)
- (@GermanBluefox) Switches of Mio and the Christmas decoration are kept in `system.config`
- (@GermanBluefox) Health: a device of an instance is no longer counted again from `info.clients` (#3832)
- (@GermanBluefox) Health: states without an object; Mio deletes those of deleted instances (#3824)
- (@GermanBluefox) Updated gui-components to 10.4.18: the usage button in the object browser is as big as the other icons

### 8.4.1 (2026-12-19)
- (@GermanBluefox) Health: "Free up disk space" for old backups, logs, temporary files and caches
- (@GermanBluefox) Christmas decoration from December 1 to January 5, can be switched off
- (@GermanBluefox) Added a switch to turn off the pop-ups of the system status (#3822)
- (@dodoshell) Admin no longer stops when the answer for a closed tab cannot be delivered (#3825)
- (@GermanBluefox) Rating: a comment with a question points to the forum and the issues
- (@GermanBluefox) Health: uninstall adapters that have no instance on a host
- (@ofri-peretz) Adapter files: a directory under `/adapter/admin/` returns 404 instead of a crash
- (@GermanBluefox) Assistant: MCP tools that change something need a confirmation (#3812)
- (@GermanBluefox) Assistant: the prompt for external MCP clients lists no admin-only tools (#3812)
- (@searchformyusername) Log search includes the last hour when the clocks go back (#3813)
- (@GermanBluefox) Health: "Open" resolves placeholders like `%web_port%` in links
- (@GermanBluefox) Health: instances can be hidden in "What Mio checks"
- (@GermanBluefox) Health: the summary of Mio no longer triggers commands of the assistant
- (@GermanBluefox) Health: scenes in `scene.0` are no longer deleted by a repair (#3817)
- (@GermanBluefox) Health: missing members of scenes are found
- (@GermanBluefox) Safari over plain HTTP no longer reloads the page on navigation (#3819)
- (@GermanBluefox) Updated gui-components to 10.4.17 (#3807, #3809)
- (@GermanBluefox) Hosts: update a Docker container to its newest image via [iob-docker-agent](https://github.com/ioBroker/iob-docker-agent)
- (@GermanBluefox) Health: an offline Ping target or MQTT client is reported by itself (#3818)
- (@GermanBluefox) Object browser: usage markers follow changes without reopening the tab
- (@GermanBluefox) Health: reports misplaced objects, missing folders and objects of removed adapters (#3821)
- (@GermanBluefox) Health: `STICKY_UNREACH` of hm-rpc no longer marks a device as unreachable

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

## License

The MIT License (MIT)

Copyright (c) 2014-2026 bluefox <dogafox@gmail.com>

[Full license text](LICENSE)
