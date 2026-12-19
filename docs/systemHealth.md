# System status in ioBroker Admin

The admin adapter checks all hosts of the system, also when no browser is open: every 10 seconds the states of the hosts and instances, every minute the instances, adapters and hosts and the system notifications of the hosts, and every hour, by default, the deep check of the page "System health" (see below). It writes the result to the states `admin.<n>.health.*` and reports new errors as an ioBroker notification (see "In the admin adapter").

In the browser, the cat is called Mio. The menu item "Health" shows how many problems the admin adapter found and opens the page "System health". Mio pops up with the first problem on the pages of Admin, except on the page "System health" itself, and sits on the overview when all is well. What the deep check finds counts on the menu item, but does not pop up. The pop-ups and the number are switched on by default. They can be turned off in this browser, the pop-ups also on their own while the number on the menu item stays, and the idle cat on the overview hidden, in "Settings" on the page "System health".

Now and then Mio walks along the lower edge of the window across Admin: the first time 20 to 40 seconds after Admin was opened, then every 5 to 10 minutes. He sits down somewhere in the middle and says how many problems wait under "Health" (the number on the menu item), else the score of the last check on the page "System health" if it is below 95 and at most 7 days old, else that all is quiet. A click on his speech bubble opens the page; the bubble stays while the pointer is on it. He does not walk while a pop-up is shown, on the overview while he sits there, on the page "System health", in a dialog, in a browser tab in the background, or when the system asks for reduced motion. The walks can be switched off in "Settings".

The admin adapter reads with its own rights and never acknowledges notifications. The browser changes objects only when the user allows a repair (see below), with the rights of the user. What Mio checks, and what is not reported, applies to the whole system and to all users; only administrators (members of `system.group.administrator`) may change it. The other users see the same report, without the buttons that change it. What only concerns the user stays in the browser, per user: the pop-ups and the number on the menu item, the idle cat, the walks and the findings muted for 24 hours.

- Muting a finding for 24 hours applies to that finding in this browser only. It no longer pops up, but still counts on the menu item and is listed on the page.
- "Don't report again" is offered to administrators for the findings of an instance, e.g. an adapter whose device is switched off for good. The finding no longer pops up and no longer counts on the menu item, for all users, until it is reported again on the page ("Not reported"). Other findings of the same instance are still reported: ignoring a lost device connection does not hide a stopped process.
- Closing the pop-up hides it for the current visit while the issue persists.
- Petting the cat only plays an animation.

## Checks

- A host reporting `alive = false` takes priority over all its instance readings and notifications. Each host is checked with its own instances, and each finding names its host.
- The system notifications of js-controller on the host (scope `system`, e.g. `diskSpaceIssues`, `memIssues`, `restartLoop`) are shown as findings. js-controller checks the disk itself, so the system status does not check it a second time. A notification with the severity `alert` is an error and pops up. One with `notify`, e.g. OS updates, only informs: it is listed in the report but neither pops up nor counts. The button "Notifications" opens the dialog of that host, where they can be acknowledged. The admin adapter asks only hosts that are alive, and does not report these notifications a second time as its own. The other scopes are counted by the bell of the app bar.
- An enabled instance with a mode unsupported by its adapter gets a configuration error showing both modes. Process checks are skipped for that instance. Explicitly supported modes and metadata from a different adapter version do not trigger this error.
- Enabled daemons are checked for a stopped process, a lost controller connection and a disconnected device or service. Web extensions running inside another process are excluded.
- Only explicit false values trigger instance alerts, after 30 seconds from the last change. Missing required readings mark the check incomplete. The optional `info.connection` indicator can be absent.
- Right after a start of the host, its instances start one after another. For at least 2 minutes after the start, and until no instance has started for 1 minute (at most 10 minutes), Mio reports no instance that is not running, and the page "System health" does not report devices that are not reachable. The page tells until when Mio waits. The start is when `system.host.<name>.alive` became true, or what `system.host.<name>.uptime` tells, whichever is later: a host that restarts quickly may stay alive. Wrong instance modes are reported at once.
- The Instances action opens `#tab-instances/instance/hue.0` for example, bypassing saved filters without changing them. The Hosts action opens the hosts tab.

## Health page

The menu item "Health" (`#tab-health`) opens the page "System health" with Mio, a score from 0 to 100 and the findings by area: operation, configuration, devices, security, backup and tidiness. Besides the findings of the pop-up it shows those of the deep check of the admin adapter. The page asks for a new deep check when it opens and the last one is older than 5 minutes, on "Check again" and after a repair:

