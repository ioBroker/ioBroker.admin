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

The button "Export documentation" in the header of the tab "Overview" creates a manual of the installation as an HTML
or Markdown file, e.g. for maintenance or a handover. The browser can print the HTML file or save it as PDF. Only administrators see it. The file contains:

- the hosts and instances, the rooms and the devices
- for each device where it is used: scripts, views, scenes, logging, ... A use of an alias is listed at the device that
  the alias points to
- a diagram for each device that is used in 2 to 12 places (can be switched off). In the Markdown file it is written in
  Mermaid, so the program that shows the file must support it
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
- (@Apollon77) Revised all texts and the translations
- (@GermanBluefox) Health: the paw at the ring of the score is no longer cut off and stands upright
- (@krobipd) Custom settings: the columns of a table are no longer saved as settings named `0`, `1`, ...
- (@disaster123) Objects can be read again after a failed read, without reloading the page
- (@disaster123) A tab without a link shows an error instead of a second admin
- (@Voodoo2man) Health: references to objects of the wrong type are reported
- (@Voodoo2man) Health: a broken alias can be repaired directly from the finding
- (@GermanBluefox) Health: a kept state without an object shows where it is named, with a link (#3911)
- (@GermanBluefox) Usages of a state: adapters that are too old to report them are named
- (@GermanBluefox) Overview: the documentation of the installation can be exported as HTML too (#3923)
- (@GermanBluefox) Overview: the English documentation of the installation uses "state" instead of "data point" (#3922)
- (@GermanBluefox) Health: objects without an installed adapter are explained better, the old object `connected` can be deleted (#3924)
- (@GermanBluefox) Health: menu entries that an adapter no longer has are reported and can be removed (#3895)
- (@GermanBluefox) Health: adapter diagnostics offer a text for a GitHub issue with all versions (#3896)
- (@GermanBluefox) Overview: the documentation of the installation contains diagrams that show where a device is used (#3886)
- (@GermanBluefox) Settings of admin: the option "Apply access rights for selected instances" had no effect and works now. If it was set before, it must be enabled once again (#3933)
- (@GermanBluefox) Health: an instance that is offline can be hidden until it is online again (#3929)
- (@GermanBluefox) Objects: a duration (role `value.timer`) is no longer shown as a date (#3930)
- (@GermanBluefox) Objects: the edit dialog shows integer values and current dates again
- (@GermanBluefox) Setup wizard: HTTPS is no longer switched off if the instance already has certificates (#3940)
- (@GermanBluefox) Adapters: the rating of the installed version uses the correct word form for its number of votes (#3934)
- (@GermanBluefox) System settings, wizard: the country list contains the current countries and names (#3935)
- (@GermanBluefox) Hosts: the remove button of a running or the current host is shown disabled, with the reason as tooltip (#3937)
- (@GermanBluefox) Base settings: wrong labels and hints of the log transports and of the database settings were corrected (#3936)
- (@GermanBluefox) Setup wizard: if no certificates are found, the message says that HTTPS was switched off, not the authentication (#3939)
- (@GermanBluefox) Texts that were always shown in English are translated, e.g. in the discovery dialog and in error messages (#3938)
- (@GermanBluefox) Update of js-controller: removed the outdated hint about the update from 1.x to 2.x (#3941)
- (@ThomasPohl) Credentials: added the template "Login/private key" with a masked multiline field for the key, also in the settings of an adapter
- (@GermanBluefox) Discovery: a password or key entered for a new instance is stored encrypted if the adapter expects it so, before the adapter could not read it
- (@GermanBluefox) Discovery: the inputs dialog shows the proposed values (user name, path, port, ...) instead of overwriting them with an empty text, and it shows number inputs
- (@GermanBluefox) Hosts: two hosts can work as a redundant pair. An assistant sets it up, and the view of the pair shows the role of both hosts, their connections, the last events and whether both have the same data. The role can be moved, and the pair ended, with a button. It is only shown if js-controller supports it (8.1, not released yet)
- (@GermanBluefox) Redundant pair: the settings of an instance say which ones are different on both hosts, and have a field for each host there
- (@GermanBluefox) Redundant pair: if the other host has taken over while admin is open, admin shows a button to this host instead of waiting forever
- (@GermanBluefox) Redundant pair: admin supports the mode `warm`, so it is reachable within a few seconds after the other host has taken over
- (@GermanBluefox) Setup wizard: the adapter `devices` is offered if it is not installed yet

### 8.5.4 (2026-12-29)
- (@GermanBluefox) Health: missing folders in `scriptEnabled` and `scriptProblem` of the JavaScript adapter are listed as "Adapter diagnostics" (#3910)
- (@GermanBluefox) Health: states that an adapter writes without an object are listed under "Adapter diagnostics" and do not count in the score, old values of `iobroker update` can be deleted (#3911)
- (@GermanBluefox) Icons of hosts, categories, users and groups are shown wherever they are named
- (@GermanBluefox) Log of an instance: the newest entry is on top, like in the log tab
- (@GermanBluefox) Settings of an adapter: a field with a list from the instance (`autocompleteSendTo`) shows the stored value also when the instance is not running

### 8.5.3 (2026-12-29)
- (@GermanBluefox) Users can change their own password without the right to write users. Without the login, the password of the default user can be changed only with this right
- (@ticaki) Health: a default history in the system settings that is a deleted instance is reported, with one history instance left it can be set by a click
- (@handcraftedbygod) Intro: a new or changed link is no longer lost when the shown instances were changed too (#3899)
- (@Voodoo2man) Fixed vertical scrolling in legacy adapter settings on narrow screens (#3897)
- (@Garfonso) Discovery: the inputs dialog (e.g. for a PIN or password) works again, nested inputs like `native.devices.0.pin` no longer replace the whole array
- (@GermanBluefox) Update of admin: with the option "Reload after update" the page is reloaded by itself 5 seconds after the update
- (@GermanBluefox) Intro: a new card shows a QR code with the local address and the iobroker.pro account for the app "ioBroker Visu"
- (@GermanBluefox) Hosts: updates of the operating system can be ignored until a newer version is available
- (@GermanBluefox) Objects: a broken object no longer crashes the page, and the import skips such objects (#3871)
- (@GermanBluefox) Objects: the filter by name shows everything below a found object (#3906)

### 8.5.2 (2026-12-28)
- (@GermanBluefox) Categories: the selected category is in the address, so links and the back and forward buttons of the browser work
- (@GermanBluefox) Health: Mio leads from an empty category, or one with missing objects, directly to it
- (@GermanBluefox) Improved the rights for users without administrator rights
- (@GermanBluefox) admin starts also if the stored content of a repository is damaged (#3900)
- (@GermanBluefox) Users: dragging in the color picker no longer crashes the page (#3893)
- (@GermanBluefox) Improved the display of SVG icons

### 8.5.1 (2026-12-27)
- (@GermanBluefox) Health: a list of all batteries tells when each will probably be almost empty, and a battery that will be soon is reported (#3885)
- (@GermanBluefox) First setup: the wizard proposes to enable the authentication
- (@GermanBluefox) Users without administrator rights get the changes of objects again, the server asked for their rights in an endless loop
- (@GermanBluefox) Improved the rights for users without administrator rights

### 8.5.0 (2026-12-27)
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
- (@Voodoo2man) Health: improved missing object diagnostics with exact widget IDs and direct links to each affected widget or script location
- (@GermanBluefox) Health: the IDs of states without an object are labelled, and a click on one shows its value, who wrote it and when (#3866)
- (@Voodoo2man) Displayed the package and installed adapter versions before TGZ installations, checked file transfer support per host, and allowed explicit confirmation if version verification was unavailable.
- (@Brainbug01) The page is reloaded after admin was updated from npm or a URL in the install dialog; the window with the command stayed open
- (@GermanBluefox) Custom settings of not installed adapters are shown in the object custom dialog and can be deleted (#3843)
- (@GermanBluefox) Instances: an adapter with a web extension and a process of its own (`info.extension` false) is red when its process does not run (#3838)
- (@GermanBluefox) Security: the page of a log file shows HTML in the log as text
- (@GermanBluefox) Security: only the login page itself is delivered without a login
- (@GermanBluefox) Security: a condition in the news of ioBroker is compared and no longer executed
- (@GermanBluefox) Security: sessions end when the user is disabled or deleted or gets a new password
- (@GermanBluefox) Security: without the login, web pages of other hosts cannot connect to admin; exceptions in the instance settings

## License

The MIT License (MIT)

Copyright (c) 2014-2027 bluefox <dogafox@gmail.com>

[Full license text](LICENSE)
