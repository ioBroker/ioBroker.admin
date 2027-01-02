# Older changes
## 8.5.1 (2026-12-27)
- (@GermanBluefox) Health: a list of all batteries tells when each will probably be almost empty, and a battery that will be soon is reported (#3885)
- (@GermanBluefox) First setup: the wizard proposes to enable the authentication
- (@GermanBluefox) Users without administrator rights get the changes of objects again, the server asked for their rights in an endless loop
- (@GermanBluefox) Improved the rights for users without administrator rights

## 8.5.0 (2026-12-27)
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

## 8.4.4 (2026-12-25)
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

## 8.4.3 (2026-12-21)
- (@GermanBluefox) The prompt for external MCP clients no longer mentions admin-local tools in the knowledge part (#3812)
- (@GermanBluefox) Health: buttons and remote controls are no silent sensors (#3834)
- (@GermanBluefox) Health: a presence (`sensor.presence`) is no silent sensor (#3833)
- (@GermanBluefox) Health: unreachable devices and silent sensors can be hidden until they are reachable again (#3844)
- (@GermanBluefox) Health with Mio can be switched off completely in the settings of admin
- (@GermanBluefox) States can be selected by room and function
- (@GermanBluefox) News condition `number-of-objects` counts the objects in memory instead of loading them all from the database (#3850)
- (@GermanBluefox) System health: missing parents are also checked in 0_userdata.0, alias objects are no longer checked for data points with children (#3821)

## 8.4.2 (2026-12-19)
- (@GermanBluefox) Health: icon and widget sets are no longer adapters without an instance (#3837)
- (@GermanBluefox) Switches of Mio and the Christmas decoration are kept in `system.config`
- (@GermanBluefox) Health: a device of an instance is no longer counted again from `info.clients` (#3832)
- (@GermanBluefox) Health: states without an object; Mio deletes those of deleted instances (#3824)
- (@GermanBluefox) Updated gui-components to 10.4.18: the usage button in the object browser is as big as the other icons

## 8.4.1 (2026-12-19)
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

## 8.4.0 (2026-12-17)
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

## 8.3.30 (2026-12-15)
- (@GermanBluefox) Objects: usages also from adapters without a running instance, e.g. flow (`common.stateUsagesCollector`)
- (@GermanBluefox) Device manager: media players as one player, cameras with a big view, PTZ and events (dm-gui-components 10.2.0)
- (@GermanBluefox) Categories: names and descriptions in all languages at once (switch "All languages")
- (@GermanBluefox) Categories: name, description, icon and color of the members can be edited
- (@GermanBluefox) Adapters: admin updates itself from a `.tgz` file with the progress page of its host (js-controller with `CONTROLLER_UPGRADE_FROM_FILE`)
- (@GermanBluefox) Health: the cat Mio watches the host while Admin is open and pops up with stopped or disconnected instances; the new page "Health" scores the system, lists the findings by area (devices, batteries, aliases, backups, leftovers, ...) and repairs what the user allows. See [docs/systemHealth.md](docs/systemHealth.md)

## 8.3.29 (2026-12-12)
- (@GermanBluefox) Instances: no port from the configuration for adapters that report their ports themselves, e.g. sonoff with an external broker (sonoff#650)
- (@GermanBluefox) Hosts: the information of a host that comes online is read again instead of staying "offline" (#3795)

## 8.3.28 (2026-12-11)
- (@GermanBluefox) Shows where states and objects are used (tab "Usage", markers and filter in the objects tab, warning before deleting)
- (@GermanBluefox) Sentry no longer sends a session on every page load (session tracking off, only errors are reported)
- (@GermanBluefox) The filter of the quick access tab stays at the top while the cards scroll

## 8.3.27 (2026-12-10)
- (@GermanBluefox) Symbol in the menu while an AI client accesses ioBroker over MCP (#3783)
- (@GermanBluefox) No backup hint in Docker if BackItUp is not installed
- (@GermanBluefox) Warn and require confirmation when installing a listed adapter from a different GitHub repository (fork) (#3774)
- (@GermanBluefox) Booleans show the texts of `common.states` with the keys "0"/"1" in the objects tab and in the value editor (#3771, #3772)
- (@GermanBluefox) Fixed German translation of "Create a copy" (#3788)
- (@ofri-peretz) Log search: a compressed log file that disappears while it is read no longer crashes the adapter
- (@GermanBluefox) Role `indicator.maintenance.unreach` in the object editor (#3792)

## 8.3.26 (2026-12-04)
- (@GermanBluefox) Audit log: icons of the adapters and users
- (@GermanBluefox) Multihost: adapter updates also cover the other hosts with an older version
- (@GermanBluefox) Log tab: "Clear on disk permanent" also works with "All hosts"
- (@GermanBluefox) Ports that the adapter does not report itself, taken from `native.port`, are marked as assumed; with `common.declareUsedResources: false` no port is shown
- (@GermanBluefox) Log tab: errors and warnings can be marked as read, the counters then count only new ones (#3631)
- (@GermanBluefox) The objects warning limit of an instance can be changed in the instance list (expert mode) and directly at the warning of js-controller

## 8.3.25 (2026-12-02)
- (@GermanBluefox) Supports the repositories of js-controller 8, which keeps the content of a repository as a file of `system.repositories.files` instead of in `system.repositories`: the number of updates, the automatic update of the repository, the name and the read time of the repository in the adapter tab and the repository settings work with both versions. Saving the system settings keeps what the host read of a repository (also the file of js-controller 8) only as long as its link is unchanged, so a changed link is read anew
- (@GermanBluefox) Updated `@iobroker/socket-classes` to 2.13.1, which answers the repository for the GUI from these files instead of asking the host for all of it, and `@iobroker/mcp-server` to 1.10.4, whose tools `search_adapter_repository`, `list_adapter_updates` and `upgrade_adapter` read them

## 8.3.24 (2026-12-02)
- (@GermanBluefox) Shorter name of the tab "Audit log" in the other languages, e.g. "Änderungen" in German
- (@GermanBluefox) Audit log: changes made over MCP are shown as "MCP via <instance>"
- (@GermanBluefox) Audit log: restarts of instances are shown, with a filter of their own (with a js-controller that logs them)
- (@GermanBluefox) The AI chat marks what it changes with `from` = `system.adapter.admin.0.mcp` (`@iobroker/mcp-server` 1.10.3)

## 8.3.23 (2026-12-01)
- (@muetze303) The width of the title column in the instance list can be changed and is remembered (#3773)
- (@GermanBluefox) "Install a specific version" marks the version installed before as "(previous)", with js-controller 8 (#3751)
- (@GermanBluefox) The data points of the overview chart can be chosen from `system.*` also without expert mode (#3768)
- (@GermanBluefox) The "System status" tile shows "Attention" with open system notifications of the host, e.g. an OS without security updates; a click shows them (#3535)
- (@oweitman) Object edit dialog: a dialog edits `common.states` of number, string and boolean states, checked against `min`, `max` and `step` (#3770)
- (@GermanBluefox) Improved authentication
- (@GermanBluefox) New tab "Audit log": installed, updated and deleted adapters and instances and their changed settings, from the js-controller with audit log (#3775)

## 8.3.22 (2026-11-29)
- (@GermanBluefox) Updated `@iobroker/legacy-testing` to 4.0.2: the GUI tests work again with js-controller 8 (8.3.20 and 8.3.21 were not published because of the tests)

## 8.3.21 (2026-11-29)
- (@GermanBluefox) Updated `@iobroker/testing` to 6.3.4: the integration tests work again with js-controller 8 (8.3.20 was not published because of them)

## 8.3.20 (2026-11-29)
- (@GermanBluefox) The log level "off" is offered also with the pre-releases of js-controller 8.0.0 and in the log level dialog of the instance settings
- (@GermanBluefox) Updated packages: vite 8.4, `@iobroker/dm-utils` 3.2.2

## 8.3.19 (2026-11-28)
- (@GermanBluefox) `@iobroker/json-config` 10.1.27: `accordion` can show a field as a checkbox in the header of every section (`titleCheckbox`), e.g. for sayit
- (@GermanBluefox) Instance settings: a button shows the log of the instance in a dialog, e.g. to check it after a restart

## 8.3.18 (2026-11-28)
- (@GermanBluefox) `@iobroker/json-config` 10.1.26: a `sendTo` button plays a sound of the answer (`audio`) under the button instead of opening a new window, e.g. the test of a text-to-speech engine in sayit
- (@GermanBluefox) `@iobroker/json-config` 10.1.26: `fileSelector` accepts several patterns and can upload several files at once (json-config#209)
- (@GermanBluefox) Fixed: a `sendTo` button showed the key of a known `result` in a second alert (#3766)
- (@GermanBluefox) MCP server (`@iobroker/mcp-server` 1.10.1): `set_object` stores a new password of an instance (`encryptedNative`) encrypted and writes the current user and time
- (@GermanBluefox) The "Add new object" dialog no longer offers the state types `file` and `json`; the object edit dialog shows unknown state types instead of an empty field (#3765)
- (@GermanBluefox) MCP server (`@iobroker/mcp-server` 1.10.2): the memory no longer grows with every MCP session; a session that gets no request for an hour is closed, because many clients never end their sessions
- (@GermanBluefox) "Office" was shown twice in the rooms of the wizard and in the room templates; German room names "Büro" and "Essecke" (`@iobroker/gui-components` 10.4.10)

## 8.3.17 (2026-11-27)
- (@GermanBluefox) Added missing roles value.dimmer, level.dimmer and level.speed to the role selector (#3744)
- (@GermanBluefox) Do not start the installation of an adapter if Node.js of the host does not satisfy the adapter requirement (#3753)
- (@GermanBluefox) Added a hint to the 'Install a specific version' dialog that a downgrade does not revert objects and configuration (#3751)
- (@GermanBluefox) Added a confirmation dialog and marking for major adapter upgrades (#3161)
- (@GermanBluefox) Install dialog: npm recommended, clearer warnings, examples and CLI command (#3743)
- (@GermanBluefox) Install from npm: also adapters that are not in the repository, after a check on npm (#3739)
- (@GermanBluefox) The update dialogs and the overview show the last backup of BackItUp, a backup can be started before the update (#3750)
- (@GermanBluefox) Recurring notification if the Node.js major of a host is lower than the recommended one (#3746)
- (@Gaspode69) js-controller updates from admin also on Windows hosts that support it (js-controller 8) (#3740)

## 8.3.16 (2026-11-26)
- (@GermanBluefox) Quick access: filter field above the cards
- (@GermanBluefox) Log: "All hosts" shows the logs of all hosts together
- (@GermanBluefox) Fixed: the note that an adapter allows only one instance per host showed "%s" instead of the host
- (@GermanBluefox) Updated @iobroker/gui-components to 10.4.9 and @iobroker/json-config to 10.1.25: the folder buttons of the object browser do not open or close on hover anymore

## 8.3.15 (2026-11-20)
- (@GermanBluefox) Installed version: its changes as tooltip, the change log on click
- (@GermanBluefox) Adapter list: warning when the active repository does not exist
- (@GermanBluefox) Adapters and hosts tabs follow updates of the repository
- (@GermanBluefox) A repository update no longer sends the whole repository to every admin page
- (@GermanBluefox) Fixed: quick access shows newly installed adapters only after a reload
- (@GermanBluefox) Updated @iobroker/gui-components to 10.4.8: status icons no longer cover a narrow ID column (#3741)

## 8.3.14 (2026-11-17)
- (@GermanBluefox) Deleting an adapter in a multihost system deletes it also on the other running hosts that hold its package but no longer need it: each host is asked with `getAdapterUsage` (js-controller 8.0 and newer), which also knows the packages a host keeps for the web extension of an instance on another host. A host that does not run or does not answer keeps the package. `iobroker del` on the command line still deletes on its own host only
- (@GermanBluefox) The dialog "Write value" shows how big a string or JSON value is
- (@GermanBluefox) Fixed: in the dialog "Write value" the value type was empty for JSON values and the type "JSON/Object" did not open the JSON editor
- (@GermanBluefox) Instances can get the log level "off" (no log at all, not even errors), if js-controller 8 runs on their host
- (@GermanBluefox) Updated @iobroker/json-config to 10.1.23: `selectSendTo` shows a text field instead of an endless spinner when the instance gives no list, `autocompleteSendTo` shows its `options`; the dialog of `diskSelector` comes from @iobroker/gui-components
- (@GermanBluefox) Updated @iobroker/gui-components to 10.4.7: new dialog `DialogSelectDiskPath` (file or folder on the disk of a host); the description of a CRON schedule is shown in Portuguese, Dutch and Chinese instead of English
- (@GermanBluefox) Overview: the panels have the same color as the tiles of the quick access
- (@GermanBluefox) Fixed: a `sendTo` button in the configuration showed a success after 30 s and lost the answer of an adapter that needed longer (#3737)
- (@GermanBluefox) Updated @iobroker/socket-client to 5.7.0 (`callbackTimeout`) and @iobroker/json-config to 10.1.24 (`sendTo` timeout)
- (@GermanBluefox) The device manager in the settings or a tab of an instance can be pinned to the navigation, like in the device manager tab (#3738)

## 8.3.13 (2026-11-15)
- (@GermanBluefox) Two-factor authentication with an authenticator app: every user sets it up in the user menu (QR code, backup codes), the login page asks for the code, administrators can switch it off for other users in the user dialog
- (@GermanBluefox) Updated @iobroker/webserver to 3.5.0: two-factor authentication (TOTP) for the login
- (@GermanBluefox) Updated @iobroker/socket-classes to 2.11.0: a user with two-factor authentication cannot connect with the password alone (basic authentication or `?user=&pass=`)

## 8.3.12 (2026-11-13)
- (@GermanBluefox) Fixed: after "Check adapters for updates" or `iobroker update`, the adapter list shows when the repository was read and not when it was generated (#3729)
- (@GermanBluefox) Updated @iobroker/json-config to 10.1.20: `cron` in the JSON config does not offer the wizard of schedules anymore, which wrote `{}` into the field
- (@GermanBluefox) Updated @iobroker/gui-components to 10.4.6: the CRON dialog has the new mode "Hourly" for a fixed minute of every hour, does not overwrite a schedule that the simple mode cannot show and does not accept invalid values
- (@GermanBluefox) Fixed: the adapter list does not scroll to the top when an adapter is installed
- (@GermanBluefox) Overview shows a hint when a js-controller update is available (#3722, #1914)
- (@GermanBluefox) Fixed: the repository time stamp is updated on the first click of "Check adapters for updates" (#3724)
- (@GermanBluefox) Updated @iobroker/gui-components to 10.4.5: in the JSON config, `customFilter` of `objectId` with `common.role` as a string shows the matching objects and not all others
- (@GermanBluefox) Updated @iobroker/json-config to 10.1.21: `translate` for `text`, also in tables (#3721)
- (@GermanBluefox) Fixed: about 70 texts were not translated, e.g. "Invalid version of ... Required ... Current"; missing spaces in the Windows update commands of js-controller
- (@GermanBluefox) Fixed: a single sign-on ignored "Stay logged in" and always kept the login for 30 days in the browser. Tokens of an earlier login are removed before the new ones are stored, so they cannot hide them
- (@GermanBluefox) Updated @iobroker/webserver to 3.4.1: a disabled user cannot sign in with single sign-on anymore, like with a password (apart from `admin`)

## 8.3.11 (2026-11-07)
- (@GermanBluefox) Fixed: in the file rights dialog, a "different" permission could not be set for all files
- (@GermanBluefox) Updated @iobroker/json-config to 10.1.19: added the control `diskSelector` to select a file or a folder on the disk of the host where the instance runs (needs js-controller with `CONTROLLER_READ_DISK_DIR`)
- (@krobipd) Fixed: saving the instance settings writes only the settings changed in the dialog, so a setting the adapter wrote into its native while the dialog was open (e.g. its device list) is no longer set back (json-config 10.1.19)
- (@GermanBluefox) Updated @iobroker/socket-classes to 2.10.3: the host commands `readDiskDir` and `deleteDiskFile` need the permission for `cmdExec`

## 8.3.10 (2026-11-06)
- (@GermanBluefox) Fixed: "REAUTHENTICATE!" log flood (#3110)
- (@GermanBluefox) Fixed: the "connection lost" overlay appears only after 2 seconds; loading a tab shows a spinner instead of it
- (@GermanBluefox) Updated `@iobroker/gui-components` to 10.4.3: the loader uses the background of the theme
- (@GermanBluefox) Updated `@iobroker/json-config` to 10.1.17: `coordinates` shows the position on an OpenStreetMap with `map: true`, a click on the map or dragging the marker sets it, `mapStyle` chooses the colors and `readOnly` only shows it; `custom` shows web components of `@iobroker/web-components` (`webComponent`); the text patterns know `_instance`. Admin provides the map, loaded only when a configuration shows one

## 8.3.9 (2026-11-05)
- (@GermanBluefox) Changed: the dialog "Update all adapters" shows the overall progress and the result of each adapter
- (@GermanBluefox) Added: tabs without permission show a lock instead of errors
- (@GermanBluefox) Added: without write rights, instances, enums, users, files, objects and system settings are read-only
- (@GermanBluefox) Updated `@iobroker/json-config` to 10.1.13: the configuration dialogs use the animated icons: upload with progress and result, trash cans, copy with a check mark instead of the alert "Copied", `sendTo` and `setState` confirm the result in the button, rows of tables light up and slide out; fixes for `fileSelector`, `image` with `base64` and the CSV import into an empty table
- (@GermanBluefox) Updated `@iobroker/gui-components` to 10.4.1: animated trash cans, upload, copy and reload symbols in the file and object browser, placeholder rows while the objects are loading, `UploadImage` shows the upload
- (@GermanBluefox) Added: the rights of each object itself (owner, group, everybody) are checked as well

## 8.3.8 (2026-11-04)
- (@GermanBluefox) Added: menu badges jump when their number grows; a ring turns around the adapter icon while it is installed or updated
- (@GermanBluefox) Changed: instance rows fade into the color of the new status; all elements of a row are centered vertically
- (@GermanBluefox) Updated `@iobroker/gui-components` to 10.3.16: arrow up/down at changed numbers in the object browser, check mark after saving
- (@GermanBluefox) Added: admin serves React 19 and 18 as ES modules under `lib/esm/` for web components (`@iobroker/web-components`)
- (@GermanBluefox) Updated packages (`node-forge` 1.4.3, `@module-federation/vite` 1.23.9)

## 8.3.7 (2026-11-03)
- (@GermanBluefox) The `checkDocker` control showed the Docker of the admin host for an instance on that host, also if the instance uses another Docker - e.g. one on a NAS that the adapter names in `iobDockerApi` of its plugin config, or that is chosen in the instance settings. Now admin asks the js-controller of its host as well, if it can check Docker (`CONTROLLER_CHECK_DOCKER`): it checks the Docker connection of the instance, with the `@iobroker/plugin-docker` of the adapter. If it cannot - an older js-controller, an adapter without the plugin - admin checks the Docker of its host itself, as before
- (@GermanBluefox) Updated `@iobroker/json-config` to 10.1.11: `validatorErrorText` is shown below the element instead of the help text, also in the cells of a table (#1911)
- (@GermanBluefox) History data: live values are marked and replaced with the stored ones every 10 seconds; added a reload button (ioBroker.sql#600)
- (@GermanBluefox) An update can be ignored also if its dependencies are not met (#3713)
- (@GermanBluefox) Added: animated icons for start/stop, status, notifications, menu, reload, delete, connection and the result of a command
- (@GermanBluefox) Added: the start/stop button of an instance shows a ring until the instance really runs or stopped
- (@GermanBluefox) Changed: new expert mode symbol (mortarboard)
- (@GermanBluefox) Added: animated folders in the object browser; the restart button of an instance turns until the instance is alive again
- (@GermanBluefox) Changed: the pause button of the log shows the number of new lines as a badge
- (@GermanBluefox) Fixed: the access control dialog crashed with "Error in GUI" and the owner or group could not be changed, if the children had different owners or groups (#3711)

## 8.3.6 (2026-10-29)
- (@GermanBluefox) Fixed: the `checkDocker` control of a configuration dialog showed the Docker of the host admin runs on, also for an instance on another host. Admin asks the host of the instance now; that host needs a js-controller with `CONTROLLER_CHECK_DOCKER`. With an older js-controller there, the dialog says that Docker cannot be checked instead of showing the wrong host
- (@GermanBluefox) Updated `@iobroker/json-config` to 10.1.9: the `checkDocker` control names the host of the instance
- (@GermanBluefox) Updated `@iobroker/json-config` to 10.1.10: the new option `allowReorder` of `table` lets the rows be reordered with `noDelete: true` (#3707); the export/import buttons of the instance settings do not cover the last tabs any more (#3613, #3657)
- (@GermanBluefox) Added: OpenRouter as provider in the AI settings of the system settings (`@iobroker/ai-core` 0.0.6, `@iobroker/ai-gui` 0.0.5)
- (@GermanBluefox) Added: the "Resource usage" chart of the overview can show any recorded data points, not only CPU and RAM - with own name, color and history instance. Each data point is read from the history instance that records it, so values recorded by InfluxDB or SQL are shown too, also CPU and RAM if the default history instance does not record them (#3705)

## 8.3.5 (2026-10-26)
- (@GermanBluefox) Fixed: after a single sign-on the access and refresh token were put into the address (`?ssoLoginResponse=`), so they ended up in the browser history and in the logs of a reverse proxy. Only a one-time code is there now, admin fetches the tokens with it. The ID token that came back after connecting an identity (`?id_token=`, with name and e-mail) is not kept any more, nothing used it
- (@GermanBluefox) Fixed: the session cookie of a single sign-on was readable by scripts and sent along cross-site requests, unlike the one of a password login
- (@GermanBluefox) Fixed: behind a reverse proxy with https the single sign-on sent `http://.../sso-callback` to the identity provider, which did not match the registered redirect URI. The protocol now comes from `X-Forwarded-Proto`, and the external address of admin can be set in the SSO settings
- (@GermanBluefox) Important for everybody who had the single sign-on switched on with an admin before 8.3.4: an identity that somebody else connected with a user stays connected after the update. Check on the "Users" page that every user with single sign-on is connected with the right account, and disconnect the others
- (@GermanBluefox) Fixed: the device manager crashed if a slider of a device got a value that is not a number (#3699)
- (@GermanBluefox) Added: the system settings have an "AI" tab to set up the AI provider, its API key and the model once for the whole system; only one provider can be active
- (@GermanBluefox) Changed: the tabs of the system settings stand on the left with icons, on a phone on top
- (@GermanBluefox) Changed: the AI assistant takes provider, key and model from the "AI" tab of the system settings

## 8.3.4 (2026-10-25)
- (@typhosj) Fixed: the license dialog of a paid adapter stayed empty and could not be accepted, so the adapter could not be installed. The dialog loaded `licenseInformation.link` as the license text, but that link names the page with prices and where to buy, which the browser may not read. The license text comes from the repository of the adapter again, and the link is shown next to it. A license text that cannot be loaded no longer blocks the dialog, and a short Markdown text that needs no scrolling can be accepted (#3311, ioBroker/ioBroker.vis-2#707)
- (@agross) Improved the English wording of the active repository warning.
- (@GermanBluefox) Fixed: "Add Single-Sign On" in the user dialog sent the display name of the user instead of the user ID, so connecting failed for every user whose name differs from the ID

## 8.3.3 (2026-10-23)
- (@GermanBluefox) Fixed: the object browser showed an object twice and copied its row while scrolling, if a sibling ID began with the same text followed by a space (#3693)

## 8.3.2 (2026-10-23)
- (@GermanBluefox) Fixed: the adapter list was empty after an adapter update and switching between the tabs (#3695)
- (@GermanBluefox) Fixed: an adapter updated while the adapter list was loading was still offered for update with the same version

## 8.3.1 (2026-10-22)
- (@GermanBluefox) Added: sort icon and tooltip on the sort button in the adapters tab (#3684)
- (@GermanBluefox) Added: disk and RAM usage of the host are shown as bars with tooltip in the instances tab
- (@GermanBluefox) Added: the repository version of an adapter can be installed with one click, if a newer or a self-installed version (e.g., from GitHub) is installed (#2973)

## 8.3.0 (2026-10-19)
- (@GermanBluefox) Added: adapter tabs with `adminTab.proxy` (e.g. xterm) run through the port of admin under `/proxy/<instance>/`, for administrators only
- (@GermanBluefox) The used resources added (Only js-controller 8)
- (@GermanBluefox) Fixed: the instances list and the dialog "Update all adapters" fit into the page without a second scrollbar
- (@GermanBluefox) Fixed: the language selected in the wizard is kept after the wizard is closed
- (@GermanBluefox) The admin and the admin pages of the adapters load from the browser cache
- (@GermanBluefox) The tabs "Instances" and "Adapters" load and update faster
- (@GermanBluefox) Fixed: a restart of admin shows "Connection to admin lost" instead of errors like "Cannot read instances!"

## 8.2.0 (2026-10-12)
- (@GermanBluefox) Fixed: iobroker.pro cloud can open the instance settings now

## 8.1.2 (2026-10-11)
- (@GermanBluefox) Changed: the AI assistant uses the shared libraries `@iobroker/ai-core` and `@iobroker/ai-gui`
- (@GermanBluefox) Fixed: loading the AI models and MCP info
- (@GermanBluefox) Added: used host resources (ports, serial, USB...) on the hosts and instances tabs
- (@GermanBluefox) Fixed: "Add instance" is hidden for single-instance adapters (#3677)
- (@GermanBluefox) Fixed: "Error in GUI" after an admin update (#3678)
- (@GermanBluefox) Fixed: unclear "Cannot compare" warnings and a request of `/.undefined` (#3679)

## 8.1.1 (2026-10-08)
- (@krobipd) Fixed: with the GUI settings stored on the server, a window of the admin threw away what others had saved in the meantime
- (@GermanBluefox) Fixed: compressed log files (`.gz`) are shown unpacked again
- (@GermanBluefox) Fixed: the link of a web extension to its own service (e.g. `http://%native_friurl%` of frigate) was sent to the web instance

## 8.1.0 (2026-10-07)
- (@GermanBluefox) Fixed: "Save & Close" of the base settings was active while the settings were still loading
- (@GermanBluefox) Changed: the news in the update dialogs are rendered as Markdown
- (@GermanBluefox) Fixed: links with `localhost`, `127.0.0.1` or `0.0.0.0` (e.g. `http://%native_friurl%`) now use the address of the instance's host
- (@GermanBluefox) Fixed: the log search and the MCP info dialog require the `execute` right
- (@GermanBluefox) Fixed: the AI assistant no longer trusts endpoint, permissions and confirmations from the request; tools run with the rights of the user who asked. Reported by two external security researchers
- (@GermanBluefox) Fixed: AI assistant answers and log searches longer than 30 seconds ended in an empty answer or "timeout"; the result is pushed to the browser now
- (@GermanBluefox) Added: "Maximum answer length" in the settings of the AI assistant (Anthropic)
- (@GermanBluefox) Fixed: the news of the notification dialog were always shown in English (#3534)
- (@GermanBluefox) Fixed: the notification dialog showed "undefined" when a translation was missing
- (@GermanBluefox) Fixed: Chrome offered to generate and store a password in the API key fields of the credentials

## 8.0.23 (2026-10-03)
- (@GermanBluefox) Changed: the info dialog of a host on the quick access page shows what it knows instead of what the host sends. Every line has an icon in front of it - the penguin, the window, the apple or the daemon for the platform, a chip for the CPU, a clock for the time - the names start with a capital letter, and a `true` is now a "Yes". The disk is no longer two lines with two numbers but one bar that fills with the free space, `11.8 GB / 26.2 GB`, red as soon as less than a tenth is left. The time of the host was a bare timestamp like `1790980340380` because the entry was looked up under `Time` while the host calls it `time`; it is now the wall clock of the host, shifted by the time zone the host reports, so neither UTC nor the time zone of the browser is shown
- (@GermanBluefox) Changed: "adapters count" is called "Adapters in repository" now. It counts the adapters that the active repository offers - 812 of them - and was read as the number of the installed ones
- (@GermanBluefox) Fixed: ENTER in the "Write value" dialog reloaded the whole GUI now and then. Its inputs sit in a `<form>` whose `onSubmit` returned `false` - which prevents nothing in react - so the browser submitted the form, and as it has no `action`, it requested the current address anew. Chrome submits on ENTER in a one line input and on CTRL+ENTER in a text area, which is exactly when it happened. The same form is used by the value editor of the history table and by the multihost settings
- (@GermanBluefox) Added: CTRL+ENTER confirms the dialogs of the object browser, the expert mode included: "Write value" whatever the type of the state is, "Edit object", the role, the alias, the new object, the custom settings ("Save & close"), rename/copy and the import of objects. Only a few text fields reacted to the combination, the JSON editors and all other inputs did not, and nothing told about the shortcut - the confirming button of every one of these dialogs carries the hint as a tooltip now
- (@GermanBluefox) Changed: a global dependency has to be fulfilled on every host of a multihost system, but the update dialog showed a single version and crossed it out - `admin (>=8.0.0): 8.0.14` with a red cross in front of it, which reads as if 8.0.14 were older than 8.0.0. The hosts that still run a version that is too old are listed under the line now, each with the version it has, and the tooltip of the adapter row says the same instead of "Invalid version of admin. Required >=8.0.0. Current 8.0.14" (#3666)
- (@GermanBluefox) Added: an instance whose adapter is not installed on its host is marked as such. It can never start, and nothing said why - it stayed red among the ones that are merely stopped. A restored backup leaves such instances behind: the objects of the adapter come back with the backup, while the code of an adapter that has left the repository, `flot` for example, cannot be installed any more. The status indicator of the row carries an error sign now, the tile one next to the name, and both say "The adapter is not installed on host ..." on hover. Only the host itself knows what it really has, so every host that runs is asked - without the list of the instances waiting for the answer (#3626)
- (@GermanBluefox) Added: the context menu of the object browser has an entry "Edit name" (Alt+9), without the expert mode and next to "Edit function" and "Edit room". Changing the name of an object is an everyday operation, but it was only reachable through "Edit object" - which the expert mode hides. A name that is translated keeps its other languages, only the language of the GUI is written (#3640). Lives in `@iobroker/gui-components` and needs its next version
- (@GermanBluefox) Fixed: the settings page of admin showed the whole "Single sign-on" tab in English, whatever the language: none of its labels and hints had ever reached `admin/i18n`, so every one of them fell back to its English key. The five texts of the AI assistant about leaving a tab were missing in nine languages, and the hint about the filtered adapters was left in English in Chinese

## 8.0.22 (2026-10-02)
- (@GermanBluefox) Fixed: the link of an adapter that runs as a web extension lost everything behind the host. `energiefluss-erweitert` points at `.../energiefluss-erweitert/?instance=%instance%`, and the quick access offered `.../energiefluss-erweitert/` - without the page and without the instance. Such an adapter has no own port, so the origin of its link has to come from the web instance that serves it, but the whole address was built anew instead of only its origin being exchanged. The same happened to `habpanel`, whose `index.html` disappeared, and to a second link of an adapter that pointed at its documentation on a foreign host: it ended up on the own web server (#3661)
- (@GermanBluefox) Fixed: a card of the quick access belonged to whichever adapter was processed first. Every vis-2 widget adapter registers a link to the vis-2 runtime, and because the instance IDs decide the order, `vis-2` itself lost its own card to one of them, together with its name, its icon and its color. The card now belongs to the adapter that serves the page
- (@GermanBluefox) Added: the admin recognizes that it was opened through the remote access of ioBroker Cloud/Pro and moves the links onto the service. The quick access, the instance list and the tabs of the left menu pointed into the local network, which is of no use to somebody who is not in it. Which instances the service publishes is read from the configuration of the `cloud` or `iot` adapter, so nothing is guessed: the web instance is reachable at `/`, the admin at `/admin/` and lovelace at `/lovelace/`. A page the service does not publish - Node-RED or a second admin, for example - is no longer offered as a dead link but shown dimmed with a note that it only works in the local network
- (@GermanBluefox) Added: the identity provider for the single sign-on can be configured. The issuer, the client ID, an optional client secret and the scopes are set in the new "Single sign-on" tab of the admin settings, and the endpoints are read from the discovery document of the issuer, so every provider that follows the standard works. Without a complete configuration the SSO stays off and the login page does not offer it (needs `@iobroker/webserver` 3.3.0)
- (@GermanBluefox) Fixed: with authentication enabled, the GUI took seconds to come up and sometimes did not come up at all. If the access token had expired while the tab was closed, the websocket was opened with it, the server asked for a new one and then stopped listening on that connection: the token the browser fetched within milliseconds could not be announced, the browser waited for an answer that could not come until its own three second timeout, and the single-use refresh token was burnt for nothing before the whole start began again (needs `@iobroker/socket-classes` 2.6.2)
- (@GermanBluefox) Changed: `mime` was replaced by `mime-types`. `mime` 4 is ESM only, and version 3 is no longer maintained; `mime-types` uses the same database, is already part of the dependency tree through express, and three duplicated copies of it disappear from the lockfile. A JavaScript file is now served as `text/javascript` instead of the deprecated `application/javascript`

## 8.0.21 (2026-09-29)
- (@GermanBluefox) Fixed: on a grown installation, the start of the GUI ran into "Detected slow connection!" and the dialog offering a longer read timeout, on a fast local network as well. The start page read the whole object database only to count the objects and the states for its tile - 32 MB on a system with 10,000 objects - which blocked the admin process for seconds, so every other request of the start waited for it and ran into its own timeout. The counting is now done by the server, which answers with two numbers instead (needs `@iobroker/socket-classes` 2.6.0 and `@iobroker/socket-client` 5.4.0; an older backend still reads all objects, but delayed until the start is through). The whole start now transfers 2.4 MB, and the object database is no longer part of it (#3656)
- (@GermanBluefox) Fixed: the news check read all objects a second time, right after the start page had read them
- (@GermanBluefox) Fixed: the admin stayed on its logo and only came up after the page was reloaded. The start reads its own settings, the easy mode and the GUI settings one after the other, and each of them with a timeout of five seconds - which is less than a busy host needs for the first requests. Those reads no longer end the start, and whatever else goes wrong, the app is shown instead of the loader: the menu, the error message and the reconnect are more use than a logo that never goes away (#3641)
- (@GermanBluefox) Changed: the read timeout starts at 30 seconds instead of 15 (60 instead of 40 in the cloud), and it now applies to every request of the start instead of only to the repository and the installed versions
- (@GermanBluefox) Changed: the dialog about a slow connection only appears for a read the user asked for - switching the host or retrying from the dialog itself. Nothing waits for the read of the start any more, so a dialog there interrupted a start that was going perfectly well otherwise
- (@GermanBluefox) Added: the "Resource usage" card has a button that first stops the recording of CPU and RAM by the history instance, then collapses the card, which gives the system log room for 16 lines instead of 6. A collapsed card reads nothing at all until it is opened again, and it stays collapsed after a reload (needs `@iobroker/gui-components` 10.3.7)
- (@GermanBluefox) Fixed: a timeout while reading `guiSettings` at the start overwrote the stored GUI settings of the user with the defaults
- (@GermanBluefox) Fixed: the system log of the start page was left empty by "Cannot get logs: TypeError: e.pop is not a function" when the host answered with anything but its log lines

## 8.0.20 (2026-09-26)
- (@GermanBluefox) Fixed: in the credentials of the system settings, a long translation of the type - "Benutzerdefiniert" in German - ran into the ID next to it, because the column had a fixed width that the text did not fit into. The column is wider now, and a translation that is longer still is cut with an ellipsis and shown in full as a tooltip (#3642)
- (@GermanBluefox) Changed: an object of an adapter can only be deleted in the expert mode now - the delete button in the row, the entry in the context menu and the `Delete` key are gone without it. Deleting such an object can stop the adapter from working, and it is created again at its next start anyway. Objects a user creates themselves (`0_userdata.*` and `alias.*`) can still be deleted without the expert mode (#3639)
- (@GermanBluefox) Fixed: an object whose ID contains a "/" - e.g. `ocpp.0./TACW1142021G1543.1.meterValues.Power_Active_Import` - could not be opened from the object tree. The ID went into the URL unencoded, so it was read back cut off at its first slash: the dialog showed the wrong title, the history settings started at 1 January 1970, the "Chart" tab disappeared and switching the tab ended in `can't access property "ocpp.0."`. The ID now survives the round trip through the URL (#3634). Needs `@iobroker/gui-components` 10.3.5
- (@GermanBluefox) Fixed: in a multihost system, the Log tab asked its own controller whether `getLogs` understands a log level, but sent the request to the selected host. If that host still ran an older js-controller, it answered with the complete log file. The question now goes to the host whose log is shown
- (@GermanBluefox) Fixed: if a host knows the command `searchLogs` but cannot carry it out - e.g. because it writes no log file at all - the Log tab showed its error. Its files are now read the way those of an older controller are read
- (@GermanBluefox) The assistant is shown only on admin tabs, not on the config pages of other adapters.

## 8.0.18 (2026-09-23)
- (@krobipd) Fixed: the admin showed its start screen for half a minute when the host could not reach the repository server (no internet, firewall). The start no longer waits for the repository and the installed versions; only the adapters tab needs them, and it fills itself as soon as they arrive
- (@krobipd) Fixed: on a slow or busy host, the admin start ended with "Cannot get hosts: Error: timeout" and an empty menu column until the page was reloaded. The menu and the host selector now try again (after 2 s, 5 s, then every 10 s) and after a reconnect, without an alert for each failed attempt; a missing permission is still reported once
- (@krobipd) Fixed: when the instance objects could not be read, the pinned config manager entries were deleted from the menu
- (@krobipd) Changed: several instance changes in a row rebuild the menu only once, and an older rebuild can no longer overwrite a newer one
- (@GermanBluefox) Changed: in the categories, an object dragged from one room or function onto another one is moved there; it is copied only if Shift, Ctrl or Alt is held while dropping (formerly only Alt, and the object often appeared to be copied anyway). The preview at the pointer shows whether it will be moved or copied, and a hint below the members explains the keys
- (@GermanBluefox) Fixed: after an object was moved to another room or function, it was still shown in the old one until the page was reloaded
- (@GermanBluefox) Added: the "Default History" selection in the base settings shows the icons of the history adapters, in the list and in the field
- (@GermanBluefox) Added: the base settings open with the tab that was used last, unless the link names a tab

## 8.0.17 (2026-09-20)
- (@BenAhrdt) Added: a config manager instance can be pinned to the menu. The pin sits in the toolbar of the device list and creates an entry that opens exactly this instance, so an adapter no longer needs an `adminTab` of its own just to lead there. The pinned instances are stored per browser (or in the GUI settings, if they are switched on), and an instance that is deleted or no longer offers a device manager loses its entry
- (@GermanBluefox) Added: a quick filter in the menu. From 11 entries on, a magnifier appears next to the logo; it turns the header into a text field and hides the menu entries that do not match. Both the translated and the English name are searched, so the English name of a tab finds it in every language; Enter opens the first hit, Escape closes the filter
- (@GermanBluefox) Added: the "Used by" column of the credentials now lists the scripts, too. Admin searches the sources of all scripts for `SECRETS.<ID>` (also `SECRETS['<ID>']`) and shows the scripts that read the credential; hovering an entry shows the full script ID. The engine of the script provides the icon, so `script.js.*` and `script.py.*` are treated alike

## 8.0.16 (2026-09-18)
- (@GermanBluefox) Fixed: once the order of the menu was saved, the tab of a newly installed adapter always came last and its `common.adminTab.order` had no effect. The tab is now placed after the tab that precedes it by order; the tabs the user has arranged keep their position
- (@GermanBluefox) Fixed: admin wrote the system config each time the menu was loaded or an instance changed, even though nothing had changed
- (@GermanBluefox) Added: with HTTPS enabled, admin speaks HTTP/2 - the browser loads the page and all its files over a single connection. Clients without HTTP/2 fall back to HTTP/1.1 automatically; the new option "Use HTTP/2" in the instance settings turns it off
- (@GermanBluefox) Fixed: the MCP endpoint built into admin (`/mcp`) always answered with the 404 page, so MCP clients could not connect to it
- (@GermanBluefox) Changed: the "page not found" page has the look of admin 8, follows its light or dark theme and is shown in the language of admin

## 8.0.15 (2026-09-16)
- (@GermanBluefox) Added: the Log tab searches the log files of the selected host - also the rotated and gzipped ones, based on [ioBroker.logsearch](https://github.com/disaster123/ioBroker.logsearch) by @disaster123. Typing in the message field still filters the shown entries; Enter searches the files with all filters of the table. The time column chooses the range - from the latest entries up to 30 days - and new entries keep arriving live. Entries that span several lines, like stack traces, stay together. The files of the own host are read from the disk; another host searches its files itself if its js-controller supports `CONTROLLER_SEARCH_LOGS`, otherwise it sends them with `getLogFile`. A new button exports the shown entries as a text file
- (@GermanBluefox) Fixed: the choice "Tips at start" in the system settings showed its two options in English in every language, as the entry was missing the flag that translates the values
- (@GermanBluefox) Fixed: the first "Did you know?" tip showed the raw `<img src='...' />` tag as text instead of the expert-mode icon. A tip may contain images now: the `src` is a file or a data URI, `width`, `height` and `alt` are optional, and `class='icon'` draws a monochrome icon in the color of the text, so that it stays visible in the dark themes as well
- (@GermanBluefox) Fixed: the system settings closed by themselves right after opening them on the "Objects" or "Files" tab while an object or file was selected. The browser wrote its selection back into the URL and so replaced the dialog there
- (@GermanBluefox) Changed: the country lists in the system settings and in the wizard start with Germany, Austria and Switzerland. A separator follows, and then all other countries, sorted by their name in the current language instead of the English one. Both lists are the same now, and the 29 countries without translation got one

## 8.0.14 (2026-09-15)
- (@GermanBluefox) Fixed: the old, non-React adapter configuration pages stayed bright in the `modernDark` theme. Their stylesheet only knows the theme names that existed when it was written, so `adapter-settings.js` maps every newer name - `modernDark`, `modernLight` and the vendor themes - down onto the plain `dark`/`light` it descends from. React-based configurations are untouched: they take the theme from the local storage and keep the new designs
- (@GermanBluefox) Fixed: after saving an enum (e.g., a new icon) or dragging an object into it, the "Enums" tab showed only this one enum until the page was reloaded. The collected changes did not start from a copy of all enums any more, so the list was rebuilt from the changed enum alone; deleted enums did not disappear either
- (@GermanBluefox) Added: the object list on the right side of the "Enums" tab can be hidden with a new toolbar button, and the choice is remembered. While it is hidden, a hint explains that states, channels and devices are added by dragging them from this list
- (@GermanBluefox) Added: every enum in the "Enums" tab has an "Add objects" button, which opens the object selection with multi-select - adding members no longer requires drag and drop
- (@GermanBluefox) Fixed: dropping a folder that is not an object itself (e.g. `0_userdata.0.lights`) onto an enum showed only a "TODO" alert. Now it asks whether to add the states, channels and devices found below it
- (@GermanBluefox) Fixed: enum members whose object was deleted were hidden silently but stayed in the enum. They are shown now with a warning and can be removed
- (@GermanBluefox) The "Enums" tab reads the members of all enums with a few bulk requests instead of one request per member
- (@GermanBluefox) The icon selection of enums, users and groups offers the new icon library of `@iobroker/gui-components`: 448 icons in 15 categories with names in all languages and a search, next to the classic room and device icons
- (@GermanBluefox) Fixed: rooms created by the setup wizard got the file name of their icon (e.g. "Living Room") instead of the icon itself, so they were shown without an icon
- (@GermanBluefox) The room and function templates are taken from `@iobroker/gui-components` now, the admin's own copy of the template icons was removed
- (@GermanBluefox) New layout of the "Enums" tab: a compact list of the entries of a category on the left (nested entries like floors can be opened and closed), the details of the selected entry in the middle and the object list on the right, which collapses into a narrow bar. The details group the members by device or channel and show their role, their current value and the rooms or functions they belong to - a click on one of them opens it. Objects, members and entries can be dragged onto the list and onto the details. On narrow screens the list and the details are shown one after another

## 8.0.12 (2026-09-09)
- (@GermanBluefox) Updated `@iobroker/json-config` to 10.x, which does not bring `react-ace` any more: the admin hands its own editor in with the new property `AceEditor`. Until now every custom component of every adapter carried the whole `ace-builds` in its bundle, although only three of the sixty controls ever show an editor
- (@GermanBluefox) Added the "Did you know ...?" dialog. It shows one tip about the admin when it is opened, and one can leaf through the tips. The checkbox in the dialog switches it off for the whole installation, and the system settings switch it on again ("Tips at start")
- (@GermanBluefox) Fixed: the assistant switched the reasoning of an OpenAI-compatible endpoint off as soon as a base URL was configured. That is right for a small local model and wrong for everything else - in front of a proxy that serves a hosted model it turns off the reasoning one is paying for. The chat settings have a "Reasoning effort" selector now, and its default leaves the parameter out and lets the endpoint decide. A model that refuses function tools while reasoning still gets `none` automatically, as before, because it says so itself
- (@GermanBluefox) Fixed: the admin sent the user to the login page and sometimes logged them out for good, when the access token expired while the browser tab was in the background. The refresh timer of a hidden tab fires late, and the server cut the connection the very second the token expired. Together with the new `@iobroker/socket-classes` and `@iobroker/socket-client` the connection now refreshes the token when the server asks for it, and a refresh that was already done by another tab is no longer mistaken for an invalid login
- (@GermanBluefox) Fixed: the login page threw the stored tokens away when its token refresh failed because another tab had renewed them in the meantime, which logged out every tab
- (@GermanBluefox) Added the setting "Stay logged in for" (days). Until now the login without a password was renewed for one week at most
- (@GermanBluefox) Fixed: `/session` always reported an expired session, as it looked up the second character of the access token instead of the token
- (@GermanBluefox) The help text of "Login timeout" explains that the value is the lifetime of the access token, which is renewed automatically while the admin is open
- (@GermanBluefox) Fixed with the new `@iobroker/gui-components`: the object browser lost the column widths as soon as the objects page was left and opened again, the checkboxes of the states view columns had no effect while "Auto" was off, the buttons column could not be resized, and switching "Auto" off left the table with nothing but the ID column after a reload: https://github.com/ioBroker/ioBroker.admin/issues/3616
- (@GermanBluefox) Fixed: an adapter could be updated, although a dependency was not fulfilled. The update dialog showed the dependency in red, but the check behind the button did not know `globalDependencies`, where an adapter declares which admin version it needs. Both now come from the same place, which also covers the other hosts of a multihost setup: https://github.com/ioBroker/ioBroker.admin/issues/3614
- (@GermanBluefox) Intro was redesigned

## 8.0.11 (2026-09-01)
- (@GermanBluefox) CI: requests to a host that is not running (e.g. in adapter tests without js-controller) are answered immediately with a timeout error, so the GUI does not wait for its read timeout
- (@GermanBluefox) Fixed: clearing the adapter name filter showed an empty adapter list instead of all adapters

## 8.0.9 (2026-08-31)
- (@GermanBluefox) The discovery dialog opens on the result page when the last scan left proposals that are not ignored
- (@GermanBluefox) The discovery button carries a badge with the number of proposals that are neither created nor ignored
- (@GermanBluefox) Added the option to create the first instance directly after the installation from npm/GitHub/URL/file, if the adapter has no instance yet
- (@GermanBluefox) Updated web socket server
- (@GermanBluefox) Improvements of the device manager

## 8.0.8 (2026-08-27)
- (@GermanBluefox) Added the option to answer ACME HTTP-01 challenges of the acme adapter
- (@GermanBluefox) Fixed the CORS headers missing on the OAuth2 endpoints. They answer without passing the request on, so retrieving a token from a browser on another origin failed with `No Access-Control-Allow-Origin header is present`. The CORS middleware is now registered in front of all routes
- (@GermanBluefox) `src-admin/src/version.json` is now generated from `package.json` at build time, so the version logged by the GUI is no longer stale

## 8.0.7 (2026-08-26)
- (@GermanBluefox) The JSON tabs (`common.adminTab.link`) are now validated against the JsonConfig schema too
- (SimonFischer04) Admin can now run behind a reverse-proxy sub-path (e.g. `/admin/`)
- (SimonFischer04) Prefix legacy jQuery adapter-icon URLs and inject `info.js` into `<HEAD>` as well
- (@GermanBluefox) Corrected layout of Config view

## 8.0.5 (2026-08-19)
- (@GermanBluefox) Corrected the doubled tiles in the quick access if more than one web instance is running
- (@GermanBluefox) Reworked the initial setup wizard: modern layout, navigation backwards and many corrections
- (@GermanBluefox) Rounded the options toolbar in the adapter update dialog
- (@GermanBluefox) Removed warning about not installed docker.

## 8.0.4 (2026-08-09)
- (@GermanBluefox) Better handling of autocompleteSendTo JsonConfig components

## 8.0.3 (2026-08-08)
- (@softwarecrash) Corrected the validation state in the custom settings if more than one instance is shown
- (@softwarecrash) Corrected the disabled save button in the custom settings after an invalid instance was switched off

## 8.0.2 (2026-08-07)
- (@GermanBluefox) Corrected charts
- (@GermanBluefox) Corrected the authentication for the OAuth2 callbacks
- (@GermanBluefox) Disabled the save button in the custom settings as long as a value is invalid
- (@GermanBluefox) Added the folder selection to the alias creation dialog
- (@GermanBluefox) Hidden the chart in the value editor in the mobile view
- (@GermanBluefox) Small GUI improvements

## 8.0.1 (2026-08-03)
- (@GermanBluefox) Breaking: React19 + MUI9
- (@GermanBluefox) Breaking: Node 22 or higher required
- (@GermanBluefox) Improved charts in tooltip

## 7.9.13 (2026-07-12)
- (@GermanBluefox) Added AWS and Azure credentials in credentials manager
- (@GermanBluefox) Allowed to set the log level without expert mode
- (@GermanBluefox) Correcting sentry reporting for the admin adapter

## 7.9.12 (2026-07-03)
- (@GermanBluefox) Added the port (native.port) to the instances table and cards and the possibility to sort instances by port
- (@GermanBluefox) Corrected the intro and instances links for adapters running as web-extension
- (@GermanBluefox) Improved the error message on unmet global dependencies in multihost setups by listing the hosts that do not fulfill the requirement
- (@GermanBluefox) Sorted the notification categories by severity (alert, notify, info), so the most important notifications are shown first

## 7.9.11 (2026-06-29)
- (@GermanBluefox) Allowed creating an AI API key directly from the assistant settings dialog
- (@GermanBluefox) Added provider logos (incl. DeepSeek) to the AI assistant provider and credential selectors
- (@GermanBluefox) The adapter-core version will be updated if required by start
- (@GermanBluefox) Show status of the instance in the web-extension mode

## 7.9.10 (2026-06-22)
- (@GermanBluefox) Added a dialog describing how to use the AI assistant without an API key (external MCP client)
- (@GermanBluefox) Updated device manager
- (@GermanBluefox) Added possibility to see the prompt and use it outside of assistant

## 7.9.9 (2026-06-21)
- (@GermanBluefox) Correcting the change of the AI providers

## 7.9.6 (2026-06-20)
- (@GermanBluefox) Added "between" news rule
- (@GermanBluefox) Better config-manager layout
- (@GermanBluefox) Added filtering options for config-manager

## 7.9.4 (2026-06-18)
- (@GermanBluefox) Moved the MCP server to a separate package
- (@GermanBluefox) Corrected the background color of states with overloaded colors
- (@GermanBluefox) Added gemini template for credentials
- (@GermanBluefox) Added sorting of adapters by creation date in the adapter tab

## 7.9.2 (2026-06-15)
- (@GermanBluefox) AI must be enabled first in the settings to be used in the admin interface

## 7.9.1 (2026-06-12)
- (@GermanBluefox) Added AI assistant to the admin interface

## 7.9.0 (2026-06-11)
- (@GermanBluefox) Added the central credentials manager 
- (@GermanBluefox) Added the possibility of installation of packages on specific hosts

## 7.8.29 (2026-05-30)
- (@GermanBluefox) Corrected JSON config for the select component with grouped options

## 7.8.27 (2026-05-25)
- (@GermanBluefox) Updated packages

## 7.8.25 (2026-05-16)
- (@GermanBluefox) Extended JSON config for frigate adapter

## 7.8.24 (2026-05-05)
- (@GermanBluefox) Correcting the IP address calculation

## 7.8.23 (2026-04-27)
- (@GermanBluefox) Copy `common.states` by alias creation
- (@GermanBluefox) Update `devices` instances

## 7.8.20 (2026-03-30)
- (@GermanBluefox) Improved the device manager

## 7.8.9 (2026-03-25)
- (@GermanBluefox) Added in JsonConfig OAuth2 process for Spotify

## 7.8.8 (2026-03-24)
- (@GermanBluefox) Implemented the possibility to upload adapter from the file (useful for development and testing)

## 7.8.6 (2026-03-20)
- (@GermanBluefox) Added the possibility to use the Object properties in JsonConfig

## 7.8.5 (2026-03-18)
- (@GermanBluefox) Custom editor could be limited to specific instances or specific states by regex expression
- (@GermanBluefox) Added some options to JSON Config
- (@copilot) Added `Cache-Control: no-cache` header to `index.html` to prevent browser from using stale cached HTML after admin updates
- (@copilot) Handle Vite dynamic import failures (ERR_CACHE_READ_FAILURE) by triggering page reload instead of showing white screen

## 7.8.3 (2026-03-04)
- (@GermanBluefox) Added the device manager tab in the admin

## 7.7.31 (2026-02-16)
- (@GermanBluefox) Added better table layout for JSON Config

## 7.7.28 (2026-02-08)
- (@GermanBluefox) Added iframe support for JSON Config

## 7.7.23 (2026-01-27)
- (@GermanBluefox) Added support of device manager in the admin tabs
- (@GermanBluefox) Corrected JSON Config issues

## 7.7.22 (2025-12-15)
- (@GermanBluefox) Layout fix in the edit object dialog

## 7.7.20 (2025-11-15)
- (@GermanBluefox) Small optimizations
- (@GermanBluefox) Allowed to upload objects via text

## 7.7.19 (2025-10-26)
- (@GermanBluefox) Updated schema location for JsonConfig

## 7.7.18 (2025-10-25)
- (@GermanBluefox) Improvement of categories: drag&drop, visibility
- (@copilot) Added missing filterFunc property to jsonConfig objectId schema to match documentation and implementation
- (@copilot, @SimonFischer04) Added an extended reverse proxy example section with screenshots, limitations (admin root requirement), and adapter compatibility notes
- (@copilot, @SimonFischer04) Fixed instances page reverse proxy link mapping so adapter localLinks are rewritten to the configured proxy paths (prefix matching + web port replacement, with duplicate link collapse)
- (@copilot, @SimonFischer04) Fixed intro page reverse proxy link remapping so links are correctly rewritten immediately and after navigating away and back (load reverseProxy config before instance scan and use prefix startsWith matching)
- (@GermanBluefox) Fixed multi-selection in the select ID dialog

## 7.7.3 (2025-09-25)
- Many GUI changes: See previous changelog below for details

## 7.7.2 (2025-09-24)
- (@copilot) Fixed JSONCONFIG table validator bug where validation errors persisted after deleting table rows
- (@GermanBluefox) Made small fix for JsonConfig component `state`
- (@copilot) Fixed repository refresh issue: repositories are now automatically refreshed when switching repository source (stable/latest) without requiring manual "Check for updates"
- (@copilot) Added CSV file editing support in file browser - CSV files can now be edited directly in the file manager
- (@copilot) Implemented sortable columns for instances table (name, status, memory, ID, host, loglevel)
- (@copilot) Fixed adapter license icon linking to use commercial license URL instead of GitHub license
- (@copilot) Fixed license icon spacing in list view to maintain consistent layout
- (@GermanBluefox) Allows entering minus values with JsonConfig number component
- (@copilot) Fixed textIP checkbox inconsistency between Objects and States tabs for the same host configuration
- (@GermanBluefox) Added icon to `www` folder for windows
- (@copilot) Confirmed and documented Copilot issue handling guidelines: PRs use neutral language (no "fixes" keywords), issues closed manually by maintainers, and "fixed" labels added when appropriate
- (@copilot) Enhanced Copilot instructions to make issue management policy more prominent - no auto-closing issues, manual validation required
- (@copilot) Enhanced repository timestamp display to show both generated and read timestamps - shows when repository data was generated and when it was last read by admin backend
- (@copilot) Fixed jsonConfig port validation to properly account for bind addresses, allowing the same port on different IP addresses
- (@copilot) Added error indicators to JSON Config tabs and accordions to improve the visibility of validation errors
- (@copilot) Added export/import functionality for accordion sections in JsonConfig allowing users to save accordion data as JSON files and import them back with replace or add options
- (@copilot) Fixed time difference warning that incorrectly appeared when the browser tab was inactive for a while
- (@copilot) For GitHub-installed adapters, show version + commit hash instead of just version
- (@copilot) Fixed table export error when table items contain null values
- (@copilot) Object Browser: Added formatted duration display for values with role "value.duration" - shows time durations in HH:mm:ss format instead of raw seconds
- (@copilot) Enhanced GitHub Actions to skip tests when only README.md is changed, speeding up CI for Copilot PRs (tested with mixed file changes)
- (@GermanBluefox) Added the docker checker in JSON config
- (@copilot) Fixed js-controller update notifications to use "The js-controller" instead of "Adapter js-controller"
- (@copilot) Fixed JSONConfig sendTo jsonData attribute parser problem where backslashes (\) in text inputs caused JSON parsing errors
- (@copilot) Fixed step type behavior in chart display - "Schritte" now shows value until next point (step after) instead of step before
- (@copilot) Added all three-step type options (stepStart, stepMiddle, stepEnd) to chart display with clearer descriptions
- (@copilot) Fixed React error #62 in the Files tab caused by malformed CSS calc() function
- (@copilot) Added loading indicator to JSONConfig autocompleteSendTo component during sendTo operations
- (@copilot) Mark adapters removed from repository with "not maintained" text instead of empty version field
- (@copilot) Enhanced responsive design: modals and popups now use full screen on xs and sm breakpoints
- (@copilot) Added logout dropdown menu to user icon for improved user experience
- (@copilot) Updated OAuth2 documentation in DEVELOPER.md to include both cloud-based and direct callback approaches with clear guidance on when to use each method
- (@copilot) Only show adapters with satisfied dependencies in update all dialog
- (@copilot) Added new `readOnly` attribute for jsonEditor in jsonConfig - allows opening the editor to view JSON content without allowing modifications
- (@GermanBluefox) Reading of same instances was optimized in GUI
- (@GermanBluefox) Do not show the http page if admin is secured
- (@GermanBluefox) Show loading progress for custom tabs
- (@GermanBluefox) Fixing change of the language in the admin

## 7.7.1 (2025-06-20)
- (@GermanBluefox) Fixing clearing of the filter on the object tab

## 7.7.0 (2025-06-17)
- (@foxriver76) Added the concept for single-side-on authentication (SSO)

## 7.6.20 (2025-06-16)
- (@GermanBluefox) Allowed using of * in the filter of objects
- (@GermanBluefox) Small GUI improvements

## 7.6.19 (2025-06-08)

- (@GermanBluefox) Improvements on JSONConfig component `state`
- (@GermanBluefox) Added `infoBox` JSONConfig component
- (@Jey-Cee) Added the room selection to the wizard

## 7.6.18 (2025-05-30)

- (@GermanBluefox) Added OAuth2 authentication to JSONConfig components

## 7.6.17 (2025-05-08)

- (@GermanBluefox) Small changes on GUI, JSONConfig and Device Manager

## 7.6.16 (2025-05-02)

- (@GermanBluefox) Added debug logs to authentication
- (@GermanBluefox) Corrected layout of installation log
- (@GermanBluefox) Fixed indication of connection state for servers

## 7.6.15 (2025-04-29)

- (@GermanBluefox) Added debug logs to authentication
- (@GermanBluefox) Corrected the delete button if noDelete flag set for table (JSONConfig)

## 7.6.14 (2025-04-23)

- (@GermanBluefox) Added the device type selector and icon to adapter-react-v5
- (@GermanBluefox) Fixed authentication issues with oauth2
- (@Jey-Cee) Corrected the device manager icon upload

## 7.6.8 (2025-04-19)

- (@GermanBluefox) Allowed following of the `url` types in the object browser
- (@GermanBluefox) Allowed login by pressing the enter key

## 7.6.7 (2025-04-15)
   
- (@GermanBluefox) Corrected login with password managers

## 7.6.5 (2025-04-08)

-   (@GermanBluefox) Corrected login with password managers
-   (@GermanBluefox) Added support for the multiple selection for JSON config

## 7.6.4 (2025-04-01)

-   (@GermanBluefox) Allowed the usage of node-red together with admin with authentication.
-   (@GermanBluefox) Added some options for JSON-Config `state`
-   (@GermanBluefox) Added possibility to disable basic authentication
-   (@GermanBluefox) Changed the order of authentications. Basic authentication will be checked as the last one.

## 7.6.3 (2025-03-15)
-   (@GermanBluefox) Corrected the layout of JSON tabs
-   (@mcm1957) Schema at `ioBroker.admin` is now used to validate jsonConfig.json file
-   (@GermanBluefox) Corrected the small GUI issues

## 7.6.2 (2025-03-09)
-   (@GermanBluefox) Corrected loading of custom JSON components

## 7.6.1 (2025-03-08)
-   (@GermanBluefox) Added support for JSON5 in JsonConfig editor component 
-   (@GermanBluefox) GUI build migrated to vite 
-   (@GermanBluefox) Custom JSON components could be now written in TypeScript 
-   (@GermanBluefox) Added support for Tab as JSONConfig

## 7.5.2 (2025-03-04)
-   (@GermanBluefox) Corrected the login page
-   (@GermanBluefox) Removed the frequent debug output

## 7.5.1 (2025-03-03)
-   (@GermanBluefox) Added the possibility to rename or copy of the objects
-   (@GermanBluefox) Corrected the problem with the user rights

## 7.5.0 (2025-03-02)
-   (@GermanBluefox) Changed Device Manager for control types
-   (@GermanBluefox) Used socket classes with TypeScript
-   (@GermanBluefox) Added support for `plugins.sentry.enabled` flag in adapter
-   (@GermanBluefox) Updated packages
-   (@GermanBluefox) Corrected stopping of running admin instances
-   (@GermanBluefox) Added OAuth2 authentication
-   (@GermanBluefox) Corrected the focus lost by editing of tables in JSON Config 
-   (@GermanBluefox) Added the renaming of objects via context menu in Object Browser

## 7.4.21 (2025-02-07)
-   (@GermanBluefox) Corrected the device manager in `hm-rpc` and other adapters

## 7.4.19 (2025-01-26)
-   (@GermanBluefox) Corrected file upload in File Browser and in JSON Config

## 7.4.19 (2025-01-26)
-   (@GermanBluefox) Corrected file upload in File Browser and in JSON Config

## 7.4.18 (2025-01-25)
-   (@GermanBluefox) Changes are only for device manager.
-   (@GermanBluefox) Do not show values longer than 40 chars in Object Browser

## 7.4.17 (2025-01-24)
-   (@GermanBluefox) Fixing Tabs in JSON Config
-   (@GermanBluefox) Added support of `ifInstallDependencies` flag in adapter

## 7.4.15 (2025-01-22)

-   (@oweitman) Implemented better table view
-   (@GermanBluefox) Extended DM with device type
-   (@GermanBluefox) Showed the tabs in JSONConfig on narrow displays as a menu

## 7.4.14 (2025-01-15)

-   (@GermanBluefox) Extended DM with device type
-   (@GermanBluefox) Corrected Save&Close button for the instance configs
-   (@GermanBluefox) Changed layout on intro page

## 7.4.12 (2025-01-11)

-   (@GermanBluefox) Analyze the new role and set read/write flags according to the role
-   (@GermanBluefox) Added min/max/role by alias creation
-   (@GermanBluefox) Improved files browser in the tile mode

## 7.4.10 (2024-12-29)

-   (@GermanBluefox) Corrected JSON-Config tables
-   (@GermanBluefox) Corrected translation on the update adapter dialog

## 7.4.8 (2024-12-21)

-   (@GermanBluefox) Show latest/stable labels by updating/downgrading of adapters
-   (@GermanBluefox) Corrected selection of chinese language

## 7.4.7 (2024-12-12)

-   (@GermanBluefox) Corrected the rendering of custom JSON config components
-   (@GermanBluefox) Corrected the news dialog for multi-line messages

## 7.4.4 (2024-12-08)

-   (@GermanBluefox) Showed value in object edit dialog

## 7.4.3 (2024-12-01)

-   (@GermanBluefox) Changed information box on the hosts tab
-   (@GermanBluefox) Corrected some errors in JsonConfig library
-   (@GermanBluefox) Added flag expertMode to hide JSON config controls for non-experts
-   (@GermanBluefox) Corrected cloud icon for admin
-   (@GermanBluefox) Added old dialog names to adapter-react-v5 again

## 7.4.2 (2024-11-25)

-   (@GermanBluefox) Made improvement for JSONConfig components
-   (@GermanBluefox) Added clear button to text area JSON config component

## 7.4.1 (2024-11-19)

-   (@GermanBluefox) Made improvement for JSONConfig components

## 7.4.0 (2024-11-17)

-   (@GermanBluefox) Added new JsonConfig control: staticInfo

## 7.3.2 (2024-11-15)

-   (@GermanBluefox) Some GUI packages were updated.
-   (@GermanBluefox) Improved file viewer. Added icons viewer

## 7.3.1 (2024-11-14)

-   (@GermanBluefox) Corrected cloud icon for admin
-   (@GermanBluefox) Added old dialog names to adapter-react-v5 again
-   (@GermanBluefox) Corrected the password field in JSON-Config

## 7.2.6 (2024-10-11)

-   (@GermanBluefox) Trying to fix a GUI build process
-   (@GermanBluefox) Changed license icon

## 7.2.4 (2024-10-08)

-   (@GermanBluefox) Corrected some GUI errors
-   (@GermanBluefox) Ignore error by opening `0_userdata.0`

## 7.2.0 (2024-10-01)

-   (@GermanBluefox) Added the check of well-known passwords for the linux systems
-   (@GermanBluefox) Added the history for the installation from URL
-   (@foxriver76) fixed wrongly displayed repository warning

## 7.1.5 (2024-09-26)

-   (bluefox) Added the read-only flag to the `state` JSON Config component

## 7.1.3 (2024-09-20)

-   (@foxriver76) improve appearance and standardization of some warning messages
-   (@foxriver76) indicate `alert` warnings by the badge color on the notification button
-   (@foxriver76) allow distinguishing between alert notifications and others for host notifications
-   (@foxriver76) do not automatically open the notification dialog without user interaction
-   (@foxriver76) fixed logging as a socket client is now throwing real errors

## 7.1.2 (2024-09-20)

-   (@foxriver76) fixed host base settings dialog

## 7.1.1 (2024-09-15)

-   (bluefox) Showed the context menu under cursor position in the object browser
-   (bluefox) Added links to aliases in the object browser
-   (bluefox) Added confirmation for CRON dialog if set to triggering every minute

## 7.1.0 (2024-09-02)

-   (bluefox) Added the possibility to show button in notifications
-   (bluefox) Removed gulp from the build process

## 7.0.25 (2024-08-24)

-   (bluefox) Improvement for automatic tests
-   (bluefox) Added the possibility to style the response text for `textSendTo` in JSON Config

## 7.0.24 (2024-08-16)

-   (bluefox) Showed min/max limits by controlling the values
-   (bluefox) Corrected style for tabs

## 7.0.23 (2024-08-05)

-   (foxriver76) only automatically open the host notification dialog if warnings are available
-   (foxriver76) improved style of host notification dialog
-   (foxriver76) clarified auto upgrade options selection
-   (bluefox) Corrected the link in instances, e.g., for vis-2
-   (bluefox) Corrected the connection information in the instance tab

## 7.0.22 (2024-07-29)

-   (bluefox) Corrected installation of adapter with the license unequal to MIT
-   (bluefox) Corrected width of a side menu
-   (bluefox) Allowed the pasting into object JSON editor

## 7.0.18 (2024-07-22)

-   (bluefox) Corrected export from JSON table
-   (foxriver76) added `qrCode` component to JSON config
-   (bluefox) Corrected adding of adapters with licenses (other than MIT)
-   (bluefox) Improved license dialog

## 7.0.17 (2024-07-15)

-   (bluefox) Corrected the CRON description
-   (bluefox) Corrected the Device Manager Component

## 7.0.16 (2024-07-15)

-   (bluefox) Allowed playing mp3 and video files in the file browser

## 7.0.13 (2024-07-12)

-   (bluefox) Do not send `sendto` requests if control is hidden
-   (bluefox) Read recommended versions from `iobroker/iobroker`

## 7.0.12 (2024-07-10)

-   (bluefox) Changed a recommended node.js version from 18 to 20

## 7.0.11 (2024-07-03)

-   (foxriver76) host tab details are now indicated by a classic chevron instead of blink indicator
-   (foxriver76) show js-controller changelog more prominent
-   (bluefox) correcting the update button

## 7.0.9 (2024-07-02)

-   (bluefox) Improved the mobile object browser

## 7.0.7 (2024-06-27)

-   (bluefox) Corrected call of getObjectView with null parameter

## 7.0.6 (2024-06-26)

-   (bluefox) Login page was corrected
-   (bluefox) Icons were corrected

## 7.0.2 (2024-06-24)

-   (bluefox) Working on Json-Custom-Components
-   (foxriver76) on js-controller updater correctly determines the ip of slave hosts
-   (foxriver76) removed "@iobroker/types" from production dependencies

## 7.0.1 (2024-06-10)

-   (bluefox) Because of the breaking change in GUI components, the GUI was updated. Users will see no difference, but developers should check their packages.
-   (bluefox) Rewritten many GUI components to TypeScript
-   (foxriver76) Added support for the adapter's auto-update option. New version of js-controller required.
-   (bluefox) GUI was re-written to typescript to 100%
-   (bluefox) Shows only installed adapters in the adapter tab or first 100 adapters

## 6.17.14 (2024-05-25)

-   (bluefox) Only some packages updated

## 6.17.13 (2024-05-23)

-   (bluefox) Alias editing corrected
-   (bluefox) Web-extension indicator corrected

## 6.17.12 (2024-05-22)

-   (foxriver76) support of Node.js upgrade via UI (with js-controller Kiera - v6)
-   (bluefox) Corrected CRON settings

## 6.17.11 (2024-05-20)

-   (bluefox) Corrected custom configuration dialog

## 6.17.9 (2024-05-17)

-   (bluefox) Corrected style of time picker in JSON config
-   (bluefox) Corrected saving of tab color

## 6.17.7 (2024-04-26)

-   (bluefox) Improved category tab

## 6.17.6 (2024-04-19)

-   (bluefox) Extend the table JSON Config with the encryption possibility
-   (bluefox) Do not read historical data if instance is not active

## 6.17.3 (2024-04-11)

-   (foxriver76) fixed npm adapter installation

## 6.17.2 (2024-04-08)

-   (foxriver76) avoid a crash case if a user has no permission to write objects

## 6.17.1 (2024-04-06)

-   (bluefox) support of includes in JSONConfig files

## 6.16.0 (2024-03-26)

-   (foxriver76) added a new tab to the installation wizard which recommends common adapters
-   (bluefox) applied newest adapter-react-v5 changes and types

## 6.15.2 (2024-03-07)

-   (foxriver76) fixed cron dialog

## 6.15.1 (2024-03-04)

-   (foxriver76) fixed problem with saving array values in custom config
-   (foxriver76) fixed issue on deleting objects
-   (foxriver76) make UI update of controller and admin more verbose

## 6.15.0 (2024-03-01)

-   (foxriver76) harmonized the links to adapter documentation (and fallback to english if no explicit doc for sys language provided)
-   (bluefox) added possibility to delete whole adapter from instance tab if only one instance left
-   (foxriver76) new dialog for notifications introduced for non-system notifications (system notifications are still on hosts tab)
-   (foxriver76) the new `licenseInformation` icon now changes color correctly with the theme

## 6.14.1 (2024-02-20)

-   (foxriver76) align items better when adapter tab is used in row mode

## 6.14.0 (2024-02-19)

-   (foxriver76) adapters tab is now showing information from `licenseInformation`
-   (foxriver76) show important notifications above changelog, so user reads them on update dialog

## 6.13.21 (2024-02-15)

-   (foxriver76) do not crash when using the dropdown on multi edit custom settings

## 6.13.20 (2024-02-14)

-   (foxriver76) after successful update via npm tab, perform an additional upload as `iob url` commands do not do it internally
-   (foxriver76) fixed problem with saving on multi edit custom settings

## 6.13.19 (2024-02-12)

-   (foxriver76) generate notification if new adapter updates are available

## 6.13.17 (2024-02-09)

-   (foxriver76) fix date and time picker json config components showing current time even though the value is undefined
-   (foxriver76) added new options for time picker json config component
-   (foxriver76) fixed issue when exporting jsonConfig
-   (klein0r) Allow to install specific version of adapter

## 6.13.16 (2024-01-30)

-   (foxriver76) allow to display and modify `ics` files
-   (foxriver76) redirect correctly when exiting json config with unsaved changes

## 6.13.15 (2024-01-01)

-   (foxriver76) fixed scrolling of Select ID dialogs

## 6.13.14 (2023-12-30)

-   (foxriver76) internal optimizations

## 6.13.5 (2023-12-22)

-   (foxriver76) bring back missing `crypto-js`
-   (foxriver76) fix crash case due to global dependency check

## 6.13.3 (2023-12-21)

-   (foxriver76) fixed problem with default value of underscore attributes in Json Config
-   (foxriver76) prevent strict schema validation being logged to syslog
-   (foxriver76) fixed problems with ObjectCustomEditor
-   (klein0r) fixed markdown links (if default branch main)
-   (foxriver76) fixed global dependencies check

## 6.12.9 (2023-12-12)

-   (foxriver76) prevented the strict schema validation being logged to syslog
-   (bluefox) corrected the displaying of news with the new lines

## 6.12.8 (2023-12-06)

-   (bluefox) corrected ACL for files
-   (bluefox) allowed changing color of the menu item
-   (bluefox) corrected the user/group icon selector

## 6.12.7 (2023-12-03)

-   (foxriver76) add property `onLoaded` to `sendTo` json config
-   (foxriver76) fixed easy admin height

## 6.12.6 (2023-12-01)

-   (foxriver76) fixed JSON config file component if no initial value exists
-   (bluefox) added the creation of a state or of a device possibility to the context menu

## 6.12.5 (2023-11-23)

-   (foxriver76) fixed json config ConfigFileSelector
-   (klein0r) fixed title bar layout with username and icon

## 6.12.4 (2023-11-16)

-   (foxriver76) custom settings icon has no a brighter color in dark mode
-   (foxriver76) fixed color of host selector in dark mode
-   (foxriver76) fixed problem with a JSON config language component

## 6.12.3 (2023-11-15)

-   (foxriver76) fixed problem that disabled checkbox is still clickable
-   (foxriver76) no longer replace valid `common.adminUI.tab` values of adapters
-   (foxriver76) fixed `freeSolo` option for autocomplete components
-   (foxriver76) fixed issue with jsonConfig `sendTo` with `native` option when returning multiple properties
-   (foxriver76) fixed empty dropdown selection after selecting `system language` in JsonConfig

## 6.12.2 (2023-11-02)

-   (foxriver76) fixed issue with jsonConfig `sendTo` with `native` option when returning multiple properties
-   (foxriver76) fixed crash case when schema cannot be read
-   (klein0r) Fixed noDelete attribute of JSON config accordion

## 6.12.1 (2023-10-29)

-   (foxriver76) optimzied the notificaiton popup (auto-extend first entry per category, respect line breaks, respect severity for icons)
-   (theimo1221) Stabilize onObjectChange handling during creation of new objects in WebUi, to directly show new element.

## 6.12.0 (2023-10-24)

-   (foxriver76) fixed issue when updating news in backend
-   (foxriver76) validate json config against the schema
-   (foxriver76) update socket-client to improve performance

## 6.11.0 (2023-10-19)

-   (foxriver76) jsonConfig type number now stores values as number instead of string
-   (foxriver76) objects browser number value input behavior change to allow leading minus
-   (bluefox) Added component `interfaces` to the JSON config
-   (bluefox) Implemented Backend to GUI communication

## 6.10.9 (2023-10-16)

-   (bluefox) Improvement of the public accessibility check

## 6.10.8 (2023-10-13)

-   (foxriver76) update adapter-react-v5 to fix issues with object browser

## 6.10.7 (2023-10-11)

-   (bluefox) Corrected adapter termination if the alias has no target

## 6.10.6 (2023-10-11)

-   (bluefox) Added possibility to show the icon on JSON config tabs
-   (foxriver76) on upgrade all, not yet started commands can now be aborted
-   (bluefox) Added security check if the server is available from the internet without protection
-   (bluefox) Corrected navigation after the settings closing

## 6.10.5 (2023-10-10)

-   (foxriver76) JSON config component `port` does no longer mark port as occupied if it is only occupied on another host
-   (foxriver76) register news as notifications
-   (foxriver76) if upgrade all is stopped on error, activate close button
-   (bluefox) Export/import objects with its values

## 6.10.4 (2023-09-25)

-   (foxriver76) fixed parsing `jsonConfig`

## 6.10.3 (2023-09-25)

-   (foxriver76) fixed `installedFrom` other source indicator not shown on adapter's tab
-   (foxriver76) allowed using enter key to save changes in object edit dialog
-   (foxriver76) fixed json config crash with empty table

## 6.10.2 (2023-09-20)

-   (foxriver76) harmonized data on csv export with actual data shown by admin
-   (foxriver76) on expert mode installation tab, on no selection deactivate install button
-   (foxriver76) ensure the latest version is installed on `npm install`
-   (foxriver76) optimized enum objects
-   (foxriver76) disallow Google Translate as the plugin causes crash cases
-   (foxriver76) fixed crash on intro tab on docker hosts
-   (foxriver76) fixed crash case on invalid state objects

## 6.10.1 (2023-09-11)

-   (foxriver76) fixed `between` function for showing news
-   (foxriver76) if date string is not parseable show the original string instead of `Invalid Date`
-   (foxriver76) updated socket classes to not crash on invalid patterns

## 6.10.0 (2023-09-08)

-   (foxriver76) various minor improvements
-   (foxriver76) fixed problem with discovery dialog
-   (foxriver76) object browser now validates setting state of type number
-   (foxriver76) allow to specify unique columns for tables
-   (foxriver76) fix crash on invalid states, which are missing the property `common.role`

## 6.9.2 (2023-09-01)

-   (foxriver76) show info if server time differs from client time
-   (foxriver76) remove confusion with different names for state (datapoint and state)
-   (jogibear9988) fixed link on 404-page being opened inside child view
-   (foxriver76) fixed issue if non-text default values are provided to a text jsonConfig component
-   (foxriver76) implemented del key shortcut to delete a selected object

## 6.9.1 (2023-08-22)

-   (foxriver76) allow resizing of all columns in objects tab
-   (foxriver76) without expert mode users are only allowed to edit objects in `0_userdata.0` and `alias.0` namespace
-   (foxriver76) fixed keyboard navigation
-   (foxriver76) fixed problem with showing controller upgrade instructions if no UI upgrade is supported

## 6.9.0 (2023-08-21)

-   (bluefox) Added possibility to change a log direction
-   (bluefox) JSON config: Added possibility to filter out internal IP addresses
-   (bluefox) JSON config: Added \_changed flag for formula in JSON config
-   (bluefox) JSON config: Added option `reloadBrowser` to sendto in JSON config
-   (bluefox) JSON config: Allowed positioning of add button on the very top of the table
-   (bluefox) JSON config: Trim strings by saving and not by typing
-   (bluefox) Added alias creation from object browser
-   (bluefox) Allowed changing the chart type
-   (foxriver76) show a date picker when setting state (role: date/type: number)
-   (foxriver76) fixed problem, that creation of folders was not possible
-   (foxriver76) adapted a text to clarify, that only tarball can be installed from a path
-   (foxriver76) type string/role date will now also be previewed as a date in objects tab
-   (foxriver76) fixed problem with table formatting on history data point viewer
-   (foxriver76) fixed problem that could render update dialog with invalid property
-   (foxriver76) fixed sentry icon being in the wrong position if no compact flag is provided

## 6.8.3 (2023-08-16)

-   (foxriver76) added description to adapter rating dialog
-   (bluefox) Extended the select component with grouping
-   (bluefox) Allowed the sorting of adapters by name and not only by title
-   (bluefox) Allowed the set state JSON config component

## 6.8.0 (2023-08-14)

-   (foxriver76) try to find the correct IP for the controller UI multihost slave upgrade
-   (foxriver76) admin is now showing update information, while it is stopped during upgrade
-   (foxriver76) required Node.js version is 16 as 14 is End-Of-Life
-   (foxriver76) fixed downloading folders recursive

## 6.7.2 (2023-08-09)

-   (foxriver76) remove https certificate options
-   (foxriver76) prevent error log of not used certificates even-though they are used
-   (foxriver76) fixed issue with docker host cards on intro tab
-   (foxriver76) fixed issue if adapter readme is opened in new tab
-   (bluefox) corrected opening of custom tabs, e.g., for fullcalendar
-   (bluefox) allowed downloading of recursive folders

## 6.7.0 (2023-08-02)

-   (foxriver76) display more specific information about docker installation on host card
-   (foxriver76) allowed downloading folders in files tab

## 6.6.5 (2023-07-31)

-   (foxriver76) also show js-controller upgrade instructions if UI upgrade is available
-   (buefox/foxriver76) allow array values to be stored in custom editor
-   (foxriver76) fixed bug which prevented the creation of new objects
-   (bluefox/foxriver76) fixed bug which prevented opening adapter readme
-   (foxriver76) fixed ChipInput jsonConfig component

## 6.6.4 (2023-07-28)

-   (bluefox) Better licenses handling (especially for vis-2)

## 6.6.3 (2023-07-27)

-   (foxriver76) fixed "Let's Encrypt" link not being clickable inside system settings
-   (foxriver76) fixed false positives for "not much space left on device" warning
-   (foxriver76) fixed issue with npm version determination on some installations
-   (foxriver76) reset the logout timer UI if session is extended
-   (rovo89) apply button color change of v6.6.1 for all buttons
-   (foxriver76) correctly display materialized tabs when configured with io-package `adminUi` property
-   (foxriver76) enable keyboard navigation for objects tab

## 6.6.1 (2023-07-17)

-   (foxriver76) Many GUI improvements
-   (bluefox) New json config component added: license agreement
-   (foxriver76) also show non-stable repo warning on the hosts tab
-   (foxriver76) fixed jsonConfig slider with different max/min values than 0/100
-   (foxriver76) fixed jsonConfig number element arrows
-   (foxriver76) fixed jsonConfig coordinates not triggering onChange and not being prefilled
-   (foxriver76) fixed jsonConfig jsonEditor component
-   (foxriver76) assume status as offline if status state value has been deleted (e.g., via `setState` with `expire` option)
-   (foxriver76) fixed jsonConfig CheckLicense edge case error
-   (foxriver76) added tooltip to ObjectBrowserValue to show that ack-flag cannot be used to control a device
-   (foxriver76) fixed host name not being visible on some themes
-   (foxriver76) fixed issue with jsonConfig CRON placeholder overlapping input
-   (foxriver76) button color in non-expert mode will not be changed according to ack/q anymore
-   (foxriver76) fixed multiple problems with jsonConfig coordinates when using `useSystemName` and separate `latitude`/`longitutde` states
-   (foxriver76) when adding an icon to an object, to not show already uploaded non-existing image initially
-   (foxriver76) when the session timer falls below the 2 - minute mark, show button to extend the session

## 6.6.0 (2023-07-05)

-   (klein0r) New json config component added: accordion
-   (bluefox) Added site name and corrected the system dialog

## 6.5.9 (2023-06-19)

-   (bluefox) Added support for update of the js-controller slaves

## 6.5.8 (2023-06-12)

-   (foxriver76) The log size will be parsed correctly for controller v5

## 6.5.7 (2023-06-06)

-   (bluefox) ZIP archives will be saved in files and not in states

## 6.5.3 (2023-05-24)

-   (bluefox) Added support for the js-controller update

## 6.4.4 (2023-05-10)

-   (bluefox) Added `imageSendTo` Control to JSONConfig
-   (bluefox) Added possibility to filter objects in selectID JSON component

## 6.4.3 (2023-03-31)

-   (bluefox) Corrected the folder rights edit dialog

## 6.4.2 (2023-03-27)

-   (bluefox) Better check of the certificates

## 6.4.1 (2023-03-24)

-   (bluefox) Fallback on normal https webserver in case of not let's encrypt certificates
-   (bluefox) Show readme from GitHub

## 6.4.0 (2023-03-22)

-   (bluefox) Breaking change: Configuration of Let's encrypt certificates moved to `iobroker.acme` adapter
-   (bluefox) Added port controller to JSON config
-   (bluefox) Added `certificates` to JSON config

## 6.3.7 (2023-03-12)

-   (bluefox) Better tooltips in object browser
-   Added again possibility to hide/show of columns in object browser

## 6.3.6 (2023-01-29)

-   (bluefox) Allowed the edit of log level in the configuration tab

## 6.3.5 (2022-12-22)

-   (bluefox) Corrected reading of node.js version

## 6.3.4 (2022-12-18)

-   (bluefox) Corrected crashes in object browser

## 6.3.3 (2022-12-14)

-   (bluefox) Corrected icons in object browser

## 6.3.2 (2022-12-12)

-   (bluefox) Added `useNative` option to `sendTo` JSON Config component
-   (bluefox) Added `checkLicense` and `uuid` components to JSON Config
-   (bluefox) Corrected the news handler

## 6.2.23 (2022-10-12)

-   (Apollon77) Prepare for future js-controller versions
-   (bluefox) Corrected deletion of objects

## 6.2.22 (2022-09-14)

-   (bluefox) Corrected admin4 adapter settings

## 6.2.21 (2022-09-05)

-   (bluefox) Corrected small JSON config issue

## 6.2.20 (2022-08-29)

-   (bluefox) Corrected GUI issues

## 6.2.19 (2022-08-27)

-   (bluefox) Corrected some issues

## 6.2.18 (2022-08-24)

-   (bluefox) Corrected GUI bugs on custom settings

## 6.2.17 (2022-08-19)

-   (bluefox) Corrected GUI bug on intro tab

## 6.2.16 (2022-08-18)

-   (bluefox) Corrected many GUI issues
-   (bluefox) Added `stable` flag for repositories
-   (bluefox) Added reset button for repositories
-   (bluefox) Improved `writeFile` function for socket communication

## 6.2.14 (2022-08-06)

-   (Apollon77) Fix for OAuth2 authentication response success page

## 6.2.13 (2022-08-01)

-   (bluefox) Corrected JSON config

## 6.2.12 (2022-07-31)

-   (bluefox) Corrected the Text input field in JSON configuration

## 6.2.6 (2022-07-28)

-   (bluefox) Implemented Oauth2 workflow for adapters
-   (bluefox) Corrected encrypt/decrypt functions

## 6.2.4 (2022-07-20)

-   (bluefox) Corrected yahka settings

## 6.2.3 (2022-07-18)

-   (AlCalzone) Implemented AES-192 encryption and decryption in GUI

## 6.2.2 (2022-07-18)

-   (bluefox) Corrected JSON config table and login page

## 6.2.1 (2022-07-14)

-   (bluefox) Release 6.2

## 6.1.12 (2022-07-12)

-   (bluefox) Fixed GUI issues
-   (bluefox) Release candidate 2

## 6.1.11 (2022-07-06)

-   (bluefox) Fixed GUI issues
-   (bluefox) Release candidate 1

## 6.1.10 (2022-07-04)

-   (bluefox) Fixed issue with map

## 6.1.9 (2022-07-02)

-   (bluefox) Some GUI fixes done

## 6.1.8 (2022-07-01)

-   (bluefox) Corrected the host update instructions

## 6.1.7 (2022-06-29)

-   (bluefox) Some GUI fixes done

## 6.1.6 (2022-06-27)

-   (bluefox) Some GUI fixes done

## 6.1.4 (2022-06-23)

-   (bluefox) Added settings to define loading screen

## 6.1.1 (2022-06-22)

-   (bluefox) Corrected russian translations
-   (bluefox) Preparations for iobroker cloud

## 6.1.0 (2022-06-22)

-   (bluefox) allowed to use admin behind reverse proxy
-   (bluefox) Added new JsonConfig components: Slider, Room selector, Function selector

## 6.0.8 (2022-06-21)

-   (bluefox) Added multiple choice by `selectSendTo`
-   (bluefox) Added warning if some javascript not saved
-   (bluefox) Some GUI fixes done

## 6.0.7 (2022-06-20)

-   (bluefox) Many GUI fixes done

## 6.0.6 (2022-06-19)

-   (bluefox) Added file selector with select dialog

## 6.0.5 (2022-06-18)

-   (bluefox) Added file selector for JSON-Config
-   (bluefox) Added the experimental synchronize function (in expertMode)
-   (bluefox) Many GUI fixes done

## 6.0.4 (2022-06-13)

-   (bluefox) implemented the resize of columns in some tables

## 6.0.3 (2022-06-10)

-   (bluefox) Many GUI fixes done

## 6.0.2 (2022-06-08)

-   (bluefox) Many GUI fixes done

## 6.0.1 (2022-06-07)

-   (bluefox) Many GUI fixes done

## 6.0.0 (2022-06-03)

-   (bluefox) Breaking changes: no admin@v4(material) interface. Only react interface is possible.
-   (bluefox) Breaking changes: older browsers do not supported anymore.
-   (bluefox) Migration from material-ui to mui@v5
-   (bluefox) Many GUI fixes
-   (bluefox) Support of JSON5 for the config and custom files
-   (bluefox) Added run/stop buttons in instance settings dialog
-   (bluefox) Added support for the file change events

## 5.4.9 (2022-05-12)

-   (bluefox) Corrected charts
-   (bluefox) Corrected socket command getObjects

## 5.4.8 (2022-05-09)

-   (bluefox) Corrected some errors in Object Browser

## 5.4.7 (2022-05-09)

-   (bluefox) Reload GUI if a new admin version detected

## 5.4.6 (2022-05-09)

-   (bluefox) Corrected readLogs command
-   (bluefox) Corrected file deletion

## 5.4.3 (2022-05-06)

-   (bluefox) Used common sockets (could be buggy)
-   (bluefox) Added chips to JSON config

## 5.3.8 (2022-04-14)

-   (Apollon77) Changed the datapoint history list
-   (bluefox) Added support for swagger adapter

## 5.3.7 (2022-04-10)

-   (bluefox) Changed the chart rendering

## 5.3.6 (2022-04-03)

-   (bluefox) Corrected the host selector in "add instance" dialog
-   (bluefox) corrected display of "null" values, e.g. by time/date

## 5.3.4 (2022-03-27)

-   (Apollon77) Fix some crash cases reported by Sentry
-   (bluefox) Corrected user tab

## 5.3.3 (2022-03-19)

-   (bluefox) Implemented the object coloring depends on other states

## 5.3.2 (2022-03-18)

-   (xXBJXx) added Radio Buttons for value2table
-   (bluefox) Corrected many GUI errors

## 5.3.1 (2022-02-21)

-   (bluefox) Support of IPv6 address by links (vis, material, end so on)
-   (bluefox) Corrected errors in the base settings
-   (bluefox) Corrected error with the pre-selected language in wizard

## 5.3.0 (2022-02-09)

-   (jogibear9988) Enable http compression in webserver
-   (bluefox) Removed deprecated package "request"
-   (bluefox) Added JSONL option for base settings
-   (bluefox) Added small improvements
-   (bluefox) Added the file viewer for binary states

## 5.2.3 (2021-12-24)

-   (bluefox) Fixed error in `AutocompleteSendTo`
-   (bluefox) Fixed error in charts

## 5.2.2 (2021-12-21)

-   (bluefox) Changed the minimal required js-controller version to 3.3.22
-   (bluefox) Used web-socket library 8 (no node 10 support anymore)

## 5.2.1 (2021-11-28)

-   (bluefox) Allow in expert mode the creation of states and channels in mqtt branch

## 5.2.0 (2021-11-26)

-   (Apollon77) Fix crash cases reported via sentry
-   (bluefox) Added support for multi-repositories

## 5.1.28 (2021-11-10)

-   (bluefox) Fixed discovery function
-   (bluefox) Fixed some GUI bugs

## 5.1.25 (2021-08-15)

-   (bluefox) Corrected some errors reported via sentry and the GitHub issues

## 5.1.23 (2021-08-05)

-   (bluefox) Corrected some errors reported via sentry

## 5.1.19 (2021-07-31)

-   (bluefox) Corrected some GUI errors

## 5.1.17 (2021-07-30)

-   (bluefox) Corrected the error on the adapter's tab

## 5.1.16 (2021-07-30)

-   (bluefox) Make the appearance of buttons configurable

## 5.1.15 (2021-07-26)

-   (bluefox) Replaced the formula icon in the edit aliases dialog
-   (bluefox) Added the logic for checkbox in JsonConfig

## 5.1.14 (2021-07-23)

-   (bluefox) Corrected error with "Intro" page. Warning: All cards must be deactivated anew.

## 5.1.13 (2021-07-21)

-   (bluefox) Improved json config

## 5.1.12 (2021-07-16)

-   (bluefox) The charts were improved
-   (bluefox) Corrected the error with the jump links if more than one web instance

## 5.1.11 (2021-07-12)

-   (bluefox) Changed the filter of objects

## 5.1.10 (2021-07-09)

-   (bluefox) Corrected some GUI errors

## 5.1.9 (2021-06-09)

-   (bluefox) Corrected some GUI errors

## 5.1.8 (2021-06-06)

-   (bluefox) Improved the list of predefined icons

## 5.1.7 (2021-06-04)

-   (bluefox) Added the possibility to clear the schedule

## 5.1.6 (2021-06-02)

-   (bluefox) Improved the custom settings

## 5.1.5 (2021-05-30)

-   (bluefox) Fix edit of enumeration

## 5.1.4 (2021-05-27)

-   (bluefox) Corrected error in log

## 5.1.3 (2021-05-26)

-   (bluefox) Improved the GUI for enumerations

## 5.1.2 (2021-05-26)

-   (bluefox) Admin5: Fixed logs by the changing of host

## 5.1.1 (2021-05-25)

-   (bluefox) Admin5: Fixed the host selector
-   (bluefox) Admin5: Implemented the colored logs

## 5.1.0 (2021-05-24)

-   (bluefox) Admin5: Fixed update of objects
-   (bluefox) Admin5: React UI is by default enabled

## 5.0.32 (2021-05-23)

-   (bluefox) Admin5: Support of ANSI codes in log

## 5.0.31 (2021-05-21)

-   (bluefox) Admin5: Improved the enumerations

## 5.0.30 (2021-05-21)

-   (bluefox) Admin5: Fixed update of objects

## 5.0.29 (2021-05-19)

-   (bluefox) Admin5: Fixed reorder of the items in menu

## 5.0.28 (2021-05-18)

-   (bluefox) Admin5: GUI fixes

## 5.0.27 (2021-05-17)

-   (bluefox) Admin5: GUI fixes

## 5.0.26 (2021-05-16)

-   (bluefox) Admin5: GUI fixes

## 5.0.25 (2021-05-15)

-   (bluefox) Admin5: GUI fixes

## 5.0.24 (2021-05-14)

-   (bluefox) Admin5: GUI fixes

## 5.0.22 (2021-05-12)

-   (bluefox) Admin5: Fixed some bugs

## 5.0.21 (2021-05-11)

-   (bluefox) Admin5: Fixed many bugs

## 5.0.20 (2021-05-10)

-   (bluefox) Admin5: Fixed many bugs

## 5.0.19 (2021-05-09)

-   (bluefox) Admin5: Fixed many bugs

## 5.0.18 (2021-05-07)

-   (bluefox) Admin5: Fixed many bugs

## 5.0.17 (2021-05-06)

-   (bluefox) Admin5: Fixed many bugs

## 5.0.16 (2021-05-05)

-   (bluefox) Admin5: Fixed many bugs

## 5.0.15 (2021-05-05)

-   (bluefox) optimized the loading process

## 5.0.14 (2021-05-03)

-   (bluefox) Admin5: Fixed many bugs

## 5.0.13 (2021-05-02)

-   (bluefox) Admin5: Fixed many bugs

## 5.0.12 (2021-05-01)

-   (bluefox) Admin5: Fixed many bugs

## 5.0.11 (2021-04-29)

-   (bluefox) Admin5: users management implemented

## 5.0.10 (2021-04-27)

-   (bluefox) Admin5: Implemented the language filter and selector for rating with comments

## 5.0.9 (2021-04-27)

-   (bluefox) Admin5: Fixed many bugs

## 5.0.8 (2021-04-24)

-   (bluefox) Admin5: Implemented rating with comments

## 5.0.7 (2021-04-23)

-   (bluefox) Admin5: Fixed many bugs

## 5.0.6 (2021-04-20)

-   (bluefox) Admin5: Fixed many bugs

## 5.0.5 (2021-04-20)

-   (bluefox) Admin5: Fixed many bugs

## 5.0.4 (2021-04-18)

-   (bluefox) Admin5: Fixed many bugs

## 5.0.3 (2021-04-17)

-   (bluefox) Admin5: Many new features implemented

## 5.0.2 (2020-12-26)

-   (bluefox) Merged the changes from admin4

## 5.0.0 (2020-09_23)

-   (bluefox) The tile view implemented for the file browser

## 4.2.1 (2021-01-12)

-   (Apollon77) Also allow pre-prelease versions for dependency checks

## 4.2.0 (2021-01-08)

-   (bluefox) Support of new Let's Encrypt (only with js-controller 3.2.x)

## 4.1.13 (2021-01-08)

-   (bluefox) Support of new Let's Encrypt (only with js-controller 3.2.x)

## 4.1.12 (2020-12-12)

-   (bluefox) Corrected the error with empty names in enums

## 4.1.11 (2020-11-22)

-   (theimo1221) Prevent Duplicate Event Handling on Dropdown Checkboxes
-   (paul53) fixed Objects dialog

## 4.1.10 (2020-10-08)

-   (bluefox) Corrected the icons of the custom tabs.

## 4.1.8 (2020-09-03)

-   (bluefox) Fixed editing of the objects with % sign in the ID.

## 4.1.13 (2021-01-08)

-   (bluefox) Support of new Let's Encrypt (only with js-controller 3.2.x)

## 4.1.12 (2020-12-12)

-   (bluefox) Corrected the error with empty names in enums

## 4.1.11 (2020-11-22)

-   (theimo1221) Prevent Duplicate Event Handling on Dropdown Checkboxes
-   (paul53) fixed Objects dialog

## 4.1.10 (2020-10-08)

-   (bluefox) Corrected the icons of the custom tabs.

## 4.1.8 (2020-09-03)

-   (bluefox) Fixed editing of the objects with % sign in the ID.

## 4.1.6 (2020-07-26)

-   (Apollon77) Increased the socket ping Interval and Timeout to maybe prevent the too fast reconnect attempts.

## 4.1.5 (2020-07-26)

-   (ldittmar) Add option to check for active/inactive instances and uuid-hash
-   (Apollon77) prevent Sentry crash IOBROKER-ADMIN-Z

## 4.1.3 (2020-07-25)

-   (bluefox) Added binary state read and write
-   (bluefox) small fixes

## 4.1.1 (2020-04-25)

-   (bluefox) Started the development of GUI based on React (only for developers)

## 4.0.10 (2020-05-14)

-   (bluefox/Apollon77) Caught the web server errors
-   (Apollon77) Prepare for js-controller 3.0 release

## 4.0.9 (2020-04-19)

-   (Apollon77) Fix password encryption logics and make compatible to js-controller 3.x again

## 4.0.8 (2020-04-18)

-   (bluefox) The attempt to process error by the gz log show.
-   (bluefox) Implement new automatic encryption/decryption for js-controller 3.0
-   (bluefox) add Sentry for error reporting with js-controller 3.0

## 4.0.5 (2020-02-23)

-   (Apollon77) Workaround for socket.io bug #3555 added to make sure always the correct client files are delivered
-   (Apollon77) remove socket.io-client dep again because we lookup via socket.io lib
-   (klein0r) Added a warning message to Custom/GitHub installs (thanky @ldittmar81 for translations)

## 4.0.4 (2020-02-19)

-   (Apollon77) Fix socket.io-client dependency

## 4.0.3 (2020-02-19)

-   (bluefox) Encrypted configuration was corrected.

## 4.0.2 (2020-02-12)

-   (Apollon77) Downgrade semver to 6.3 to stay compatible with nodejs 8

## 4.0.1 (2020-02-07)

-   (bluefox) Fixed the loading of some adapter configurations

## 4.0.0 (2020-01-15)

-   (Apollon77) upgrade all dependencies, especially socketio to current version! This might break ipad 1/2 devices

### 3.7.9 (2020-01-28)

-   (bluefox) The log downloading was fixed

### 3.7.8 (2020-01-26)

-   (bluefox) The disabling of custom settings was corrected

### 3.7.5 (2019-12-29)

-   (bluefox) Added the filter of the running instances
-   (bluefox) The incompatible adapters will be hidden

### 3.7.1 (2019-11-20)

-   (bluefox) Easy admin configuration was implemented

### 3.6.12 (2019-11-04)

-   (ldittmar) Add repo check to popup messages
-   (ldittmar) Update Controller-Update info page
-   (Apollon77) update deps

### 3.6.11 (2019-10-16)

-   (bluefox) Fixed login of non-admin user

### 3.6.10 (2019-10-11)

-   (ldittmar) Add NPM version and OS check to popup messages
-   (bluefox) Log paths were sanitized
-   (bluefox) NPM packages were updated

### 3.6.7 (2019-09-24)

-   (ldittmar) Add Node.JS version check to popup messages

### 3.6.6 (2019-09-18)

-   (SchumyHao) Update Chinese translation
-   (tmikulski) Update translations.json

### 3.6.5 (2019-09-02)

-   (ldittmar) Fix anoying popups from info adapter

### 3.6.4 (2019-06-03)

-   (bluefox) Update nodejs recommendation message and check to recommend nodejs 10

### 3.6.3 (2019-06-02)

-   (bluefox) Added deleteFile internal function (required for lovelace)
-   (bluefox) Added yaml editor (required for lovelace)
-   (bluefox) try to fix auto-fill option
-   (dobis) Update italian translations

### 3.6.2 (2019-05-05)

-   (bluefox) Added onSave handler for custom dialogs

### 3.6.1 (2019-04-18)

-   (ldittmar) Better integration for ioBroker.info (1.3.7)
-   (ldittmar) Update Gulp to v4
-   (ldittmar) Update materialize-css to v 1.0.0

### 3.6.0 (2018-11-08)

-   (foxriver76) New update states added in info channel
-   (foxriver76) Take respect to async when creating info states
-   (SchumyHao) Added chinese translations

### 3.5.10 (2018-09-22)

-   (bluefox) Disable too many debug outputs

### 3.5.9 (2018-09-12)

-   (bluefox) The log output problem was fixed

### 3.5.8 (2018-09-03)

-   (bluefox) Google map was replaces with "open street map"

### 3.5.7 (2018-08-30)

-   (bluefox) Edit of the table entries in configuration dialog was corrected.

### 3.5.6 (2018-08-22)

-   (bluefox) Import and export of the instance configuration was implemented.

### 3.5.5 (2018-08-21)

-   (bluefox) Fix upload of files

### 3.5.3 (2018-08-18)

-   (bluefox) Dropdown was fixed on touch devices
-   (bluefox) Speedup build of instances

### 3.5.1 (2018-08-11)

-   (bluefox) Error in custom settings was fixed

### 3.5.0 (2018-08-03)

-   (bluefox) Editing of enums was changed
-   (bluefox) Logo was updated
-   (bluefox) The function icons were added

### 3.4.9 (2018-07-17)

-   (bluefox) Support of the custom login screen background
-   (bluefox) show tooltip about refresh on instances page
-   (bluefox) Destroy tabs after they left

### 3.4.8 (2018-07-17)

-   (bluefox) fixed error with add new enum
-   (bluefox) try to fix error with custom settings
-   (bluefox) place all titles at the top in the config
-   (bluefox) add expert mode to common
-   (bluefox) allow edit of enum's names in many languages

### 3.4.7 (2018-06-25)

-   (bluefox) add getInterfaces function
-   (bluefox) save scroll position for some tables
-   (bluefox) add info about "filtered out"

### 3.4.6 (2018-06-18)

-   (bluefox) Minor GUI fixes

### 3.4.5 (2018-06-12)

-   (bluefox) Minor GUI fixes

### 3.4.4 (2018-06-04)

-   (bluefox) add touch support for draggable and droppable
-   (bluefox) edit raw value and not escaped in selectID.js
-   (bluefox) allow edit of empty names in selectID.less
-   (bluefox) add change with ack=true to selectID
-   (bluefox) fixed select for admin3 in configuration dialog
-   (bluefox) add autocomplete for configs
-   (bluefox) fixed enums

### 3.4.3 (2018-05-13)

-   (bluefox) The button in selectID was fixed
-   (bluefox) disk info was added
-   (bluefox) The filter in table mode on adapter tab was showed
-   (bluefox) memAvailable for RAM monitoring is used
-   (bluefox) fixed select problem in config dialog
-   (bluefox) added the asking about unsaved scripts

### 3.4.2 (2018-05-04)

-   (BuZZy1337) fixed wrong height calculation in select id dialog

### 3.4.1 (2018-05-03)

-   (bluefox) fixed wait popup
-   (bluefox) fixed button name in config dialog
-   (BuZZy1337) escape html from log entries
-   (bluefox) fixed objects counter
-   (BuZZy1337) show current Tab in Page-Title
-   (BuZZy1337) escape HTML Tags from selectID.js
-   (bluefox) GUI bugfixes
-   (BuZZy1337) Fix: Unable to scroll trough Dropdown on Touchscreens
-   (BuZZy1337) Enhancement: Show current Tab in Pagetitle

### 3.4.0 (2018-04-23)

-   (bluefox) show error about not activated admin for cloud
-   (bluefox) handle mutlilanguage names
-   (bluefox) show number of objects
-   (BuZZy1337) always addChips when input blurs
-   (bluefox) fixed select ID dialog for old styles
-   (bluefox) add states view for object tab

### 3.3.9 (2018-04-12)

-   (bluefox) The user and groups deletion was corrected
-   (bluefox) Force using of socket.io 2.1.0

### 3.3.8 (2018-04-10)

-   (bluefox) Hosts selection is improved

### 3.3.7 (2018-04-10)

-   (bluefox) small UI corrections

### 3.3.5 (2018-03-25)

-   (bondrogeen) info for server redesigned
-   (bondrogeen) hosts list redesigned
-   (bluefox) small UI corrections

### 3.3.4 (2018-03-17)

-   (bluefox) small UI corrections

### 3.3.3 (2018-03-15)

-   (bluefox) small UI corrections

### 3.3.1 (2018-03-11)

-   (bluefox) Corrections for scenes
-   (bluefox) move from socket.io 2.0.4 to 1.5.1 because of bug
-   (bluefox) small fix for hosts

### 3.3.0 (2018-03-10)

-   (bluefox) Overview page was added
-   (bluefox) Many bugs were fixed

### 3.2.4 (2018-03-04)

-   (bluefox) Adjust layout on mobile devices

### 3.2.1 (2018-03-03)

-   (bluefox) Many UI fixes

### 3.2.0 (2018-02-09)

-   (bluefox) The select ID dialog was fixed

### 3.1.12 (2018-02-05)

-   (bondrogeen) Configuration dialog updated
-   (bondrogeen) Open menu button is fixed

### 3.1.11 (2018-02-04)

-   (bluefox) Connection LED fixed

### 3.1.10 (2018-02-02)

-   (bluefox) update material CSS
-   (bluefox) fixed permission error
-   (bluefox) fixed filter of adapters

### 3.1.7 (2018-01-31)

-   (bluefox) Fixing the role selection
-   (bluefox) It runs even in IE10

### 3.1.6 (2018-01-30)

-   (bluefox) Fixes for Firefox and MS-EDGE

### 3.1.2 (2018-01-25)

-   (bluefox) GUI corrections

### 3.0.12 (2018-01-19)

-   (bluefox) Old configuration dialogs fixed
-   (bluefox) convert strings to booleans by object edit
-   (DeepCoreSystem) Updates in english, german and french translations
-   (bluefox) buttons layout fixed
-   (bluefox) event fixes

### 3.0.11 (2018-01-11)

-   (DeepCoreSystem) French update
-   (bluefox) fixed error with empty ID
-   (bluefox) add sort by "recently updated"
-   (ldittmar) add readme and issues viewer

### 3.0.10 (2018-01-06)

-   (bluefox) Update indication
-   (ldittmar) Use jQuery3
-   (AlCalzone) German translations

### 3.0.7 (2018-01-01)

-   (soef) update instances, objects and other lists
-   (bluefox) rewrite interface with materialize

### 2.0.11 (2017-10-23)

-   (bluefox) Configurable event update disable threshold

### 2.0.10 (2017-10-22)

-   (soef) added use of delete-key in the objects view

### 2.0.8 (2017-10-12)

-   (soef) fixed quickEdit: number with boolean value

### 2.0.7 (2017-10-11)

-   (soef) Sort option added to object view

### 2.0.5 (2017-10-06)

-   (bluefox) Show the history charts if the web server has the https option on too

### 2.0.3 (2017-08-13)

-   (bluefox) Fix user access rights for sendToHost

### 2.0.2 (2017-08-12)

-   (bluefox) Add the editing of the default access rights

### 2.0.1 (2017-08-07)

-   (bluefox) Allow access via iobroker.pro
-   (bluefox) Add node.js version recommendation

### 1.8.3 (2017-07-24)

-   (bluefox) allow access on tmp directory

### 1.8.0 (2017-06-02)

-   (bluefox) split into modules

### 1.7.6 (2017-06-01)

-   (bluefox) Fix edit of the enum name

### 1.7.5 (2017-05-20)

-   (bluefox) catch error if translated object is not text
-   (bluefox) update selectID.js
-   (bluefox) do not open configuration dialog for instances with no config
-   (Steiger04) select multiple auch bei data-name="[eigner-name]"

### 1.7.3 (2017-03-25)

-   (bluefox) fixed license dialog
-   (bluefox) change color of tooltip text
-   (ykuendig) update german translation
-   (bluefox) add docs

### 1.7.2 (2017-03-15)

-   (bluefox) add statistics selector for no-city
-   (bluefox) support of discovery by first start

### 1.7.1 (2017-03-11)

-   (apollon77) fixed save button functionality
-   (ykuendig) Update german translations
-   (bluefox) patch repositories to support stable

### 1.7.0 (2017-03-08)

-   (bluefox) fixed log
-   (bluefox) show jQuery button for role button
-   (apollon77) update testing setup.js
-   (bluefox) fixed wetty loading
-   (bluefox) fixed add/delete tabs
-   (bluefox) implement hints for configuration dialog
-   (bluefox) redirect if IP address changes
-   (bluefox) add tooltip instruction
-   (bluefox) wizard support
-   (bluefox) fixed acl error
-   (bluefox) fixed license agree button

### 1.6.12 (2017-01-31)

-   (bluefox) Show message rates for adapters

### 1.6.11 (2017-01-21)

-   (bluefox) Support of web extensions
-   (bluefox) Fix error in expert mode on adapter tab

### 1.6.9 (2016-12-19)

-   (bluefox) Fix problem with the enums editing

### 1.6.8 (2016-11-26)

-   (bluefox) Fix problem with install of instances

### 1.6.7 (2016-11-12)

-   (bluefox) expert mode in adapters: allow install of js-controller from git, allow install specific adapter version
-   (bluefox) fixed confirm dialog

### 1.6.6 (2016-11-06)

-   (bluefox) update jQuery UI version
-   (bluefox) show update hint for controller

### 1.6.5 (2016-10-31)

-   (bluefox) update selectID.js
-   (bluefox) better log messages in GUI
-   (bluefox) remove js-controller from github install

### 1.6.4 (2016-10-14)

-   (bluefox) Changes for JS adapter

### 1.6.3 (2016-09-21)

-   (bluefox) fixed upload of custom installations

### 1.6.2 (2016-09-12)

-   (bluefox) fixed hosts leds
-   (bluefox) fixed error in system settings
-   (bluefox) small fixes
-   (bluefox) add "upgrade all" button (experimental)

### 1.6.1 (2016-09-03)

-   (bluefox) change hosts tab

### 1.6.0 (2016-08-30)

-   (bluefox) new letsencrypt concept

### 1.5.3 (2016-08-27)

-   (bluefox) Debug outputs for letsencrypt

### 1.5.2 (2016-08-27)

-   (bluefox) used pure letsencrypt module

### 1.5.1 (2016-08-22)

-   (bluefox) fixed error in instances table

### 1.5.0 (2016-08-19)

-   (bluefox) added support of Let's Encrypt

### 1.4.1 (2016-07-30)

-   (bluefox) support of multiple WEB instances
-   (bluefox) fixed weekdays for cron

### 1.4.0 (2016-07-27)

-   (bluefox) implement settings for autorestart
-   (bluefox) do not allow editing group instances for javascript

### 1.3.0 (2016-07-18)

-   (bluefox) fixed error with early logout
-   (bluefox) update passport.socketio
-   (bluefox) disable update button if version is incompatible

### 1.2.7 (2016-07-11)

-   (bluefox) support of chained certificates as drag&drop

### 1.2.6 (2016-07-06)

-   (bluefox) support of chained certificates

### 1.2.5 (2016-07-05)

-   (bluefox) install from github

### 1.2.4 (2016-06-25)

-   (bluefox) change color of log entries
-   (bluefox) add icon to logout button
-   (bluefox) hide reload by WWW only adapters

### 1.2.3 (2016-06-05)

-   (bluefox) fixed memory displaying

### 1.2.2 (2016-05-31)

-   (bluefox) fixed memory displaying if adapter does not run

### 1.2.1 (2016-05-28)

-   (bluefox) highlight changes of states
-   (bluefox) show number of processes and free memory in %

### 1.2.0 (2016-05-28)

-   (bluefox) show RAM utilization
-   (bluefox) show change log in admin tab

### 1.1.1 (2016-05-17)

-   (bluefox) fixed set of states in States-Tab
-   (bluefox) show history data from adapter and not from updates
-   (bluefox) change default chart to flot
-   (bluefox) fixed error if host has no IP address
-   (bluefox) show on the bottom only adapters without config and without links
-   (bluefox) fixed filter in adapters if upper case
-   (bluefox) change file open from selectID Dialog

### 1.1.0 (2016-04-30)

-   (bluefox) change seconds to milliseconds by ts and lc

### 1.0.3 (2016-04-30)

-   (bluefox) fixed write of state in the objects tab

### 1.0.2 (2016-04-07)

-   (bluefox) show npm errors of version

### 1.0.1 (2016-03-22)

-   (bluefox) show web link button

### 1.0.0 (2016-03-15)

-   (bluefox) adapter is good enough to be released
-   (bluefox) fixed LEDs
-   (bluefox) disable double-click in Objects

### 0.8.7 (2016-03-15)

-   (bluefox) fixed LED status

### 0.8.6 (2016-03-10)

-   (bluefox) show quality

### 0.8.5 (2016-03-09)

-   (bluefox) return javascript.x to non-experts view
-   (bluefox) show quality of states
-   (bluefox) hide experts tabs by new installations
-   (installator / vtec83) russian translations

### 0.8.4 (2016-03-08)

-   (bluefox) remove script.js.\* from non-expert-view
-   (bluefox) fixed selectId for javascript tab

### 0.8.3 (2016-02-29)

-   (bluefox) fixed delete of objects tree

### 0.8.2 (2016-02-29)

-   (bluefox) disable start button if in process

### 0.8.1 (2016-02-27)

-   (bluefox) expert mode
-   (bluefox) new instances page
-   (bluefox) edit objects directly on the page and not in the dialog

### 0.8.0 (2016-02-18)

-   (bluefox) move enums into own file
-   (bluefox) modify selectID.js to support new javascript layout
-   (bluefox) add new variables: admin.x.info.updatesNumber and admin.x.info.updatesList to show available updates

### 0.7.5 (2016-02-11)

-   (bluefox) support of text2command
-   (bluefox) support of noConfig flag
-   (bluefox) fixed tabs
-   (bluefox) add support of adminTab.ignoreConfigUpdate

### 0.7.4 (2016-01-28)

-   (bluefox) pause button for logs and events

### 0.7.3 (2016-01-21)

-   (bluefox) fixed groups dialog
-   (bluefox) allow set max memory limit for adapters

### 0.7.2 (2015-12-18)

-   (bluefox) translate "clear"-event button

### 0.7.1 (2015-12-14)

-   (husky-koglhof) added support for up-/download of objecttrees
-   (bluefox) disable chart if dialog closed.
-   (bluefox) store selected history type in history dialog
-   (bluefox) fixed selectId dialog
-   (bluefox) fixed graph
-   (bluefox) add title to index.html
-   (bluefox) change theme
-   (bluefox) fixed buttons

### 0.7.0 (2015-11-15)

-   (bluefox) support of multi history

### 0.6.6 (2015-11-02)

-   (bluefox) add support of certificates (-----BEGIN PRIVATE KEY-----)

### 0.6.5 (2015-10-31)

-   (bluefox) maginfy icon by mouseover

### 0.6.4 (2015-10-27)

-   (bluefox) fixed write of enums
-   (bluefox) fixed buttons in instance tab

### 0.6.3 (2015-10-22)

-   (bluefox) fixed delete of adapter

### 0.6.2 (2015-10-18)

-   (bluefox) add confirmation by instance deletion

### 0.6.1 (2015-10-12)

-   (bluefox) fixed columns resizing in adapters

### 0.6.0 (2015-10-07)

-   (bluefox) enable table resizing
-   (bluefox) enable auto update of repositories
-   (bluefox) implement certificate upload per drug and drop and file selector

### 0.5.13 (2015-09-26)

-   (bluefox) add to ace editor the javascript option

### 0.5.12 (2015-09-26)

-   (bluefox) update ace aditor for json

### 0.5.11 (2015-09-15)

-   (bluefox) create state of object after attributes editing
-   (bluefox) remove common.type=='enum'. It must be a number
-   (bluefox) show "level.time" as Time
-   (bluefox) fixed: Reiter Objekte: "common.type" verschwindet / Name wird verkurzt
-   (bluefox) fixed Multistate-Attribute
-   (homoran) Update adminAdapters.js

### 0.5.10 (2015-09-13)

-   (bluefox) change "add new object" behaviour
-   (bluefox) add "install from custom URL" button (required new js-controller >= 0.7.12)
-   (bluefox) add service.png
-   (bluefox) show hostst in green if updates available

### 0.5.9 (2015-08-26)

-   (bluefox) add button "create object"
-   (bluefox) Ubersetzungen
-   (bluefox) add service group (for terminal)

### 0.5.8 (2015-08-18)

-   (bluefox) update select ID dialog
-   (bluefox) copy to clipboard functionality

### 0.5.7 (2015-08-11)

-   (bluefox) try to fix log columns
-   (bluefox) show boolean in States as enumerations.
-   (bluefox) implement upload indicator
-   (bluefox) update packages

### 0.5.6 (2015-08-05)

-   (bluefox) fixed translate.js
-   (bluefox) support of multilanguage for tabs
-   (bluefox) improve selectID.js
-   (bluefox) store settings of selectId dialog

### 0.5.5 (2015-07-29)

-   (bluefox) update packages

### 0.5.4 (2015-07-01)

-   (bluefox) fixed error in "create new group"

### 0.5.3 (2015-06-29)

-   (bluefox) enable select objects in javascript

### 0.5.2 (2015-06-29)

-   (bluefox) fixed delete objects
-   (bluefox) fixed vis group

### 0.5.1 (2015-06-28)

-   (bluefox) support of permissions
-   (bluefox) confirm deleting of scripts
-   (bluefox) fixed license agreement for adapters
-   (SmilingJack) fixed scroll by adapter config
-   (bluefox) support of https link in instances
-   (bluefox) fixed buttons after sort in jqGrid table
-   (siedi)implement multiselect for selectID tree
-   (bluefox) better edit object in raw mode.
-   (bluefox) adjustable tabs

### 0.5.0 (2015-06-12)

-   (bluefox) support of permissions

### 0.4.8 (2015-05-17)

-   (bluefox) fixed buttons after sort in jqGrid table

### 0.4.7 (2015-05-13)

-   (bluefox) fixed license agreement for adapters
-   (SmilingJack) fixed scroll by adapter config

### 0.4.6 (2015-05-01)

-   (bluefox) confirm deleting of scripts

### 0.4.5 (2015-04-24)

-   (SmilingJack) update jquery ui to 1.11.4
-   (bluefox) remove unused libs
-   (bluefox) set missing categories

### 0.4.4 (2015-04-19)

-   (bluefox) fixed error with hm-rega instance

### 0.4.3 (2015-04-19)

-   (bluefox) fixed error with select ID dialog in edit script
-   (bluefox) fixed group of installed adapter
-   (bluefox) show statistics over installed adapters
-   (bluefox) add "agree with statistics" checkbox

### 0.4.2 (2015-04-17)

-   (bluefox) workaround for license text

### 0.4.1 (2015-04-17)

-   (bluefox) fixed click on buttons on adapter tab

### 0.4.0 (2015-04-16)

-   (bluefox) used tree for adapters
-   (bluefox) implement license agreement for adapters

### 0.3.27 (2015-04-14)

-   (bluefox) save size of script editor dialog
-   (bluefox) fixed errors with table editor in adapter configuration
-   (bluefox) update npm modules

### 0.3.26 (2015-03-27)

-   (bluefox) change save function for adapter settings
-   (bluefox) fixed show states in object tab

### 0.3.23 (2015-03-22)

-   (bluefox) fixed error with show values in objects TAB
-   (bluefox) move objects tab code into adminObjects.js

### 0.3.22 (2015-03-20)

-   (bluefox) move states to extra file
-   (bluefox) speed up rendering of states
-   (bluefox) store some filter settings (not all yet)
-   (bluefox) support of width and height settings for configuration dialog of adapter instance
-   (bluefox) enable read and upload of files (for sayit)

### 0.3.21 (2015-03-08)

-   (bluefox) fixed filter in log

### 0.3.20 (2015-03-07)

-   (bluefox) support of uncolored log messages
-   (bluefox) place logs in own file

### 0.3.19 (2015-03-04)

-   (bluefox) fixed some errors with restart

### 0.3.18 (2015-02-22)

-   (bluefox) fixed error with delete button for adapters

### 0.3.17 (2015-02-22)

-   (bluefox) fixed error with refresh button for adapters (again)

### 0.3.16 (2015-02-21)

-   (bluefox) fixed error with refresh button for adapters

### 0.3.15 (2015-01-26)

-   (bluefox) extend table editor in adapter settings
-   (bluefox) fixed error in instances.

### 0.3.14 (2015-01-26)

-   (bluefox) fixed error with adapter instances with more modes (again)

### 0.3.13 (2015-01-21)

-   (bluefox) add selection of certificates to settings of admin
-   (bluefox) make showMessage dialog

### 0.3.12 (2015-01-20)

-   (bluefox) add selection of certificates to settings of admin
-   (bluefox) make showMessage dialog

### 0.3.11 (2015-01-16)

-   (bluefox) fixed npm

### 0.3.10 (2015-01-14)

-   (bluefox) fixed error with adapter instances with more modes

### 0.3.9 (2015-01-10)

-   (bluefox) support of multiple hosts if one host is down.

### 0.3.8 (2015-01-08)

-   (bluefox) fixed errors with states update if filtered. Resize command putput window.

### 0.3.7 (2015-01-07)

-   (bluefox) fixed errors with history state update.

### 0.3.6 (2015-01-07)

-   (bluefox) group edit of history settings. Move history settings from states to objects.

### 0.3.5 (2015-01-06)

-   (bluefox) add events filter. Fix error with alive and connected status.

### 0.3.4 (2015-01-04)

-   (bluefox) fixed error with update adapters with "-" in name, like hm-rpc or hm-rega

### 0.3.3 (2015-01-03)

-   (bluefox) fixed error if states without object

### 0.3.2 (2015-01-02)

-   (bluefox) fixed error if states without object

### 0.3.1 (2015-01-02)

-   (bluefox) Support of npm install

### 0.3.0 (2014-12-25)

-   (bluefox) Support of debounce interval for history

### 0.2.9 (2014-12-20)

-   (bluefox) fixed filter of IDs in objects

### 0.2.8 (2014-12-20)

-   (bluefox) support of controller restart

### 0.2.7 (2014-12-19)

-   (bluefox) fixed time in log (web)
-   (bluefox) replace enum edit with tree

### 0.2.6 (2014-12-16)

-   (bluefox) replace jqGrid with fancytree by objects

### 0.2.5 (2014-12-07)

-   (bluefox) fixed object tree (some nodes was hidden)

### 0.2.4 (2014-12-05)

-   (bluefox) preload last 200 lines from iobroker.log

### 0.2.3 (2014-12-04)

-   (bluefox) install adapter with npm

### 0.2.2 (2014-11-29)

-   (bluefox) Set language settings after license confirmed
-   (bluefox) try to use npm installer for this adapter

### 0.2.1 (2014-11-26)

-   (bluefox) Charts in history dialog
-   (bluefox) filter states by history
-   (bluefox) show only 500 events

### 0.2.0 (2014-11-20)

-   (bluefox) support of no-"io." schema
-   (bluefox) better enum editing
-   (bluefox) update of object tree online

### 0.1.9 (2014-11-15)

-   (bluefox) fixed scripts editor

### 0.1.8 (2014-11-10)

-   (bluefox) fixed problem if js-controller does not hav the most actual version

### 0.1.7 (2014-11-09)

-   (bluefox) add log pane

### 0.1.6 (2014-11-07)

-   (bluefox) fixed edit list in configuration

### 0.1.5 (2014-11-03)

-   (bluefox) support of tables in edit configuration

### 0.1.4 (2014-11-01)

-   (bluefox) update history dialog live (add new values on the fly to history table)

### 0.1.3 (2014-11-01)

-   (bluefox) add link to web service of adapter instance

### 0.1.2 (2014-11-01)

-   (bluefox) add functions to edit lists in adapter config

### 0.1.1 (2014-10-30)

-   (bluefox) support of sendToHost command for adapter config.

### 0.1.0 (2014-10-29)

-   (bluefox) update states if some adapter added or deleted. Update states if history enabled or disabled.

### 0.0.19 (2014-10-24)

-   (bluefox) fixed error with repository edition

### 0.0.18 (2014-10-20)

-   (bluefox) fixed error with "up to date"

### 0.0.17 (2014-10-19)

-   (bluefox) fixed delete of adapter

### 0.0.16 (2014-10-19)

-   (bluefox) support of a certificate list

### 0.0.15 (2014-10-09)

-   (bluefox) make possible availableModes for adapter
-   (bluefox) add auto changelog
-   (bluefox) improve Grunt
-   (bluefox) by default enabled.

### 0.0.14

-   (bluefox) add repositories editor

### 0.0.13

-   (hobbyquaker) gridAdapter style
-   (hobbyquaker) moved system settings to dialog

### 0.0.12

-   (bluefox) new concept of updates/upgrades

### 0.0.11

-   (hobbyquaker) bugfix - slashes in IDs
-   (hobbyquaker) bugfix - gridHistory

### 0.0.10

-   (hobbyquaker) more options in dialogHistory
-   (hobbyquaker) add enums
-   (hobbyquaker) hide not-implemented buttons (add/del object f.e.)
-   (hobbyquaker) prepared tab log
-   (hobbyquaker) gridAdapters: colors for release state (red = planned, orange = alpha, yellow = beta, green = stable)

### 0.0.9

-   (hobbyquaker) history

### 0.0.8

-   (hobbyquaker) added column "parent name" to gridStates

### 0.0.7

-   (hobbyquaker) prepared enum members
-   (hobbyquaker) hide logout button if auth disabled
-   (hobbyquaker) refactoring
-   (hobbyquaker) fixes

### 0.0.5

-   (hobbyquaker) show an available version, show update button if not up-to-date
-   (hobbyquaker) minor fixes