| Finding                                                                                                                                                                  | Area          | Mio repairs it                                            |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------- | --------------------------------------------------------- |
| Instance with a mode its adapter does not support                                                                                                                        | Operation     | sets the mode of the adapter                              |
| Instance logs at level `debug` or `silly`                                                                                                                                | Operation     | sets `info`                                               |
| Alias without a target, or with a target that does not exist                                                                                                             | Configuration | no: the right target is unknown                           |
| Script, view, ... uses IDs that do not exist (the usages that the instances report, see the objects tab)                                                                 | Configuration | no                                                        |
| Scene with members or triggers that do not exist                                                                                                                         | Configuration | removes the members; a missing trigger stays              |
| Instance of an adapter that is not installed                                                                                                                             | Configuration | no                                                        |
| Instance assigned to a host that does not exist                                                                                                                          | Configuration | moves it to the host, if there is only one                |
| Enabled script of a javascript instance that does not exist                                                                                                              | Configuration | moves it to the javascript instance, if there is only one |
| Two enabled instances of one host on the same port (from the registry of the host, see below)                                                                            | Configuration | no                                                        |
| IDs with characters that js-controller does not accept                                                                                                                   | Configuration | no                                                        |
| Data point with objects below it, which js-controller does not expect, except in `mqtt` and `mqtt-client` (see below)                                                    | Configuration | no: the adapter made them                                 |
| Device unreachable (`indicator.unreach`, `indicator.reachable`) or battery low (`indicator.lowbat`, a flag like `low_battery`, or a battery level below 15 %, see below) | Devices       | no                                                        |
| Sensor that has not reported for more than 25 hours (see below)                                                                                                          | Devices       | no                                                        |
| Command of a device that is not confirmed (`ack`) after 10 minutes (see below)                                                                                           | Devices       | no                                                        |
| Device with a weak radio signal at two deep checks in a row, at least an hour apart (see below)                                                                          | Devices       | no                                                        |
| Admin or web reachable in the network without a password                                                                                                                 | Security      | no                                                        |
| Node.js without security updates                                                                                                                                         | Security      | no                                                        |
| Certificate of a server (in the system settings or from acme) that ends within 14 days, or has ended (see below)                                                         | Security      | no                                                        |
| Server that asks for a password but sends it without HTTPS (see below)                                                                                                   | Security      | no                                                        |
| Database of objects or states open in the network without a password (see below)                                                                                         | Security      | no                                                        |
| The user `admin` still has the default password                                                                                                                          | Security      | no                                                        |
| Password, token or private key in plain text in a data point of the user (see below)                                                                                     | Security      | no                                                        |
| No enabled backitup, no backup yet, last backup older than 8 days, or failed                                                                                             | Backup        | no                                                        |
| Enum with members that do not exist                                                                                                                                      | Tidiness      | removes them                                              |
| Empty room or function                                                                                                                                                   | Tidiness      | deletes it                                                |
| Objects of a deleted instance                                                                                                                                            | Tidiness      | deletes them with their states                            |
| Custom settings (history, sql, ...) of a deleted instance                                                                                                                | Tidiness      | removes them                                              |
| Objects of an adapter that is not installed, e.g. `hue.admin` (see below)                                                                                                | Tidiness      | no: they may hold files                                   |
| Adapter installed on a host without an instance there (see below)                                                                                                        | Tidiness      | uninstalls it on that host                                |
| Folder, channel or device missing above the objects of an instance (see below)                                                                                           | Tidiness      | no: the adapter made them                                 |
| Own data point in `0_userdata.0` that nobody wrote for over a year and that nothing uses (see below)                                                                     | Tidiness      | deletes them                                              |
| Data point of the user with a value of 100 KB or more (see below)                                                                                                        | Tidiness      | no                                                        |

The structure of the objects is checked as js-controller expects it (#3821). A data point (`state`) has no objects below it: only the adapters `mqtt` and `mqtt-client` may do that, because they mirror MQTT topics, where `a/b` and `a/b/c` can both carry a value. Every object of an instance has its folder, channel or device above it, up to the namespace of the instance (`hue.0`), which itself needs no object. Both are reported per instance or namespace (`0_userdata.0`, `alias.0`, ...) as notes, with the IDs: the adapter made the objects, so only its developer can change that. The objects of a deleted instance are reported as such and not checked here. Objects outside of an instance whose first part names no installed adapter, e.g. `hue.admin` with the files of an adapter that was not removed completely, are reported too, apart from `system`, `enum`, `script`, `alias` and `0_userdata`. Mio does not delete them: such an object may hold files, which would stay behind without it.

An adapter is installed on a host without an instance when the host lists it (`getInstalled`) and no instance of it runs there. Only running hosts are asked. Not reported: an adapter with an instance that has no host yet (the first host that sees it takes it), an adapter whose web extension a web server of the host loads for an instance on another host (the host needs its package, js-controller 8 puts it there), js-controller and the adapters that `iobroker del` does not uninstall (`nondeletable`). Mio uninstalls it with `iobroker del <adapter>` on that host only; before that, he looks again whether an instance or a web server there needs it (js-controller 8 also tells it with `getAdapterUsage`).

The admin adapter runs the deep check by itself: the first time 2 minutes after it started, then every hour. "Deep check in the background" in "Settings" sets how often: every 15 or 30 minutes, every hour, every 3 or 6 hours, once a day, or never. It waits until the start of the hosts is over; a check that failed is tried again after 5 minutes. What the last check found counts on the menu item at once, except notes, hidden findings and checks that are switched off; it does not pop up. With "Never", only the checks asked for on the page run. Only one check runs at a time, whoever asks for it. The check reads all objects, which takes a moment on a large system. After a restart of admin, what the last check found counts until the next one.

A sensor is a device or channel with a state of a role `value.*` or `sensor.*` and a battery or radio state: one of the battery or reachability roles above, `value.rssi*`, `value.signal*`, or a state named like `battery`, `rssi`, `link_quality`, `available` or `unreach`, because some adapters give such states only the role `value`. Without this condition, channels of events, playlists or settings would count, which keep their values for days. Its last report is the newest update with `ack` of its read-only, sensor and battery or reachability states, so a battery or link quality report counts as well. It is checked only for enabled instances in mode `daemon` that are running and connected; instances of `javascript`, `scene`, `statistics`, `sourceanalytix`, `linkeddevices`, `node-red` and `alias-manager` and the `info` states of an instance are left out, because their values are computed. A device that never reported and a device that is reported as unreachable are not reported as silent. The hour more than a day keeps a device that reports once a day from being reported. An adapter that writes a state only when its value changes can make a sensor that has nothing new to report look silent; such a finding can be hidden with "Don't report again".

A command is a state of a device that can be written and read (`write: true`, not `read: false`), except buttons (`button*`), of the same instances as above. When it is written without `ack` and the adapter does not confirm it with `ack` within 10 minutes, the device has not done it. Did the device report something else since (any state with `ack` except the reachability that the adapter keeps itself, `online`, `available`, ...), it is there, but this part does not answer: often a channel of another mode or profile, e.g. the channels `Light0` of a Shelly RGBW in the mode RGB. Else the device does not answer at all, though its adapter does not report it as unreachable. A device that is reported as unreachable gets its oldest waiting command in that finding instead ("a command has been waiting for it for 6 hours"). An instance whose commands to 3 or more devices are not confirmed, and that confirmed no command since the oldest of them, is reported once instead of each device: it does not set `ack`, or does not reach its devices. The finding names who sent the command (`from`, e.g. `javascript.0`). Mio does not send it again: a late command to a stove or a pump can do harm.

The radio signal is read from the states of a role `value.rssi*`, `value.signal*` or `value.lqi*`, or named `rssi`, `rssi_device`, `rssi_peer`, `link_quality`, `lqi` or `signal_strength`, of the same instances as above. It is weak at -85 dBm or less (a negative value), at a link quality of 30 or less (0 - 255, e.g. Zigbee), or at 20 % or less (unit `%` or a maximum of 100); a positive value of another scale is not judged, nor 0 or -120 dBm and less, which devices send for "no value". Only values of the last 25 hours count, of instances that run and are connected; a device with several signals counts with the weakest. A single weak value may be a short dip: the first deep check notes since when the signal is weak, a later one at least an hour after reports it if it is still weak. An unreachable device is reported only as such.

The data points of the user are those in `0_userdata.0` and those that scripts create in `javascript.<n>`. An own data point in `0_userdata.0` is unused when nobody wrote it for over a year (never written: the object is over a year old) and nothing may use it: no usage that the instances and the objects tell (scripts, views, scenes, aliases, enums, ... see "Used in" in the object browser), also of a folder above it or by a pattern; its ID is not in the settings of an instance, in a script or in a chart, nor the ID of its folder (a script may put the ID together); no settings for voice assistants (`smartName`) or for history, sql, ...; and the adapter that created it is not installed any more (some adapters keep their data in `0_userdata.0`, e.g. keys that survive a new installation). When in doubt, it counts as used. The unused data points are listed by folder, and Mio offers to delete them; a folder that holds only these goes with them. When an instance could not tell its usages (not running, no answer in time, an error), nothing is reported: then it is not sure. An enabled instance of vis, vis-2, node-red, lovelace or jarvis that does not tell its usages is named in the finding: it keeps the IDs in files, so look there before deleting. What node-red created counts as its own while it is installed.

A data point of the user with a value of 100 KB or more (as text) is reported as a note, from 1 MB on as a warning: every change sends all of it to everyone who listens, and it fills the database of states. A private key in PEM that is not encrypted, or a value of 6 characters or more in a data point named `password`, `passwort`, `pwd`, `secret`, `client_secret`, `api_key`, `access_token`, `token`, ... is reported under security: whoever may read data points sees it, and so does every backup. The finding names the instance that created it if that is an adapter; the value itself is never part of a finding, the report or a question to the AI.

A state named `STICKY_UNREACH` (hm-rpc) is not read for the reachability: it stays `true` until it is acknowledged and tells only that the device was not reachable at some time. Whether it is reachable now is in `UNREACH`, which has the same role.

The state `<adapter>.<n>.info.connection` is always the connection of the instance itself, whatever its role: some adapters give it `indicator.reachable`. A false value is reported as the instance without a connection to its device or service, never as a device that cannot be reached. Other states below `<adapter>.<n>.info`, e.g. the clients of an MQTT broker, stand each for themselves, not for the channel `info`. The devices of a daemon that is stopped or has no connection are not reported: what the instance tells of them is old, and the instance itself is reported.

A battery level counts only by its name (`battery`, `battery_level`, `BatteryPercent`, `battery_pct`, `bat`, ...), whatever its role: the role `value.battery` is also used for the state of charge of house batteries and for their settings, e.g. a target of 0 %, which is no battery to replace. With the role `value.battery` it needs the unit `%` or none; with another role, as some adapters give it only `value`, the unit `%` or no unit and a maximum of 100, so that a voltage is not taken for an empty battery. A boolean named like `lowbat`, `low_battery` or `battery_low` counts as a low battery flag, as do the roles `indicator.lowbat` and `indicator.maintenance.lowbat`.

Every kind of finding has its own picture, e.g. a sleeping instance with "zzz", a battery with a sad face, a fish bone for the objects left by a deleted instance, or a ghost for an object that does not exist, and a line of what Mio thinks of it. The edge of the card shows how bad it is (red error, orange warning, blue note). A green "+N" tells how many points the score gains when all findings of this kind are repaired; the first finding stands in Mio's speech bubble with its picture and its points. The pictures move while the pointer is on their card, and not at all when the system asks for reduced motion.

Several findings of one kind are shown in one card with the number of findings and one line per finding, each with its own buttons. Batteries, devices that cannot be reached, silent sensors and instances that are not running are small cards instead: the name, the level of the battery or how long the sensor has been silent, and the ID; the whole sentence shows on hover. In the card, Mio can fix all of them at once, they can be hidden together ("Don't report these again"), or the check can be switched off ("Don't check this any more").

An instance that is not running can be woken up with "Wake up", on the page and in the pop-up: Mio restarts it as the list of instances does, by writing its object unchanged. The button waits a minute before it can be pressed again. It needs the right to write objects.

Servers on the same port come from the registry of the host (`system.host.<name>.usedResources.tcpPort` and `udpPort`, js-controller 8): two enabled instances whose ports are one socket, by port, bind address and family, as js-controller compares them. A port of an instance that does not run counts too: it will try to get the port when it starts. Instances that are disabled do not count, and one instance never conflicts with itself, e.g. on `0.0.0.0` and `::`. A host without the registry (js-controller 7) is checked by `native.bind` and `native.port`, but without the instances whose adapter tells itself what it uses (`common.declareUsedResources`): their `native.port` may be the port of a device or a server they do not open.

The first time a user opens the page "System health" in this browser, Admin asks once how the page should look: plain, with a help symbol and factual texts, or with the cat Mio. The choice is kept in this browser. Until then, Mio stays on, as before. The checks themselves do not change.

"Settings" has two parts. "In this browser" is split into "Monitoring" (the pop-ups and the number on the menu item, the pop-ups also on their own: "Pop up with problems", the number stays without them) and "Display" (Mio himself, the idle cat on the overview and the walks). Without Mio (default: with him), a help symbol that does not move stands in his place, also on the menu item and in the voice mode, the texts say the same in plain words ("Fix it", "Ask the assistant"), his remarks about the findings and the paws are left out, he neither sits on the overview nor walks, and the AI answers as a plain assistant instead of as the cat. "For the whole system" sets how often the admin adapter runs the deep check, whether it reports new errors as a notification, and lists every kind of finding by area, each with a switch. A check that is switched off is not done: its findings neither count nor are listed, and the data it alone needs (the usages of the scripts and views, the states of the devices) is not read. Mio does not pop up with it either. Only an offline host cannot be switched off; it can be hidden. Under "Exceptions", objects are listed that are not reported at all, e.g. data points that change seldom on purpose: an ID with everything below it (`0_userdata.0.settings`), or a pattern with `*` and `?` (`shelly.0.*.online`). A finding about such an object is left out, and so are such IDs in the list of a finding, also from what a repair deletes; a folder with an exception in it is not deleted with it. An adapter that disturbs is hidden with "Hide an instance": an instance there (`shelly.0`, or `shelly.*` for all of them) is not reported either, neither when it does not run nor with the findings it reports itself, nor with the objects that its scripts or views use but that do not exist. The part "For the whole system" can be changed only by administrators. The settings, the exceptions and the list of hidden findings are kept in the object `admin.<n>.health` (`native`) and apply to all hosts.

Admin 8.3.30 kept these lists in the browser. The first time a user opens the new Admin, Mio takes them along: an administrator's hidden findings and switched off checks are added to those of the system, the findings muted for 24 hours stay muted, and the old entries are removed from the browser.

A repair runs only after the user allowed it in the dialog "May Mio do this?", which lists every change, and with the rights of the user. Mio reads each object again right before changing it. The repairs need the right to write objects; without it, Mio only reports.

The score subtracts per kind of finding 8 for an error, 3 for a warning and 1 for a note; many findings of one kind cost at most three times as much as one. An error keeps the score below 80, a warning below 95, an offline host that runs daemons below 20. Findings that are not reported again and checks that are switched off do not count. The report holds in `gains` how many points each kind of finding costs, for the "+N" on the page.

Logins without HTTPS: an enabled instance with a server of its own (`bind` and `port`) that is not only on the host itself, has `auth` switched on and could switch on `secure`, but does not. It is a hint; a warning when the server or an extension in it has a public address (`publicUrl`, for OAuth).

Open databases: the admin adapter asks every running host for its `iobroker.json` (host command `readBaseSettings`) and keeps only the type, address and port of the databases and whether a password is set. The database server of js-controller (jsonl, file) knows no password: listening on an address of the network, everyone there can read and change all objects or states (an error; a warning with multihost, which needs it: then only the other hosts should reach the port). A Redis database that is not on the host itself should have a password (a warning).

Default password: js-controller is asked whether `admin` can log in with the password `iobroker`; the hash is not read.

Certificates: only the ones that an enabled instance with `secure` uses are checked, the certificate named in `certPublic` (the default certificate if it is empty, as the web server of ioBroker does) and the collection in `leCollection` (all collections if it is `true`). acme renews its collections 30 days before they end, so one with 14 days left is not renewed. The default certificate `defaultPublic` is made for one year, and the js-controller renews it only on an upgrade after it has ended: Mio tells to renew it with `iobroker cert create`. A certificate given as a file is not checked, the file may be on another host.

## Talking with Mio

The bubble in Mio's speech bubble starts a typed conversation: Mio answers in the bubble. The microphone at Mio starts the voice mode, a talk as on the phone: a dark page with a big Mio, who listens, thinks, answers aloud with the voice of the browser and listens again, until nobody speaks for a while (then a tap on him goes on). A tap on Mio while he speaks interrupts him and he listens; the stop button next to the microphone, shown while he speaks, only stops him. Of a long answer he reads only the first sentences (about 350 characters): the whole answer stays below him as text. The bar below takes typed messages too, switches the microphone off and ends the talk (X or Escape). Mio knows what the page shows: the score, the areas and up to 60 findings with their IDs and whether he can repair them. He explains, and he reads the system with the tools of the AI chat (only reading), but he changes nothing himself.

The button "Ask Mio" on a finding, or on a card of findings of one kind, asks him what it means and what can be done: the answer comes in his speech bubble as text, where the conversation goes on; only the voice mode reads aloud.

After a deep check, when there are findings, the AI sums up in Mio's speech bubble in two to four sentences what matters most and what to do first. Only what the page shows goes to it, without tools: the admin adapter asks once for each state of the system (the same brain, language and findings) and gives the same summary to every page; a failed summary is asked again only when the state changes. With the AI of the system settings it is asked without tools; `assistant` and `pi-agent` are asked in a conversation of their own (`admin-mio-summary`), `assistant` as a free question (`purpose: 'chat'`), so its rules do not read a finding like "Seite 21_Alarm" as a command. It can be switched off in "How Mio talks".

When a finding can be repaired, Mio asks whether he shall do it. In the bubble, a yes ("yes", "ja", "da", "oui", ...) opens the dialog "May Mio do this?" of the page, which lists every change and asks once more. In the voice mode, the proposal shows what changes and the objects concerned, and a yes, said, typed or tapped ("Yes, repair"), repairs at once; a repair that deletes objects is done only by the button, with the warning that deleted objects come back only from a backup. The repair runs in the browser with the rights of the user, as from the page. A no leaves it. The yes and the result go with the next question, so the brain knows what was done.

"How Mio talks" (the button in the bubble) sets for the whole system, by administrators only, in `admin.<n>.health` (`native.voice`):

| Setting                    | Values                                                                                                                                                                                                                                                                    |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Who answers                | the AI of the system settings (default, tab "AI"), an instance of `assistant` or of `pi-agent`                                                                                                                                                                            |
| Who understands the speech | the speech recognition of the browser (default; Chrome, Edge and Safari send the recording to Google or Apple), the AI of the system settings (OpenAI compatible, `/audio/transcriptions`, e.g. Whisper; model `whisper-1` if none is set), or an instance of `assistant` |
| Port for the microphone    | the HTTPS port of the page of Mio, default 8444                                                                                                                                                                                                                           |
| Summary by the AI          | after a check, the AI sums up what Mio found (default on, `summary`)                                                                                                                                                                                                      |

`assistant` and `pi-agent` get the message `ask` with the question, the view of the page as instructions and the language, in a conversation of their own (`admin-mio`); they answer `{answer}`. A repair is proposed with the marker `[[fix:<ID of the finding>]]` in the answer, which the page takes out. The speech recognition of `assistant` needs the message `transcribe` (`{audio: base64, format: 'webm' | 'mp4' | ..., language}` → `{text}`); an assistant that does not know it is given up after 30 seconds.

Browsers give the microphone only to secure pages: HTTPS or `localhost`. There, the voice mode opens above admin. When admin runs over HTTP on another host, Mio says so in his speech bubble and offers "Open Mio with HTTPS": the page asks the admin adapter for a small HTTPS server (message `admin:mio`, `{cmd: 'server'}`) and opens its page in a tab of its own, `https://<host>:<port>/mio-voice`, with only Mio on it. The first tap on him starts the talk (the browser lets a page speak only after a tap). The tab has the whole voice mode, but no data and no connection to ioBroker: it asks the page of admin with `postMessage` (`ask`, `transcribe`, `repair`), which asks Mio over its socket and repairs with its user, and sends the answer back. The admin tab must stay open; meanwhile its bubble says that Mio talks on his own page, with "Show the page" and "End the conversation". The tab accepts only a page of admin of the same host name that opened it, and the page only messages of its own tab. The server has only this page, its script and style (`adminWww/mio-voice/`, built from `voiceMode/page.tsx`) and `/ping`, no login and no data. It uses the certificate of admin, or the self-signed default certificate of ioBroker, whose warning the browser shows once ("Advanced", continue). It stops when no tab used it for 15 minutes and is reported in the registry of used ports. In Docker, the port must be mapped as well.

## Free up disk space

The button "Free up disk space" on the health page, and on the notification of js-controller that the disk of a host is almost full, opens a dialog with what can go on a host, by kind, and the size of its drive. Only administrators see it: the admin adapter answers the message `admin:disk` only for them.

On the host of the admin instance, the admin adapter looks at the disk itself (`{cmd: 'scan'}`) and deletes, after the user chose and confirmed it, what the user of ioBroker may delete (`{cmd: 'clean', selection}`). It looks again first and deletes only what it found itself, never a path that the page names on its own; what it deleted is logged with the user.

| Kind                         | What                                                                                                                                                                                                  |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Old backups                  | `backups` of ioBroker and BackItUp. The newest 3 of each kind (the name without the numbers of the date) stay, unless the user picks them                                                             |
| Old backups of the databases | `iobroker-data/backup-objects`, the backups of the objects and states that js-controller makes every few hours; the newest 3 of each kind stay                                                        |
| Old log files                | the log files of ioBroker that were not written for a day                                                                                                                                             |
| Temporary files              | `tmp` of js-controller and of the installation, older than an hour, and the entries of the user of ioBroker in the temporary folder of the system, older than a day (only if it is on the same drive) |
| Leftovers of npm             | folders like `node_modules/.iobroker.hue-AbCd1234` that an interrupted installation left, older than an hour                                                                                          |
| npm cache                    | `~/.npm/_cacache` of the user of ioBroker: npm loads again what it needs                                                                                                                              |
| apt cache                    | `/var/cache/apt/archives`: only root may delete it, the dialog offers `sudo apt-get clean`                                                                                                            |
| Logs of the system           | the journal of systemd above 100 MB and rotated logs in `/var/log`: only root, `journalctl --vacuum-size` and `find ... -delete`                                                                      |
| Packages nobody needs        | what `apt-get -s autoremove` would remove, e.g. old kernels: only root, `sudo apt-get autoremove --purge`                                                                                             |

A folder on another drive than the data of ioBroker, e.g. a share of a NAS mounted on `backups`, is shown, but not offered: deleting there frees nothing on this drive. What only root may delete is shown from 1 MB on. In Docker the commands of apt and systemd are left out, and the commands run without `sudo`.

For another host the admin adapter cannot look at the disk: the dialog shows the commands for the shell, first to look (`df`, `du`, `journalctl --disk-usage`), then to clean up, with the folders that the object of the host tells (`common.cmd`, the user and home in `native.process.env`). Every kind has these commands on the host of admin too, under "Everything as commands for the shell". There are no commands for Windows.

## In the admin adapter

The admin adapter writes the result to these states, for scripts, views and the history:

| State                        | Content                                                                                                          |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `admin.<n>.health.problems`  | the number on the menu item "Health": errors and warnings that are reported                                      |
| `admin.<n>.health.errors`    | the errors among them                                                                                            |
| `admin.<n>.health.warnings`  | the warnings among them                                                                                          |
| `admin.<n>.health.score`     | the score from 0 to 100                                                                                          |
| `admin.<n>.health.lastCheck` | when the last deep check was done                                                                                |
| `admin.<n>.health.running`   | `true` while a deep check runs                                                                                   |
| `admin.<n>.health.check`     | a button: `true` (without `ack`) starts a deep check                                                             |
| `admin.<n>.health.report`    | the whole report as JSON (`score`, `lenses`, `issues`, `findings`, ...), which the menu item and the pop-up read |

A new error is reported as an ioBroker notification of admin (category "New errors in the system", `systemHealth`), with one line per error: an error of a host or an instance when it lasted 5 minutes, an error of the deep check at once. An error is reported once; when it went away and comes back, it is reported again. Errors that are not reported again, checks that are switched off and the system notifications of the hosts are not reported. The notification can be switched off in "Settings". With several admin instances, all check, but only the first enabled one reports.

The admin adapter does not subscribe to the states it checks, because the subscriptions of the browsers on the same IDs would end its own. It reads them instead: a change shows within 10 seconds, a change of an instance, adapter or host within a minute.

## Findings of adapters

What only an adapter knows it reports itself: that its license expires, that a token is no longer accepted, that a script was stopped because of errors. Admin does not read the states of an adapter for that, so that it does not depend on how each adapter stores them.

An adapter that reports findings sets in `io-package.json`:

```json
"common": {
    "supportedMessages": {
        "health": true
    }
}
```

During every deep check, admin sends the message `getHealth` with `{ lang }` (the language of the system) to every enabled instance with this flag that runs. An instance that does not run is not asked: Mio reports it anyway. The instance answers within 10 seconds with a list of findings, or with `{ findings: [...] }`:

```ts
interface AdapterHealthFinding {
    /** The kind of finding, e.g. `licenseExpires`. Letters, digits, `_` and `-`; findings of one kind are shown together */
    check: string;
    /** `error` - something does not work, `warning` - it will not work soon or works badly, `info` - good to know */
    severity: 'error' | 'warning' | 'info';
    /** The area of the score: `running`, `config` (default), `devices`, `security`, `recovery` or `tidy` */
    lens?: string;
    /** What it is about, e.g. `script.js.Heating`; the instance if not set. Two findings of one kind need different subjects */
    subject?: string;
    /** The heading of the findings of this kind, e.g. "Licenses that expire soon" */
    title: ioBroker.StringOrTranslated;
    /** What is wrong, e.g. "The license expires on 3 January" */
    message: ioBroker.StringOrTranslated;
    /**
     * Where it is repaired: a route inside admin (`#tab-...`) or a URL, also with the placeholders of
     * `common.localLinks` (`%web_protocol%://%ip%:%web_port%/...`); the settings of the instance if not set
     */
    link?: string;
}
```

```js
// in the adapter
this.on('message', obj => {
    if (obj.command === 'getHealth') {
        const findings = [];
        if (this.licenseEndsSoon) {
            findings.push({
                check: 'licenseExpires',
                severity: 'warning',
                title: { en: 'Licenses that expire soon', de: 'Lizenzen, die bald ablaufen' },
                message: { en: `The license expires on ${end}`, de: `Die Lizenz läuft am ${end} ab` },
                link: 'https://iobroker.pro/accountLicenses',
            });
        }
        this.sendTo(obj.from, obj.command, findings, obj.callback);
    }
});
```

A finding is a condition, not an event: it is reported as long as it is true, and it is gone when the adapter no longer reports it. The adapter does not have to remember what it reported. The answer has to be quick: a check that takes long (e.g. a request to a server) is done by the adapter on its own schedule, and `getHealth` answers from what it found then.

Admin takes at most 20 findings of an instance and cuts texts that are too long. The texts are shown as they are, in the language of the user if the adapter gave it, else in English. A finding counts in the score like the findings of Mio, can be hidden ("Don't report again") and is reported as a notification if it is an error. In "Settings", every adapter that reports findings has a switch, with one switch per kind of finding that it reported: an adapter that is switched off is not asked. The card shows the icon of the adapter and a link to the page it gave; its placeholders are resolved for the instance as on the intro page, and a link that cannot be resolved is not opened.

## Development

The checks run in the admin adapter, in `src/lib/health`: `checks.ts` evaluates the readings and the notifications of the hosts, `audit.ts` holds the deep check and the score, `report.ts` the settings, the report and the text of the notification, `monitor.ts` reads the system, runs the deep check, writes the states and sends the notification, and `adapters.ts` asks the adapters for their own findings. `src/main.ts` starts it and answers the message `admin:health` (`get`, `check`, `settings`).

The component `index.tsx` is mounted once by `src-admin/src/App.tsx`. It reads the state `admin.<n>.health.report`, shows the pop-up and the idle cat, sends Mio on his walks (`Stroll.tsx`) and gives the number of problems to the menu item of `Drawer.tsx`. In `src-admin/src/components/SystemHealth`, `api.ts` talks to the admin adapter and `types.ts` repeats the types of the backend. The health page is `HealthPage.tsx`: `fixes.ts` holds the repairs, `messages.ts` the texts and the list of checks, `ChecksDialog.tsx` the switches of the checks and of the browser, and `storage.ts` what stays in the browser and the move of the lists of Admin 8.3.30. The SVG and animation of Mio are in `Cat.tsx`, `Companion.tsx` and `cat.css`; the pictures of the kinds of findings and of the areas, the battery and the ball of yarn in `CheckIcon.tsx` and `icons.css`, the ring of the score in `ScoreRing.tsx`.

With dependencies installed as described in [DEVELOPER.md](../DEVELOPER.md), run `npm run start` from the repository root with a local Admin instance on port 8081. Open the overview at [localhost:3000](http://localhost:3000/#tab-overview).

Run `npx mocha test/testSystemHealth.js test/testHealthMonitor.js test/testHealthAdapters.js test/testSystemHealth.gui.js test/testHealthPage.gui.js --exit` from the repository root. The browser tests render the actual components with the actual monitor of the admin adapter on objects and states in memory (`test/fixtures/healthBackend.js`) and do not require a running ioBroker instance.
