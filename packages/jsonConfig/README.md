# ioBroker JSON Configuration: A Guide for Beginners

This guide explains how to define configuration options for your ioBroker adapter using JSON. This approach offers a more user-friendly and flexible way to manage adapter settings within the ioBroker Admin interface.

## What you'll need

- ioBroker Admin version 6 (or newer)
- Basic understanding of JSON syntax

## Benefits of JSON Configuration

- Improved user experience for configuring adapters
- Easier integration of complex configuration options
- Clear separation between adapter code and configuration

## Getting Started

1. **Define the Configuration File:**

   - Create a file named `jsonConfig.json` or `jsonConfig.json5` in your adapter's admin directory.
   - JSON5 is a superset of JSON that allows for comments, making the configuration file more readable.

2. **Enable JSON Configuration:**

   - In your adapter's `io-package.json` file, add the following line under the `common` section:

   ```json
   {
       "common": {
           "adminUI": {
               "config": "json"
           }
       }
   }
   ```

3. **Structure of the Configuration File:**

   The configuration file defines a hierarchical structure of tabs, panels, and control elements. \
   Each element has specific attributes that determine its behavior and appearance in the Admin interface.

   jsonConfig automatically ensures that the collected data is recorded as configuration data for the adapter and stored internally so that it can be retrieved and further processed in the adapter.

   The following example would create the following configuration object:

```json5
{
  options1: {
    myPort: 1234,
    options: {
      myType: 1,
    },
    myBool: false,
  },
}
```

_If the attribute name starts with "\_", it will not be saved in the object._

## Example of a jsonConfig with multiple tabs

```json5
{
    "type": "tabs",
    "items": {
        "options1": {
            "type": "panel",
            "label": "Tab1",
            "icon": "base64 svg", // optional
            "items": {
                myPort: {
                    "type": "number",
                    "min": 1,
                    "max": 65565,
                    "label": "Number",
                    "sm": 6, // 1 - 12
                    "validator": "!!data.name", // else error
                    "hidden": "data.myType === 1", // hidden if myType is 1
                    "disabled": "data.myType === 2" // disabled if myType is 2
                },
                "options.myType": { // name could support more than one level
                    "newLine": true, // must start from new row
                    "type": "select",
                    "label": "Type",
                    "sm": 6, // 1 - 12
                    "options": [
                        {"label": "option 1", "value": 1},
                        {"label": "option 2", "value": 2}
                    ]
                },
                "myBool": {
                    "type": "checkbox",
                    "label": "My checkbox",
                },
                "_notSaved":"abc"
            }
        },
        "tab2": {
            "label": "Tab2",
            "type": "panel",
            "disabled": "data.myType === 1",
            "hidden": "data.myType === 2",
        }
    },
}
```

Further examples can be found in many other adapters on GitHub in the respective admin directory.

## Support for developing tools

### VS Code

To enable the validation of the jsonConfig in VS code, the following section must be added to the file ".vscode/settings.json".

```json5
    "json.schemas": [
        {
            "fileMatch": ["admin/jsonConfig.json", "admin/jsonCustom.json", "admin/jsonTab.json"],
            "url": "https://raw.githubusercontent.com/ioBroker/ioBroker.admin/master/packages/jsonConfig/schemas/jsonConfig.json"
        }
    ]
```

## Common Control Elements

A jsonConfig consists of several elements that are structured hierarchically. \
Each of the elements can be of one of the following types.\
Some elements can contain additional child elements.

You can see almost all components in action if you test this adapter: [jsonconfig-demo](https://github.com/mcm4iob/ioBroker.jsonconfig-demo).\
You can install it via GitHub icon in admin by entering `iobroker.jsonconfig-demo` on the npm tab.

- [**`accordion`:**](#accordion) Accordion element for collapsible content (Admin 6.6.0 or newer)
- [**`alive`:**](#alive) Displays if an instance is running (read-only)
- [**`autocomplete`:**](#autocomplete) Input field with autocomplete suggestions
- [**`autocompleteSendTo`:**](#autocompletesendto) Autocomplete control with instance values for sending data
- [**`certificate`:**](#certificate) Manages certificates for secure connections
- [**`certificateCollection`:**](#certificatecollection) Selects a collection for Let's Encrypt certificates
- [**`certificates`:**](#certificates) Universal type for managing different certificate types (from Admin 6.4.0)
- [**`checkbox`:**](#checkbox) Checkbox for boolean values
- [**`checkDocker`:**](#checkdocker) Special component to check if the docker is available and if yes, you can activate a checkbox (from Admin 7.8.0)
- [**`checkLicense`:**](#checklicense) Very special component to check the license online
- [**`chips`:**](#chips) User can enter words that are added to an array
- [**`color`:**](#color) Color picker
- [**`coordinates`:**](#coordinates) Determines current location and used `system.config` coordinates if not possible in form `latitude,longitude`
- [**`credential`:**](#credential) Selects a credential from the central credential storage (managed in admin settings)
- [**`cron`:**](#cron) Configures cron expressions for scheduling tasks
- [**`custom`:**](#custom) Integrates custom components for specific functionalities (Admin 6 only), or web components of `@iobroker/web-components`
- [**`datePicker`:**](#datepicker) Allows users to select a date
- [**`deviceManager`:**](#devicemanager) show device manager
- [**`diskSelector`:**](#diskselector) Selects a file or a folder on the disk of the host where the instance runs (Admin only)
- [**`divider`:**](#divider) Creates a horizontal line separator
- [**`file`:**](#file) Input field with file selection and optional upload/download capabilities (Admin 6 only)
- [**`fileSelector`:**](#fileselector) Allows users to select files from the system (only Admin6)
- [**`func`:**](#func) Selects a function from the enum.func list (Admin 6 only)
- [**`header`:**](#header) Creates a heading with different sizes (h1-h5)
- [**`iframe`:**](#iframe) Show Iframe with given URL (admin >= 7.7.28)
- [**`iframeSendTo`:**](#iframe) Show Iframe with URL from backend (admin >= 7.7.28)
- [**`image`:**](#image) Uploads or displays an image
- [**`imageSendTo`:**](#imagesendto) Displays an image received from the backend and sends data based on a command
- [**`instance`:**](#instance) Selects an adapter instance
- [**`interface`:**](#interface) Selects the interface from of the host, where the instance runs
- [**`ip`:**](#ip) Input field for IP addresses with advanced options
- [**`jsonEditor`:**](#jsoneditor) JSON editor for complex configuration data
- [**`language`:**](#language) Selects the user interface language
- [**`license`:**](#license) shows the license information if not already accepted.
- [**`number`:**](#number) Numeric input field with min/max values and step size
- [**`oauth2`:**](#oauth2) Make OAuth2 authentication for the adapter (Admin 7.6.18 or newer)
- [**`objectId`:**](#objectid) Selects an object ID with name, color, and icon
- [**`panel`:**](#panel) Tab with items
- [**`password`:**](#password) Password input field
- [**`pattern`:**](#pattern) Read-only field showing a pattern (e.g., URL)
- [**`port`:**](#port) Special input for ports
- [**`qrCode`:**](#qrcode) Displays data as a QR code (Admin 7.0.18 or newer)
- [**`qrCodeSendTo`:**](#qrcodesendto) Displays a QR code with data received from the backend
- [**`room`:**](#room) Selects a room from the `enum.room` list (Admin 6 only)
- [**`select`:**](#select) Dropdown menu with predefined options
- [**`selectSendTo`:**](#selectsendto) Dropdown menu with instance values for sending data
- [**`sendTo`:**](#sendto) Button that sends a request to an instance
- [**`setState`:**](#setstate) Button that sets an instance's state
- [**`slider`:**](#slider) Slider for selecting a value within a range (Admin 6 only)
- [**`state`:**](#state) Show control or information from the state (admin >= 7.1.0)
- [**`staticImage`:**](#staticimage) Displays a static image
- [**`staticInfo`:**](#staticinfo) Shows static information in preformatted form, like "Title: value unit" (admin >= 7.3.3)
- [**`staticLink`:**](#staticlink) Creates a static link
- [**`staticText`:**](#statictext) Displays static text (e.g., description)
- [**`table`:**](#table) Table with rows that can be added, deleted, or reordered
- [**`tabs`:**](#tabs) Tabs with items
- [**`text`:**](#text) Single- or multi-line text input field
- [**`textSendTo`:**](#textsendto) Shows readonly control with the given from the instance values.
- [**`timePicker`:**](#timepicker) Allows users to select a time
- [**`user`:**](#user) Selects a user from the `system.user` list
- [**`uuid`:**](#uuid) Show iobroker UUID
- [**`yamlEditor`:**](#yamleditor) YAML editor for complex configuration data (admin >= 7.7.30)

By leveraging JSON configuration, you can create a user-friendly and \
adaptable configuration experience for your ioBroker adapter.

## Example projects

| Type              | Link                                                                                                                                                                                              |
|-------------------|---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| Multiple Tabs:    | [`ioBroker.admin`](https://github.com/ioBroker/ioBroker.admin/blob/master/admin/jsonConfig.json5)                                                                                                 |
| Only one Panel:   | [`ioBroker.dwd`](https://github.com/ioBroker/ioBroker.dwd/blob/master/admin/jsonConfig.json)                                                                                                      |
| Custom component: | [`telegram`](https://github.com/iobroker-community-adapters/ioBroker.telegram/tree/master/src-admin) or in [`pushbullet`](https://github.com/Jens1809/ioBroker.pushbullet/tree/master/src-admin)  |
| Validation:       |                                                                                                                                                                                                   |

## Separation of the large Configurations

## Includes

Requires admin 6.17.1 or newer.

To write complex JSON files, you can include other JSON files.
The included file must be in the same directory as the main file.

```json5
{
  tabs: {
    tab1: {
      type: "panel", // data will be combined with the content of "tab1.json". If the same attribute is defined in both files, the value from the included file will be used.
      "#include": "tab1.json",
    },
  },
}
```

## i18n - Internationalization

There are several options to provide the translations. Only the first one is compatible with our Community Translation Tool Weblate, so it should be favored over the others!

To enable the translation feature, you need to provide and enable the i18n property at the top level of the JSON configuration object.

```json5
{
  i18n: true,
}
```

### Translation in separated files: compatible with weblate

By default, the files must be located in the following directories:

```text
admin/i18n/de/translations.json
admin/i18n/en/translations.json
```

or

```text
admin/i18n/de.json
admin/i18n/en.json
```

Additionally, user can provide the path to `i18n` files, `i18n`: `customI18n` and provide files in admin:

```json5
  "i18n": "customI18n",
```

```text
admin/customI18n/de/translations.json
admin/customI18n/en/translations.json
```

or

```text
admin/customI18n/de.json
admin/customI18n/en.json
```

The structure of a file corresponds to the following structure

**en.json:**

```json5
{
  i18nText1: "Open",
  i18nText2: "Close",
  "This is a Text": "This is a Text",
}
```

**de.json:**

```json5
{
  i18nText1: "Öffnen",
  i18nText2: "Schließen",
  "This is a Text": "Dies ist ein Text",
}
```

When searching for a translation, the information in the specific field is used to find the property with the text in the files. If the property is not found, the information from the field remains. It is recommended to enter the text in English.

### Provide translation directly in the fields

Translations can be specified in all fields that can contain text. Examples of fields are label, title, tooltip, text, etc.

```json5
   "type": "text",
   "label: {
        "en": "house",
        "de": "Haus"
    }
}
```

### Provide translation directly in the i18n

The translations can also be provided directly as an object in the `i18n` attribute at the top level of the `jsonConfig` object.

When searching for a translation, the information in the specific field is used to find the property with the text in the i18n object.
If the property is not found, the information from the field remains.
It is recommended to enter the text in English.

## Element types

Each element can have [common attributes](#common-attributes-of-controls) and the special attributes belonging to the respective type as follows

### `tabs`

Tabs with items

| Property        | Description                                                                                    |
|-----------------|------------------------------------------------------------------------------------------------|
| `items`         | Object with panels `{"tab1": {}, "tab2": {}...}`                                               |
| `iconPosition`  | `bottom`, `end`, `start` or `top`. Only for panels that has `icon` attribute. Default: `start` |
| `tabsStyle`     | CSS Styles in React format (`marginLeft` and not `margin-left`) for the Mui-Tabs component     |

### `panel`

Tab with items

| Property      | Description                                                                                                                             |
|---------------|-----------------------------------------------------------------------------------------------------------------------------------------|
| `icon`        | tab can have icon (base64 like `data:image/svg+xml;base64,...`) or `jpg/png` images (ends with `.png`)                                  |
| `label`       | Label of tab                                                                                                                            |
| `items`       | Object `{"attr1": {}, "attr2": {}}...`                                                                                                  |
| `collapsable` | only possible as not part of tabs[jsonConfig.json](..%2F..%2F..%2F..%2F..%2FioBroker.ring%2Fadmin%2FjsonConfig.json)                    |
| `color`       | color of collapsable header `primary` or `secondary` or nothing                                                                         |
| `innerStyle`  | CSS Styles for inner div in React format (`marginLeft` and not `margin-left`) for the Panel component. Not used for collapsable panels. |

### `text`

Text component

| Property          | Description                                                                                            |
|-------------------|--------------------------------------------------------------------------------------------------------|
| `maxLength`       | max length of the text in field                                                                        |
| `readOnly`        | read-only field                                                                                        |
| `copyToClipboard` | show copy to clipboard button, but only if disabled or read-only is true                               |
| `trim`            | default is true. Set this attribute to `false` if trim is not desired.                                 |
| `minRows`         | default is 1. Set this attribute to `2` or more if you want to have a textarea with more than one row. |
| `maxRows`         | max rows of textarea. Used only if `minRows` > 1.                                                      |
| `noClearButton`   | if true, the clear button will not be shown (admin >= 6.17.13)                                         |
| `validateJson`    | if true, the text will be validated as JSON                                                            |
| `allowEmpty`      | if true, the JSON will be validated only if the value is not empty                                     |
| `time`            | the value is time in ms or a string. Used only with readOnly flag                                      |
| `translate`       | the value is an i18n key, see below                                                                    |

With `translate: true` the value is a key from the i18n files of the adapter:
- with `readOnly: true` the key is stored and shown translated in the language of the user (like `staticText`, but in a table too)
- without `readOnly` the key in `default` is translated once, when the default is written into the configuration, into the language of the user. From then on it is a normal text, which the user can edit, and it is not translated anymore. In a `table` this applies to the `default` of the column (new rows) and to the rows in `default` of the table. The default is only used if the attribute is not in `native` of `io-package.json`, so do not define it there.

### `number`

| Property | Description   | Remark         |          
|----------|---------------|----------------|
| `min`    | minimal value |                |
| `max`    | maximal value |                |
| `step`   | step          |                |
| `unit`   | unit          | admin >= 7.4.9 |

### `color`

color picker

| Property        | Description                                                    |
|-----------------|----------------------------------------------------------------|
| `noClearButton` | if true, the clear button will not be shown (admin >= 6.17.13) |

### `checkbox`

show checkbox

### `slider`

show slider (only Admin6)

| Property | Description                   |
|----------|-------------------------------|
| `min`    | (default 0)                   |
| `max`    | (default 100)                 |
| `step`   | (default `(max - min) / 100`) |
| `unit`   | Unit of slider                |

### `qrCode`

show data in a QR Code (admin >= 7.0.18)

| Property  | Description                           |
|-----------|---------------------------------------|
| `data`    | the data to be encoded in the QR Code |
| `size`    | size of the QR code                   |
| `fgColor` | Foreground color                      |
| `bgColor` | Background color                      |
| `level`   | QR code level (`L` `M` `Q` `H`)       |

### `ip`

bind address

| Property           | Description                       |
|--------------------|-----------------------------------|
| `listenOnAllPorts` | add 0.0.0.0 to option             |
| `onlyIp4`          | show only IP4 addresses           |
| `onlyIp6`          | show only IP6 addresses           |
| `noInternal`       | do not show internal IP addresses |

### `user`

lect user from system.user. (With color and icon)

| Property | Description     |
|----------|-----------------|
| `short`  | no system.user. |

### `room`

Select room from `enum.room` (With color and icon) - (only Admin6)

| Property          | Description              |
|-------------------|--------------------------|
| `short`           | no `enum.rooms.`         |
| `allowDeactivate` | allow letting room empty |

### `func`

Select function from `enum.func` (With color and icon) - (only Admin6)

| Property          | Description                       |
|-------------------|-----------------------------------|
| `short`           | no `enum.func.`                   |
| `allowDeactivate` | allow letting functionality empty |

### `select`

| Property        | Description                                                                                                    |
|-----------------|----------------------------------------------------------------------------------------------------------------|
| `options`       | object with labels, optional translations, optional grouping and values                                        |
| `multiple`      | Multiple choice select (From 7.6.5)                                                                            |
| `showAllValues` | show item even if no label was found for it (by multiple), default=`true`                                      |
| `format`        | Render format: `"dropdown"` (default) or `"radio"` to display options as radio buttons instead of a dropdown   |
| `horizontal`    | If `true`, radio buttons are shown horizontally (only applies when `format` is `"radio"`) (from v8.3.3)        |

Each option in `options` can have:

| Property      | Description                                                           |
|---------------|-----------------------------------------------------------------------|
| `label`       | Label of the option (can be a string or translatable object)          |
| `value`       | Value of the option                                                   |
| `color`       | Color of the option text                                              |
| `hidden`      | Formula or boolean value to show or hide the option                   |
| `os`          | Show the option only on these operating systems of the host           |
| `notOs`       | Do not show the option on these operating systems of the host         |
| `docker`      | Show the option only if the ioBroker runs (`true`) or not (`false`) in docker |
| `hiddenByAdapters` | Hide the option if at least one of these adapters is installed: `["zigbee"]` |
| `showByAdapters` | Show the option only if at least one of these adapters is installed: `["zigbee"]` |
| `description` | Description shown below the option label (can be translatable)        |
| `icon`        | Icon URL or base64 string to display next to the option (from v8.3.3) |
| `noTranslation` | Do not translate the label of this option                           |

#### Example for `select options`

```json5
[
  {"label": {"en": "option 1"}, "value": 1}, //...
]
```
or
```json
[
   {
      "items": [
         {"label": "Val1", "value": 1},
         {"label": "Val2", "value": 2}
         ],
      "name": "group1"
   },
   {
      "items": [
         {"label": "Val3", "value": 3},
         {"label": "Val4", "value": 4}
      ],
      "name": "group2"
   },
   {"label": "Val5", "value": 5}
]
```

### `autocomplete`

| Property   | Description                                                                                                                      |
|------------|----------------------------------------------------------------------------------------------------------------------------------|
| `options`  | `["value1", "value2", ...]` or `[{"value": "value", "label": "Value1"}, "value2", ...]` (keys and names (values) must be unique) |
| `freeSolo` | Set `freeSolo` to `true`, so the textbox can contain any arbitrary value.                                                        |

Each option in `options` can have `label`, `value`, `color`, `hidden`, `icon` and `noTranslation` (do not translate the label of this option). A value entered as free text is never translated.

### `image`

saves image as a file of the `adapter.X` object or as base64 in attribute

| Property     | Description                                                                                                                            |
|--------------|----------------------------------------------------------------------------------------------------------------------------------------|
| `filename`   | name of file is structure name. In the below example `login-bg.png` is file name for `writeFile("myAdapter.INSTANCE", "login-bg.png")` |
| `accept`     | html accept attribute, like `{ 'image/**': [], 'application/pdf': ['.pdf'] }`, default `{ 'image/*': [] }`                             |
| `maxSize`    | maximal size of file to upload                                                                                                         |
| `base64`     | if true the image will be saved as data-url in attribute, elsewise as binary in file storage                                           |
| `crop`       | if true, allow user to crop the image                                                                                                  |
| `!maxWidth`  |                                                                                                                                        |
| `!maxHeight` |                                                                                                                                        |
| `!square`    | width must be equal to height, or crop must allow only square as shape                                                                 |

#### Example for `image`

```json
  "login-bg.png": {
       "type": "image",
       "accept": "image/png",
       "label": {
         "en": "Upload image"
       },
       "crop": true
     },
     "picture": {
       "type": "image",
       "base64": true,
       "accept": "image/*",
       "label": {
         "en": "Upload image"
       },
       "crop": true
     }
  }
```

### `oauth2`
(admin >= 6.17.18)

Shows OAuth2 Authentication button to get the refresh and access tokens for the adapter.

To use this, you must first provide the OAuth2 data (client ID, secret, etc.) to ioBroker maintenance team, so they can add it to the cloud.

| Property       | Description                                                                                                                                                   |
|----------------|---------------------------------------------------------------------------------------------------------------------------------------------------------------|
| `identifier`      | Oauth2 identifier, like `spotify`, `google`, `dropbox`, `microsoft`                                                                                           |
| `saveTokenIn`     | Optional state name where the token will be saved. Default is `oauth2Tokens`. The path is relative to the adapter instance, like `adapterName.X.oauth2Tokens` |
| `scope`           | Optional scopes divided by space, e.g. `user-read-private user-read-email`                                                                                    |
| `refreshLabel`    | Optional button label for refreshing the token                                                                                                                |
| `ownClientId`     | Optional attribute name where the user's own OAuth Client ID will be stored. If set, an input field for Client ID is shown                                    |
| `ownClientSecret` | Optional attribute name where the user's own OAuth Client Secret will be stored. If set, an input field for Client Secret is shown                             |

#### Example for `oauth2`

```json
  "_oauth2": {
       "type": "oauth2",
       "identifier": "spotify",
       "label": "Get Spotify OAuth2 Token",
       "refreshLabel": "Refresh Spotify OAuth2 Token",
       "icon": "data:image/svg+xml;base64,...",
  }
```
See also [OAUTH2.md](OAUTH2.md) for more information.

### `objectId`

object ID: show it with name, color and icon

| Property       | Description                                                                                                                                                                                                                                                                                                              |
|----------------|--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| `types`        | Desired type: `channel`, `device`, ... (has only `state` by default). It is plural, because `type` is already occupied.                                                                                                                                                                                                  |
| `root`         | [optional] Show only this root object and its children                                                                                                                                                                                                                                                                   |
| `customFilter` | [optional] Cannot be used together with `types` settings. It is an object and not a JSON string.                                                                                                                                                                                                                         |
| `filterFunc`   | [optional] Cannot be used together with `types` settings. It is a function that will be called for every object and must return true or false. Example: `obj.common.type === 'number'`                                                                                                                                   |
| `fillOnSelect` | [optional] Fill other config fields when an object ID is selected. Format: `pathInObject1=>attr1,pathInObject2=>attr2(X)`. Append `(X)` to overwrite non-empty fields. Example: `common.name=>name,common.color=>color(X)` fills the `name` field with the object's name and overwrites `color` with the object's color. |
| `showValue`    | [optional] Show the live value of the selected state with its unit under the field. The value lights up green if it rises and red if it falls, like in the object browser. Works in the columns of a `table` too                                                                                                         |
| `digits`       | [optional] Number of decimal places of the value. Used only with `showValue`                                                                                                                                                                                                                                             |

#### Examples for `customFilter`

##### show only objects with some custom settings

`{common: {custom: true}}`

##### show only objects with sql.0 custom settings (only of the specific instance)

`{common: {custom: 'sql.0'}}`

##### show only objects of adapters `influxdb` or `sql` or `history`

`{common: {custom: '_dataSources'}}`

##### show only objects of custom settings for a specific adapter (all instances)

`{common: {custom: 'adapterName.'}}`

##### show only channels

`{type: 'channel'}`

##### show only channels and devices

`{type: ['channel', 'device']}`

##### show only states of type 'number'

`{common: {type: 'number'}`

##### show only states of type 'number' and 'string'

`{common: {type: ['number', 'string']}`

##### show only states with roles starting from switch

`{common: {role: 'switch'}`

##### show only states with roles starting from `switch` and `button`

`{common: {role: ['switch', 'button']}`

### `password`

This field-type just has an effect on the UI.
Passwords and other sensitive data should be stored encrypted!
To do this, the key must be provided in the io-package.json under [encryptedNative](https://github.com/ioBroker/ioBroker.js-controller#automatically-encryptdecrypt-configuration-fields).
Additionally, you can protect this property from being served to other adapters but `admin` and `cloud` by adding it to `protectedNative` in `io-package.json` file.

| Property    | Description                                                                                             |
|-------------|---------------------------------------------------------------------------------------------------------|
| `repeat`    | repeat password must be compared with password                                                          |
| `visible`   | true if allow viewing the password by toggling the view button (only for a new password while entering) |
| `readOnly`  | the read-only flag. Visible is automatically true if readOnly is true                                   |
| `maxLength` | max length of the text in field                                                                         |

### `instance`

| Property          | Description                                                                                                                                                         |
|-------------------|---------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| `adapter`         | name of adapter. With special name `_dataSources` you can get all adapters with flag `common.getHistory`.                                                           |
| `adapters`        | optional list of adapters as array of strings, that should be shown. If not defined, all adapters will be shown. Only active if `adapter` attribute is not defined. |
| `allowDeactivate` | if true. Additional option "deactivate" is shown                                                                                                                    |
| `onlyEnabled`     | if true. Only enabled instances will be shown                                                                                                                       |
| `long`            | value will look like `system.adapter.ADAPTER.0` and not `ADAPTER.0`                                                                                                 |
| `short`           | value will look like `0` and not `ADAPTER.0`                                                                                                                        |
| `all`             | Add to the options "all" option with value `*`                                                                                                                      |

### `chips`

User can enter the word, and it will be added (see cloud => services => Whitelist). Output is an array if no `delimiter` defined.

| Property    | Description                                                                                                                                                           |
|-------------|-----------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| `delimiter` | if it is defined, so the option will be stored as string with delimiter instead of an array. E.g., by `delimiter=;` you will get `a;b;c` instead of `['a', 'b', 'c']` |

### `alive`

just indication if the instance is alive, and it could be used in "hidden" and "disabled" (will not be saved in config)

Just text with a status LED in front of it: Instance is running, Instance is not running. The LED pops when the instance starts and shakes when it stops.

| Property       | Description                                                                                                                         |
|----------------|-------------------------------------------------------------------------------------------------------------------------------------|
| `instance`     | check if the instance is alive. If not defined, it will be used current instance. You can use `${data.number}` pattern in the text. |
| `textAlive`    | default text is `Instance %s is alive`, where %s will be replaced by `ADAPTER.0`. The translation must exist in i18n files          |
| `textNotAlive` | default text is `Instance %s is not alive`, where %s will be replaced by `ADAPTER.0`. The translation must exist in i18n files      |

### `pattern`

The read-only field with a pattern like 'https://${data.ip}:${data.port}' (will not be saved in config)
Text input with the read-only flag, that shows a pattern.

| Property          | Description           |
|-------------------|-----------------------|
| `copyToClipboard` | if true - show button |
| `pattern`         | my pattern            |

### `sendTo`

Button that sends a request to the current instance (<https://github.com/iobroker-community-adapters/ioBroker.email/blob/master/admin/index_m.html#L128>)

| Property        | Description                                                                                                                                                                                                                                  |
|-----------------|----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| `command`       | (Default `send`)                                                                                                                                                                                                                             |
| `jsonData`      | string - `"{\"subject1\": \"${data.subject}\", \"options1\": {\"host\": \"${data.host}\"}}"`. You can use special variables `data._origin` and `data._originIp` to send to instance the caller URL, like `http://127.0.0.1:8081/admin`.      |
| `data`          | object - `{"subject1": 1, "data": "static"}`. You can specify jsonData or data, but not both.                                                                                                                                                |
| `result`        | `{result1: {en: 'A'}, result2: {en: 'B'}}`. If the instance answers `{result: 'result1'}`, the text of `result1` is shown. A text can be a key of the i18n files of the adapter. Any other result is shown as it is, translated if it is a key of i18n. |
| `error`         | `{error1: {en: 'E'}, error2: {en: 'E2'}}`. The same as `result` for the answer `{error: 'error1'}`.                                                                                                                                   |
| `variant`       | `contained`, `outlined` or nothing. Variant of button.                                                                                                                                                                                       |
| `openUrl`       | if true - open URL in new tab, if response contains attribute `openUrl`, like `{"openUrl": "http://1.2.3.4:80/aaa", "window": "_blank", "saveConfig": true}`. If `saveConfig` is true, the user will be requested to save the configuration. |
| `reloadBrowser` | if true - reload the current browser window, if response contains attribute `reloadBrowser`, like `{"reloadBrowser": true}`.                                                                                                                 |
| `window`        | if `openUrl` is true, this is a name of the new window. Could be overwritten if response consist `window` attribute. `this.props.socket.sendTo(adapterName.instance, command \|\| 'send', data, result => {});`                              |
| `icon`          | if icon should be shown: `auth`, `send`, `web`, `warning`, `error`, `info`, `search`. You can use `base64` icons (like `data:image/svg+xml;base64,...`) or `jpg/png` images (ends with `.png`). (Request via issue if you need more icons)   |
| `useNative`     | if adapter returns a result with `native` attribute it will be used for configuration. If `saveConfig` is true, the user will be requested to save the configuration.                                                                        |
| `showProcess`   | Show spinner while request is in progress                                                                                                                                                                                                    |
| `timeout`       | timeout for request in ms: after it the button reports an error, and an answer of the instance that comes later is dropped. Default: none - the button waits for the answer, at most as long as the connection of the GUI waits (`callbackTimeout` of the socket, 30 s in the ws client of ioBroker, 10 minutes in admin since 8.3.14). |
| `onLoaded`      | execute the button logic once initially                                                                                                                                                                                                      |
| `controlStyle`  | Styles for the button.                                                                                                                                                                                                                       |
| `instance`      | Instance where to send the request to (e.g. `"admin.0"`). Overrides `oContext.instance`. If not defined, the request is sent to the current adapter instance. You can use `${data.number}` pattern in the text.                              |

The button confirms the answer of the instance for a moment: a check mark draws itself on success, a cross on an error. A success without `result`, `openUrl` or `copyDialog` is not confirmed with an "Ok" alert anymore.

If the answer contains `audio` - the URL or a data URL of a sound file, like `{"audio": "data:audio/mpeg;base64,...", "result": "Generated in 2 s"}` - the sound is played under the button with the player of the browser (pause, play again, position, volume), and `result` is shown under the player instead of in an alert. `openUrl` is not opened then, so an adapter can send it as well for older versions of admin, which ignore `audio`. The player closes with its button or with the next click on the button.
The named icons `delete`, `refresh`, `upload` and `play` are animated: `refresh` turns, the upload arrow moves up and a ring turns around `play` while the request runs; the lid of `delete` opens on hover and stays open while the confirmation dialog is shown.

### `setState`

button that sets instance's state

| Property  | Description                                                                                                                       |
|-----------|-----------------------------------------------------------------------------------------------------------------------------------|
| `id`      | `system.adapter.myAdapter.%INSTANCE%.test`, you can use the placeholder `%INSTANCE%` to replace it with the current instance name |
| `ack`     | false (default false)                                                                                                             |
| `val`     | `${data.myText}\_test` or number. Type will be detected automatically from the state type and converting done too                 |
| `okText`  | Alert which will be shown by pressing the button                                                                                  |
| `variant` | `contained`, `outlined`, ''                                                                                                       |

The button shows a check mark for a moment after the state was written (also without `okText`), and a cross on an error.

### `staticText`

Static text like description

| Property       | Description                                                                                                                                                                                                                                                                     |
|----------------|---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| `label`        | multi-language text                                                                                                                                                                                                                                                             |
| `text`         | same as label                                                                                                                                                                                                                                                                   |
| `format`       | `text` (default), `html`, `json` (from admin version 7.8.4)                                                                                                                                                                                                                    |
| `href`         | link. Link could be dynamic like `#tab-objects/customs/${data.parentId}`                                                                                                                                                                                                        |
| `target`       | `_blank` or `_self` or window name. For relative links the default is `_self` and for absolute - `_blank`                                                                                                                                                                       |
| `close`        | if true, the GUI will be closed (used not for JsonConfig in admin, but for dynamic GUI, only if the target is `_self`)                                                                                                                                                          |
| `button`       | show a link as a button                                                                                                                                                                                                                                                         |
| `variant`      | type of button (`outlined`, `contained`, `text`)                                                                                                                                                                                                                                |
| `color`        | color of button (e.g. `primary`)                                                                                                                                                                                                                                                |
| `icon`         | if icon should be shown: `auth`, `send`, `web`, `warning`, `error`, `info`, `search`, `book`, `help`, `upload`. You can use `base64` icons (it starts with `data:image/svg+xml;base64,...`) or `jpg/png` images (ends with `.png`) . (Request via issue if you need more icons) |
| `controlStyle` | CSS Styles in React format for the button or control itself                                                                                                                                                                                                                     |

exactly one of `label` or `text` must be specified - not both

### `staticLink`

| Property       | Description                                                                                                                                                                                                                                                                     |
|----------------|---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| `label`        | multi-language text                                                                                                                                                                                                                                                             |
| `href`         | link. Link could be dynamic like `#tab-objects/customs/${data.parentId}`                                                                                                                                                                                                        |
| `target`       | `_blank` or `_self` or window name. For relative links the default is `_self` and for absolute - `_blank`                                                                                                                                                                       |
| `close`        | if true, the GUI will be closed (used not for JsonConfig in admin, but for dynamic GUI, only if the target is `_self`)                                                                                                                                                          |
| `button`       | show a link as button                                                                                                                                                                                                                                                           |
| `variant`      | type of button (`outlined`, `contained`, `text`)                                                                                                                                                                                                                                |
| `color`        | color of button (e.g. `primary`)                                                                                                                                                                                                                                                |
| `icon`         | if icon should be shown: `auth`, `send`, `web`, `warning`, `error`, `info`, `search`, `book`, `help`, `upload`. You can use `base64` icons (it starts with `data:image/svg+xml;base64,...`) or `jpg/png` images (ends with `.png`) . (Request via issue if you need more icons) |
| `controlStyle` | CSS Styles in React format for the button or control itself                                                                                                                                                                                                                     |
| `format`       | `text` (default), `html`, `json`                                                                                                                                                                                                                                                |

### `staticImage`

| Property                   | Description                                                                                  |
|----------------------------|----------------------------------------------------------------------------------------------|
| `href`                     | optional HTTP link                                                                           |
| `src`                      | name of picture (from admin directory)                                                       |
| `showInDialog`             | if true, a small thumbnail is shown and clicking it opens a dialog with the full-size image  |
| `showInDialogButtonLabel`  | if `showInDialog`, an optional label for a button that also opens the dialog                 |
| `showInDialogSmallSize`    | if `showInDialog`, the height of the small thumbnail in pixels (default 100)                 |

### `table`

table with items that could be deleted, added, moved up, moved down

| Property              | Description                                                                                                                                     |
|-----------------------|-------------------------------------------------------------------------------------------------------------------------------------------------|
| `items`               | `[{"type": see above, "width": px or %, "title": {"en": "header"}, "attr": "name", "filter": false, "sort": true, "default": ""}]`              |
| `noDelete`            | boolean if delete or add disabled, If `noDelete` is false, add, delete and move up/down should work                                             |
| `allowReorder`        | [optional] - if `noDelete` is true, still show the move up/down buttons, so the rows can be reordered but not added or deleted                  |
| `objKeyName`          | (legacy setting, don't use!) - name of the key in `{"192.168.1.1": {delay: 1000, enabled: true}, "192.168.1.2": {delay: 2000, enabled: false}}` |
| `objValueName`        | (legacy setting, don't use!) - name of the value in `{"192.168.1.1": "value1", "192.168.1.2": "value2"}`                                        |
| `allowAddByFilter`    | if add allowed even if filter is set                                                                                                            |
| `showSecondAddAt`     | Number of lines from which the second add button at the bottom of the table will be shown. Default 5                                            |
| `showFirstAddOnTop`   | Show first plus button on top of the first column and not on the left.                                                                          |
| `clone`               | [optional] - if clone button should be shown. If true, the clone button will be shown. If attribute name, this name will be unique.             |
| `export`              | [optional] - if export button should be shown. Export as csv file.                                                                              |
| `import`              | [optional] - if import button should be shown. Import from csv file.                                                                            |
| `uniqueColumns`       | [optional] - specify an array of columns, which need to have unique entries                                                                     |
| `encryptedAttributes` | [optional] - specify an array of columns, which should be encrypted                                                                             |
| `useCardFor`          | [optional] - Breakpoint that will be rendered as cards: ["xs", "sm", "md", "lg", "xl"]                                                          |
| `titleAttribute`      | [optional] - Define the name of the attribute of the item which should be shown as a title of the item in cards mode.                           |
| `compact`             | [optional] - if true, the table will be shown in a compact mode                                                                                 |

The cells of a `text` column with `translate: true` are i18n keys: shown translated with `readOnly`, otherwise the keys in `default` are translated once into texts. See [`text`](#text).

```json
{
    "type": "table",
    "attr": "columns",
    "noDelete": true,
    "allowReorder": true,
    "items": [
        { "type": "checkbox", "attr": "enabled", "title": "Enabled", "width": "20%" },
        { "type": "text", "attr": "name", "title": "Name", "width": "40%", "translate": true },
        { "type": "text", "attr": "desc", "title": "Description", "width": "40%" }
    ],
    "default": [
        { "enabled": true, "name": "First_row", "desc": "this is 100" },
        { "enabled": false, "name": "Second_row", "desc": "this is 200" }
    ]
}
```

`label`, `help`, `tooltip` and `placeholder` of a column are the same in every row, unless they are a pattern: in a cell,
`data` is the row (the whole configuration is `globalData`). The result of the pattern is translated, so it can build an
i18n key from a value of the row. Do not put help texts into the rows themselves: the rows are stored in the configuration,
are not updated with the adapter and new rows do not get them.

```json5
{
    "type": "text",
    "attr": "desc",
    "title": "Command description",
    // i18n keys "help_%DATETIME%", "help_%CLASS%", ... in the translations of the adapter
    "help": "help_${data.cmd}",
    // or with a fallback text for unknown commands:
    // "help": "${{'%DATETIME%': 'help_datetime', '%CLASS%': 'help_class'}[data.cmd] || 'help_other'}"
}
```

### `accordion`

accordion with items that could be deleted, added, moved up, moved down (Admin 6.6.0 and newer)

| Property    | Description                                                                                                                         |
|-------------|-------------------------------------------------------------------------------------------------------------------------------------|
| `items`     | `[{"type": see above, "attr": "name", "default": ""}]` items can be placed like on a `panel` (xs, sm, md, lg and newLine)           |
| `titleAttr` | key of the item's list which should be used as name                                                                                 |
| `titleCheckbox` | [optional] - `attr` of a `checkbox` item of `items` (e.g. `enabled`): it is shown as a checkbox in the header of every section instead of in the section, its `label` is the tooltip. A click on it does not expand the section. An older admin shows the checkbox in the section as before |
| `noDelete`  | boolean if delete or add disabled, If `noDelete` is false, add, delete and move up/down should work                                 |
| `clone`     | [optional] - if clone button should be shown. If true, the clone button will be shown. If attribute name, this name will be unique. |

### `jsonEditor`

Button to open a JSON(5) editor. JSON5 is supported from admin version 5.7.3

The editor dialog has a button "Format JSON" that re-indents the text with 2 spaces (only if the text is valid JSON / JSON5).

| Property               | Description                                                                             |
|------------------------|-----------------------------------------------------------------------------------------|
| `validateJson`         | if false, the text will be not validated as JSON                                        |
| `allowEmpty`           | if true, the JSON will be validated only if the value is not empty                      |
| `json5`                | if JSON5 format allowed (From 7.5.3)                                                    |
| `doNotApplyWithError`  | Do not allow to save the value if error in JSON or JSON5 (From 7.5.3)                   |
| `readOnly`             | Open the editor in read-only mode - editor can be opened but content cannot be modified |

The editor itself does not belong to this library: the host hands it in with the property `AceEditor`
of `JsonConfig` / `JsonConfigComponent`. `react-ace` brings the whole `ace-builds` with it, and it
would otherwise land in every bundle that uses this library, custom components of adapters included,
although only three of the sixty controls ever show an editor. Without it the field falls back to a
plain text area, which can still be read and written.

### `yamlEditor`

Button to open a YAML editor with syntax validation. (From admin version 7.7.30)

| Property               | Description                                                                             |
|------------------------|-----------------------------------------------------------------------------------------|
| `validateYaml`         | if false, the text will be not validated as YAML                                        |
| `allowEmpty`           | if true, the YAML will be validated only if the value is not empty                      |
| `doNotApplyWithError`  | Do not allow to save the value if error in YAML                                         |
| `readOnly`             | Open the editor in read-only mode - editor can be opened but content cannot be modified |

### `language`

select language

| Property | Description                                                                                                          |
|----------|----------------------------------------------------------------------------------------------------------------------|
| `system` | allow the usage of the system language from `system.config` as default (will have an empty string value if selected) |

### `certificate`

| Property   | Description                                                                            |
|------------|----------------------------------------------------------------------------------------|
| `certType` | on of: `public`, `private`, `chained`. But from 6.4.0 you can use `certificates` type. |

### `certificates`

it is a universal type that manages `certPublic`, `certPrivate`, `certChained` and `leCollection` attributes for you.
Example:

```json
{
  "_certs": {
    "type": "certificates",
    "newLine": true,
    "hidden": "!data.secure",
    "sm": 12
  }
}
```

### `certCollection`

select a certificate collection or just use all collections or don't use let's encrypt at all.

| Property           | Description                        |
|--------------------|------------------------------------|
| `leCollectionName` | name of the certificate collection |

### `credential`

select a credential from the central credential storage. The credentials can be managed in the admin settings
(Settings → Credentials), and the adapter configuration only stores the ID of the selected credential
(like `system.credentials.anthropic`) in the given attribute.

Unless `disableCreation` is set, a **➕ button** is shown next to the selector that opens a small "Add credential"
dialog right there — similar to the admin dialog. It offers templates (with icons) filtered by `credentialType`
(e.g. Anthropic / ChatGPT / Google Gemini for `ai`, plus the generic "Login & password", "Key" and "Login & private key" templates).
The chosen template defines the form, a proposed name and the icon; the secret fields are encrypted with the
system secret on save. The newly created credential is stored as `system.credentials.<name>` and is selected
immediately.

| Property          | Description                                                                                                          |
|-------------------|----------------------------------------------------------------------------------------------------------------------|
| `credentialType`  | show only credentials of this type: `email`, `cloud`, `ai`, `aws`, `azure` or `custom`. If not defined, all credentials are listed |
| `disableCreation` | if `true`, hide the ➕ button so the user can only pick an existing credential (no creation at this place)            |

Example:

```json
{
  "credentialId": {
    "type": "credential",
    "credentialType": "email",
    "label": "E-Mail account",
    "disableCreation": false,
    "sm": 6
  }
}
```

Every credential has one of these forms:

- `login`: `login` and `password`
- `key`: a single `key`, e.g. an API key
- `aws`: `accessKeyId`, `secretAccessKey` and `region`
- `azure`: `subscriptionKey` and `region`
- `privateKey`: `login` and `privateKey`, e.g. for SSH or a service account. The private key keeps its line breaks.
  Escaped line breaks (`\n`), as in a JSON key file, are converted.

In the adapter, read and decrypt the credential
with `@iobroker/adapter-core`:

```typescript
import { Credentials } from '@iobroker/adapter-core';

const cred = await Credentials.getCredentials<Credentials.LoginPasswordCredentials>(this, this.config.credentialId);
// cred.values.login, cred.values.password (already decrypted)
// or for the key form: Credentials.KeyCredentials -> cred.values.key
```

### `custom`

only Admin6

| Property      | Description                                                                                                                    |
|---------------|--------------------------------------------------------------------------------------------------------------------------------|
| `name`        | Component name that will be provided via props, like `ComponentInstancesEditor`                                                |
| `url`         | Location of the component                                                                                                      |
| `i18n`        | true if `i18n/xx.json` files are located in the same directory as component, or translation object `{"text1": {"en": Text1"}}` |
| `bundlerType` | If module written with TypeScript, set it to `module`. From Admin 7.5.x                                                        |

Or a web component of [`@iobroker/web-components`](https://github.com/ioBroker/web-components) - then `name`, `url`,
`i18n` and `guiApi` are not used, see [Web component](#web-component):

| Property       | Description                                                                                                            |
|----------------|------------------------------------------------------------------------------------------------------------------------|
| `webComponent` | The manifest file of the component, like `webcomponents/my-editor.json`. Resolved like `url`                           |
| `settings`     | optional: the values of the settings of its manifest, like `{ "oid": "${data.stateId}", "decimals": 1 }`               |
| `height`       | optional: height of the element, a number in px or a CSS length. `size.height` of the manifest if not set, else 200 px |

#### Example for url

- `custom/customComponents.js`: in this case the files will be loaded from `/adapter/ADAPTER_NAME/custom/customComponents.js`
- `https://URL/myComponent`: direct from URL
- `./adapter/ADAPTER_NAME/custom/customComponent.js`: in this case the files will be loaded from `/adapter/ADAPTER_NAME/custom/customComponents.js`

### `datePicker`

allow the user to select a date input the UI format comes from the configured

### `timePicker`

allow the user to select a date input the returned string is a parseable date string or of format `HH:mm:ss`

| Property       | Description                                                                                          |
|----------------|------------------------------------------------------------------------------------------------------|
| `format`       | format passed to the date picker defaults to `HH:mm:ss`                                              |
| `views`        | Configure which views should be shown to the users. Defaults to `['hours', 'minutes', 'seconds']`    |
| `timeSteps`    | Represent the available time steps for each view. Defaults to `{ hours: 1, minutes: 5, seconds: 5 }` |
| `returnFormat` | `fullDate` or `HH:mm:ss`. Defaults to full date for backward compatibility reasons.                  |

### `divider`

horizontal line

| Property | Description                                                       |
|----------|-------------------------------------------------------------------|
| `height` | optional height: a number in pixels or any CSS length, like `1px` |
| `color`  | optional divider color: any CSS color, or `primary`, `secondary`  |

### `header`

| Property | Description  |
|----------|--------------|
| `text`   |              |
| `size`   | 1-5 => h1-h5 |

### `cron`

Shows CRON settings. You have 3 options:
- `simple` - shows simple CRON settings
- `complex` - shows CRON with "minutes", "seconds" and so on
- none of `simple` or `complex` - User can switch between simple and complex in the dialog

| Property  | Description                                   |
|-----------|-----------------------------------------------|
| `complex` | show CRON with "minutes", "seconds" and so on |
| `simple`  | show simple CRON settings                     |

### `fileSelector`
Select a file from one folder as a drop-down menu. And if you want, you can upload a new file to this folder.

only Admin6

| Property     | Description                                                                                                                                                                                              |
|--------------|----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| `pattern`    | File extension pattern. Allowed `**/*.ext` to show all files from subfolders too, `*.ext` to show from root folder or `folderName/*.ext` to show all files in sub-folder `folderName`. Default `**/*.*`. Several patterns are separated by `\|`, e.g. `ttsVoices/*.onnx\|ttsVoices/*.json`. |
| `multipleUpload` | [optional] Allow uploading several files at once. The selected value stays one file; after the upload, the first uploaded file that matches the first pattern is selected. |
| `fileTypes`  | [optional] type of files: `audio`, `image`, `text`                                                                                                                                                       |
| `objectID`   | Object ID of type `meta`. You can use special placeholder `%INSTANCE%`: like `myAdapter.%INSTANCE%.files`                                                                                                |
| `upload`     | path, where the uploaded files will be stored. Like `folderName`. If not defined, no upload field will be shown. To upload in the root, set this field to `/`.                                           |
| `refresh`    | Show refresh button near the select.                                                                                                                                                                     |
| `maxSize`    | max file size (default 2MB)                                                                                                                                                                              |
| `withFolder` | show folder name even if all files in same folder                                                                                                                                                        |
| `delete`     | Allow deletion of files                                                                                                                                                                                  |
| `noNone`     | Do not show `none` option                                                                                                                                                                                |
| `noSize`     | Do not show size of files                                                                                                                                                                                |

### `file`
Input field with file selector. It will be shown as a text field with a button aside to open the dialog. 
only Admin6.

| Property            | Description                                                                              |
|---------------------|------------------------------------------------------------------------------------------|
| `disableEdit`       | if user can manually enter the file name and not only through select dialog              |
| `limitPath`         | limit selection to one specific object of type `meta` and following path (not mandatory) |
| `filterFiles`       | like `['png', 'svg', 'bmp', 'jpg', 'jpeg', 'gif']`                                       |
| `allowUpload`       | allowed upload of files                                                                  |
| `allowDownload`     | allowed download of files (default true)                                                 |
| `allowCreateFolder` | allowed creation of folders                                                              |
| `allowView`         | allowed tile view (default true)                                                         |
| `showToolbar`       | show toolbar (default true)                                                              |
| `selectOnlyFolders` | user can select only folders (e.g. for upload path)                                      |
| `trim`              | trim the file name                                                                       |

### `diskSelector`
Selects a file or a folder on the disk of the host where the instance runs, and stores its absolute path, e.g. `/opt/iobroker/iobroker-data/myAdapter.0/certs/key.pem`.
It is shown as a text field with a button aside that opens a dialog to browse the folders.

`fileSelector` and `file` select files of the ioBroker file storage; `diskSelector` selects real files on the disk, e.g. certificates, a serial device configuration or a folder for backups.

- The host lists the folders with the rights of the user ioBroker runs as (normally `iobroker`): what this user may not read is not shown, and folders it may not enter neither.
- It is always the disk of the host of the instance, also if admin runs on another host.
- Requires a js-controller with the feature `CONTROLLER_READ_DISK_DIR` on that host, and a user with the permission for `cmdExec` (administrators). Otherwise the dialog says why, and the path can still be typed (unless `disableEdit`).
- With `root` nothing above that folder can be selected, also not through `..` or a symbolic link. The adapter must still check the path it gets, as the configuration can be changed in other ways too.

| Property      | Description                                                                                                                                                                                                                                                        |
|---------------|--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| `mode`        | `file` (default) or `folder`                                                                                                                                                                                                                                       |
| `root`        | Folder above which nothing can be selected: an absolute path on the host. It may start with `%DATA_DIR%` (`iobroker-data`), `%INSTANCE_DATA_DIR%` (`iobroker-data/<adapter>.<instance>`), `%IOBROKER_DIR%` (e.g. `/opt/iobroker`) or `%HOME%` (home of the user ioBroker runs as). `%INSTANCE%` is replaced with the number of the instance. Default: the whole disk (on Windows starting with the drives) |
| `pattern`     | Patterns of the files to show, e.g. `*.pem` or `*.pem;*.crt` (case-insensitive). Only in the `file` mode                                                                                                                                                           |
| `showHidden`  | Show the files and folders whose names start with a dot                                                                                                                                                                                                            |
| `disableEdit` | The path can only be selected in the dialog, not typed. Default: `true` if `root` is set, else `false`                                                                                                                                                             |
| `placeholder` | Placeholder of the text field                                                                                                                                                                                                                                      |

```json
{
    "certFile": {
        "type": "diskSelector",
        "label": "Certificate",
        "root": "%INSTANCE_DATA_DIR%",
        "pattern": "*.pem;*.crt"
    },
    "backupFolder": {
        "type": "diskSelector",
        "mode": "folder",
        "label": "Folder for the backups"
    }
}
```

In the dialog a click selects an entry and a double click opens a folder or takes a file; the arrow at a folder opens it with one click.

### `imageSendTo`

shows the image received from the backend as base64 string

| Property           | Description                                                                                                                                                                                                     |
|--------------------|-----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| `width`            | width of QR code in px                                                                                                                                                                                          |
| `height`           | height of QR code in px                                                                                                                                                                                         |
| `command`          | sendTo command                                                                                                                                                                                                  |
| `jsonData`         | string - `{"subject1": "${data.subject}", "options1": {"host": "${data.host}"}}`. This data will be sent to backend                                                                                             |
| `data`             | object - `{"subject1": 1, "data": "static"}`. You can specify jsonData or data, but not both. This data will be sent to backend if jsonData is not defined.                                                     |
| `sendFirstByClick` | show image first when clicked. `true` - standard text (Click to show) or specific text                                                                                                                          |
| `instance`         | Instance where to send the request to (e.g. `"admin.0"`). Overrides `oContext.instance`. If not defined, the request is sent to the current adapter instance. You can use `${data.number}` pattern in the text. |

#### Example of code in back-end for `imageSendTo`

```js
adapter.on("message", (obj) => {
  if (obj.command === "send") {
    const QRCode = require("qrcode");
    QRCode.toDataURL(
      "3ca4234a-fd81-fdb8-5584-08c732f70e4d",
      (err, url) =>
        obj.callback && adapter.sendTo(obj.from, obj.command, url, obj.callback)
    );
  }
});
```

### `qrCodeSendTo`

Sends a command to the adapter instance and displays the response string as a QR code.
The backend must return a plain string (the data to encode).

| Property           | Description                                                                                                                                                                                                      |
|--------------------|------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| `command`          | sendTo command (default: `"send"`)                                                                                                                                                                               |
| `alsoDependsOn`    | array of attribute names — the QR code is refreshed whenever any of these attributes change                                                                                                                      |
| `jsonData`         | string - `{"subject1": "${data.subject}", "options1": {"host": "${data.host}"}}`. This data will be sent to backend                                                                                              |
| `data`             | object - `{"subject1": 1, "data": "static"}`. You can specify jsonData or data, but not both. This data will be sent to backend if jsonData is not defined.                                                      |
| `sendFirstByClick` | load QR code only after a click. `true` — standard text ("Click to show") or a custom string/translation object used as the button label                                                                         |
| `size`             | size of the QR code in px                                                                                                                                                                                        |
| `fgColor`          | foreground color (default: `"#000000"`)                                                                                                                                                                          |
| `bgColor`          | background color (default: `"#ffffff"`)                                                                                                                                                                          |
| `level`            | error correction level: `L`, `M`, `Q`, or `H` (default: `L`)                                                                                                                                                     |
| `instance`         | Instance where to send the request to (e.g. `"admin.0"`). Overrides `oContext.instance`. If not defined, the request is sent to the current adapter instance. You can use `${data.number}` pattern in the text.  |

#### Example of code in back-end for `qrCodeSendTo`

```js
adapter.on("message", (obj) => {
    if (obj.command === "send") {
        // return the string to be encoded in the QR code
        obj.callback && adapter.sendTo(obj.from, obj.command, "https://example.com/pair?token=abc123", obj.callback);
    }
});
```

### `iframe`

Shows an iframe with the specified URL. (from Admin 7.7.28)

| Property          | Description                                                                              |
|-------------------|------------------------------------------------------------------------------------------|
| `url`             | URL to display in the iframe. If defined, it will be static element                      |
| `allowFullscreen` | Allow fullscreen mode (default: `false`)                                                 |
| `sandbox`         | Sandbox attributes for security restrictions (e.g., `"allow-same-origin allow-scripts"`) |
| `loading`         | Lazy loading: `lazy` or `eager` (default: `lazy`)                                        |
| `frameBorder`     | Frame border width (default: `0`)                                                        |
| `reloadOnShow`    | Reload iframe when it becomes visible in the viewport                                    |

#### Example for `iframe`

```json
{
  "type": "iframe",
  "url": "https://example.com",
  "allowFullscreen": true,
  "sandbox": "allow-same-origin allow-scripts",
  "loading": "lazy",
  "reloadOnShow": false
}
```

### `iframeSendTo`

Shows an iframe with a URL received from the backend. (from Admin 7.7.28)

| Property   | Description                                                                                                                                                                                                      |
|------------|------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| `command`  | sendTo command                                                                                                                                                                                                   |
| `jsonData` | string - `{"subject1": "${data.subject}", "options1": {"host": "${data.host}"}}`. This data will be sent to backend                                                                                              |
| `data`     | object - `{"subject1": 1, "data": "static"}`. You can specify jsonData or data, but not both. This data will be sent to backend if jsonData is not defined.                                                      |
| `instance` | Instance where to send the request to (e.g. `"admin.0"`). Overrides `oContext.instance`. If not defined, the request is sent to the current adapter instance. You can use `${data.number}` pattern in the text.  |

The backend must return a URL as a string.

#### Example for `iframeSendTo`

```json
{
  "type": "iframeSendTo",
  "command": "getUrl",
  "jsonData": "{\"param\": \"${data.value}\"}",
  "height": 600
}
```

#### Example of code in back-end for `iframeSendTo`

```js
adapter.on("message", (obj) => {
  if (obj.command === "getUrl") {
    const url = "https://example.com?param=" + obj.message.param;
    adapter.sendTo(obj.from, obj.command, url, obj.callback);
  }
});
```

### `selectSendTo`

Shows the drop-down menu with the given from the instance values.

| Property        | Description                                                                                                                                                                                                      |
|-----------------|------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| `command`       | sendTo command                                                                                                                                                                                                   |
| `jsonData`      | string - `{"subject1": "${data.subject}", "options1": {"host": "${data.host}"}}`. This data will be sent to the backend                                                                                          |
| `data`          | object - `{"subject1": 1, "data": "static"}`. You can specify jsonData or data, but not both. This data will be sent to the backend if jsonData is not defined.                                                  |
| `manual`        | allow manual editing. Without drop-down menu (if instance is offline). Default `true`.                                                                                                                           |
| `multiple`      | Multiple choice select                                                                                                                                                                                           |
| `showAllValues` | show item even if no label was found for it (by multiple), default=`true`                                                                                                                                        |
| `noTranslation` | do not translate label of selects. To use this option, your adapter must implement message handler.The result of command must be an array in form `[{"value": 1, "label": "one"}, ...]`                          |
| `alsoDependsOn` | by change of which attributes, the command must be resent                                                                                                                                                        |
| `instance`      | Instance where to send the request to (e.g. `"admin.0"`). Overrides `oContext.instance`. If not defined, the request is sent to the current adapter instance. You can use `${data.number}` pattern in the text.  |

If the instance is not alive, or gives no answer that is a list, the control shows a text field (with `manual: true`, the default), so the value stays editable.

The backend handler can return items with an optional `description` field: `[{"value": 1, "label": "one", "description": "Some hint"}, ...]`. The description is shown below the label in the dropdown.
An item with `"noTranslation": true` is shown as it is, even if `noTranslation` of the control is not set: `[{"value": "abc", "label": "My device", "noTranslation": true}, ...]`.

#### Example of code in back-end for `selectSendTo`

```js
adapter.on("message", (obj) => {
  if (obj) {
    switch (obj.command) {
      case "command":
        if (obj.callback) {
          try {
            const { SerialPort } = require("serialport");
            if (SerialPort) {
              // read all found serial ports
              SerialPort.list()
                .then((ports) => {
                  adapter.log.info(`List of port: ${JSON.stringify(ports)}`);
                  adapter.sendTo(
                    obj.from,
                    obj.command,
                    ports.map((item) => ({
                      label: item.path,
                      value: item.path,
                    })),
                    obj.callback
                  );
                })
                .catch((e) => {
                  adapter.sendTo(obj.from, obj.command, [], obj.callback);
                  adapter.log.error(e);
                });
            } else {
              adapter.log.warn("Module serialport is not available");
              adapter.sendTo(
                obj.from,
                obj.command,
                [{ label: "Not available", value: "" }],
                obj.callback
              );
            }
          } catch (e) {
            adapter.sendTo(
              obj.from,
              obj.command,
              [{ label: "Not available", value: "" }],
              obj.callback
            );
          }
        }

        break;
    }
  }
});
```

### `autocompleteSendTo`

Shows autocomplete control with the given from the instance values.

| Property        | Description                                                                                                                                                                                                     |
|-----------------|-----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| `command`       | sendTo command                                                                                                                                                                                                  |
| `jsonData`      | string - `{"subject1": "${data.subject}", "options1": {"host": "${data.host}"}}`. This data will be sent to the backend                                                                                         |
| `data`          | object - `{"subject1": 1, "data": "static"}`. You can specify jsonData or data, but not both. This data will be sent to the backend if jsonData is not defined.                                                 |
| `freeSolo`      | Set `freeSolo` to `true`, so the textbox can contain any arbitrary value.                                                                                                                                       |
| `options`       | Options, which are always shown, in addition to the result of the command: `["value1", {"value": "value2", "label": "Value2"}, ...]`                                                                            |
| `noTranslation` | do not translate the labels of the options                                                                                                                                                                      |
| `alsoDependsOn` | by change of which attributes, the command must be resent                                                                                                                                                       |
| `maxLength`     | max length of the text in field                                                                                                                                                                                 |
| `instance`      | Instance where to send the request to (e.g. `"admin.0"`). Overrides `oContext.instance`. If not defined, the request is sent to the current adapter instance. You can use `${data.number}` pattern in the text. |

To use this option, your adapter must implement a message handler:

The result of command must be an array in form `["value1", {"value": "value2", "label": "Value2"}, ...]` (keys and names (values) must be unique).
An item with `"noTranslation": true` is shown as it is: `{"value": "abc", "label": "My device", "noTranslation": true}`. The options from `options` can have `noTranslation` too. A value entered as free text is never translated.
See `selectSendTo` for handler example

### `textSendTo`

Shows readonly control with the given from the instance values.

| Property          | Description                                                                                                                                                                                                      |
|-------------------|------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| `container`       | `div`, `text`, `html`                                                                                                                                                                                            |
| `copyToClipboard` | if true - show button                                                                                                                                                                                            |
| `alsoDependsOn`   | by change of which attributes, the command must be resent                                                                                                                                                        |
| `command`         | sendTo command                                                                                                                                                                                                   |
| `jsonData`        | string - `{"subject1": "${data.subject}", "options1": {"host": "${data.host}"}}`. This data will be sent to the backend                                                                                          |
| `data`            | object - `{"subject1": 1, "data": "static"}`. You can specify jsonData or data, but not both. This data will be sent to the backend if jsonData is not defined.                                                  |
| `instance`        | Instance where to send the request to (e.g. `"admin.0"`). Overrides `oContext.instance`. If not defined, the request is sent to the current adapter instance. You can use `${data.number}` pattern in the text.  |

To use this option, your adapter must implement a message handler:
The result of command must be a string or object with the following parameters:

```json5
{
  text: "text to show", // mandatory
  style: { color: "red" }, // optional
  icon: "search", // optional. It could be base64 or link to an image in the same folder as jsonConfig.json file
  // possible predefined names: edit, rename, delete, refresh, add, search, unpair, pair, identify, play, stop, pause, forward, backward, next, previous, lamp, backlight, dimmer, socket, settings, group, user, qrcode, connection, no-connection, visible
  iconStyle: { width: 30 }, // optional
}
```

#### Example for `textSendTo`

```js
adapter.on("message", (obj) => {
  if (obj) {
    switch (obj.command) {
      case "command":
        obj.callback &&
          adapter.sendTo(
            obj.from,
            obj.command,
            "Received " + JSON.stringify(obj.message),
            obj.callback
          );
        // or with style
        obj.callback &&
          adapter.sendTo(
            obj.from,
            obj.command,
            {
              text: "Received " + JSON.stringify(obj.message),
              style: { color: "red" },
              icon: "search",
              iconStyle: { width: 30 },
            },
            obj.callback
          );
        // or as html
        obj.callback &&
          adapter.sendTo(
            obj.from,
            obj.command,
            `<div style="color: green">${JSON.stringify(obj.message)}</div>`,
            obj.callback
          );
        break;
    }
  }
});
```

### `coordinates`

Determines current location and used `system.config` coordinates if not possible in form `latitude,longitude`

| Property        | Description                                                                                                                                                            |
|-----------------|------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| `divider`       | divider between latitude and longitude. Default "," (Used if longitudeName and latitudeName are not defined)                                                           |
| `autoInit`      | init field with current coordinates if empty                                                                                                                           |
| `longitudeName` | if defined, the longitude will be stored in this attribute, divider will be ignored                                                                                    |
| `latitudeName`  | if defined, the latitude will be stored in this attribute, divider will be ignored                                                                                     |
| `useSystemName` | if defined, the checkbox with "Use system settings" will be shown and latitude, longitude will be read from `system.config`, a boolean will be saved to the given name |
| `map`           | show the position on an OpenStreetMap under the fields. A click on the map or dragging the marker sets the position (From 10.1.16)                                      |
| `mapHeight`     | height of the map in pixels. Default 300 (From 10.1.16)                                                                                                                 |
| `mapZoom`       | zoom level the map starts with: 1 - the whole world, 18 - a house. Default 13 (From 10.1.16)                                                                            |
| `mapStyle`      | colors of the map: `standard` - as on openstreetmap.org (default), `dark` - darkened, `grey` - grey tones, `auto` - darkened only in a dark theme (From 10.1.17)        |
| `readOnly`      | only show the position: the fields cannot be edited, the buttons are hidden and the map does not change the position. Shows the data as they are now (From 10.1.16)    |

The map does not belong to this library: the host hands it in with the property `OsmMap` of `JsonConfig` /
`JsonConfigComponent`, best as `React.lazy(() => import('./OsmMap'))`, so that `leaflet` is only loaded when a
map is really shown. It gets the props `OsmMapProps` (`position`, `center`, `zoom`, `onChange`, `mapStyle`,
`themeType`, `style`); without `onChange` it is read-only. `test-gui/src/OsmMap.tsx` is an implementation with `leaflet`.
Without a map from the host, only a link to the position on openstreetmap.org is shown.

```json
"position": {
    "type": "coordinates",
    "label": "Position",
    "longitudeName": "longitude",
    "latitudeName": "latitude",
    "map": true
}
```

### `interface`

Select the interface of the host, where the instance runs

| Property         | Description                                                    |
|------------------|----------------------------------------------------------------|
| `ignoreLoopback` | do not show loopback interface (127.0.0.1)                     |
| `ignoreInternal` | do not show internal interfaces (normally it is 127.0.0.1 too) |

### `license`

It shows the license information if not already accepted. One of attributes `texts` or `licenseUrl` must be defined. When the license is accepted, the defined configuration attribute will be set to `true`.

| Property     | Description                                                                                                |
|--------------|------------------------------------------------------------------------------------------------------------|
| `texts`      | array of paragraphs with texts, which will be shown each as a separate paragraph                           |
| `licenseUrl` | URL to the license file (e.g. <https://raw.githubusercontent.com/ioBroker/ioBroker.docs/master/LICENSE>)   |
| `title`      | Title of the license dialog                                                                                |
| `agreeText`  | Text of the agreed button                                                                                  |
| `checkBox`   | If defined, the checkbox with the given name will be shown. If checked, the agreed button will be enabled. |

### `checkDocker`
- (admin >= 7.7.2) initial implementation

Special component to check if Docker is installed and running.
If docker is installed, a checkbox will be shown to allow the usage of docker.

Docker is checked on the host the instance runs on, which is not necessarily the host of admin. Admin asks the
js-controller of that host, which needs the feature `CONTROLLER_CHECK_DOCKER`; the check is then done by the
`@iobroker/plugin-docker` of the adapter. So the Docker the instance uses is checked: if the adapter names a Docker
connection in `iobDockerApi` of its plugin config (`common.plugins.docker` in `io-package.json`), e.g. one of
`system.docker` on a NAS, that connection is checked. A template like `"iobDockerApi": "${config.dockerApi}"`, which
lets the user choose the connection in the instance settings, is resolved as when the instance starts (with
`@iobroker/plugin-docker` 1.3.0 or later in the adapter). The control checks once, when it is shown, with the saved
settings of the instance: a connection that was just chosen but not saved yet is not the one that is checked.

If the js-controller of the admin host cannot check it - an older js-controller, or an adapter without the plugin -
admin checks the Docker of its host itself, as an older admin always does. If Docker cannot be checked on another
host - e.g. the host is not running or its js-controller is too old - the checkbox stays usable and the reason is
shown, as Docker is unknown there and not necessarily missing.

An adapter that lets the user choose Docker with another control, e.g. a `select` between Docker and an external
server, sets `noCheckbox`: then only the label and the state are shown, e.g. `frigate: Docker version 29.9.2, api
version: 1.56`, or in orange why Docker is not available or cannot be checked. The value of `attr` is not used then,
so an attribute starting with `_` is enough, which is not saved. An older admin ignores `noCheckbox` and shows the
checkbox; set `disabled: true` as well, so it cannot be clicked there.

| Property      | Description                                                                                                                                                    |
|---------------|----------------------------------------------------------------------------------------------------------------------------------------------------------------|
| `hideVersion` | If the information about docker version or error should be hidden (e.g. if used more than one such element on the page the error or version will be shown once |
| `noCheckbox`  | Show only the state of Docker, without the checkbox. `hideVersion` is ignored then                                                                             |

### `checkLicense`

Very special component to check the license online. It's required exactly `license` and `useLicenseManager` properties in native.

| Property  | Description   |
|-----------|---------------|
| `uuid`    | Check UUID    |
| `version` | Check version |

### `uuid`

Show iobroker UUID

### `port`

Special input for ports. It checks automatically if the port is used by other instances and shows a warning

| Property | Description                                                                                                                   |
|----------|-------------------------------------------------------------------------------------------------------------------------------|
| `min`    | minimal allowed port number. It could be 0. And if the value is then zero, the check if the port is occupied will not happen. |

### `state`

- (admin >= 7.1.0) Show control or information from the state
- (admin >= 7.6.4) attributes `showEnterButton` and `setOnEnterKey`

| Property          | Description                                                                                                                                                                                          |
|-------------------|------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| `oid`             | Which object ID should be taken for the controlling. The ID is without `adapter.X.` prefix                                                                                                           |
| `system`          | If true, the state will be taken from `system.adapter.X.` and not from `adapter.X`                                                                                                                   |
| `foreign`         | The `oid` is absolute and no need to add `adapter.X` or `system.adapter.X.` to oid                                                                                                                   |
| `control`         | How the value of the state should be shown: `text`, `html`, `input`, `slider`, `select`, `button`, `switch`, `number`                                                                                |
| `controlled`      | If true, the state will be shown as switch, select, button, slider or text input. Used only if no control property is defined                                                                        |
| `unit`            | Add unit to the value                                                                                                                                                                                |
| `trueText`        | this text will be shown if the value is true                                                                                                                                                         |
| `trueTextStyle`   | Style of the text if the value is true                                                                                                                                                               |
| `falseText`       | this text will be shown if the value is false or if the control is a "button"                                                                                                                        |
| `falseTextStyle`  | Style of the text if the value is false or if the control is a "button"                                                                                                                              |
| `trueImage`       | This image will be shown if the value is true                                                                                                                                                        |
| `falseImage`      | This image will be shown if the value is false or if the control is a "button"                                                                                                                       |
| `min`             | Minimum value for control type slider or number                                                                                                                                                      |
| `max`             | Maximum value for control type slider or number                                                                                                                                                      |
| `step`            | Step value for control type slider or number                                                                                                                                                         |
| `controlDelay`    | delay in ms for slider or number                                                                                                                                                                     |
| `variant`         | Variant of button: `contained`, `outlined`, `text`                                                                                                                                                   |
| `readOnly`        | Defines if the control is read-only                                                                                                                                                                  |
| `narrow`          | Normally the title and value are shown on the left and right of the line. With this flag, the value will appear just after the label                                                                 |
| `blinkOnUpdate`   | Value should blink when updated (true or color)                                                                                                                                                      |
| `size`            | Font size: small, normal, large or number                                                                                                                                                            |
| `addColon`        | Add to label the colon at the end if not exist in label                                                                                                                                              |
| `labelIcon`       | Base64 icon for label                                                                                                                                                                                |
| `buttonValue`     | Optional value, that will be sent for button                                                                                                                                                         |
| `showEnterButton` | Show SET button. The value in this case will be sent only when the button is pressed. You can define the text of the button. Default text is "Set" (Only for "input", "number" or "slider")          |
| `setOnEnterKey`   | The value in this case will be sent only when the "Enter" button is pressed. It can be combined with `showEnterButton`                                                                               |
| `options`         | Options for `select` in form `["value1", "value2", ...]` or `[{"value": "value", "label": "Value1", "color": "red"}, "value2", ...]`. If not defiled, the `common.states` in the object must exist.  |
| `digits`          | Number of decimal places to display for numeric values in `text`/`html` mode (e.g. `2` turns `230.2764537654374` into `230.28`)                                                                      |
| `ack`             | Write the value as acknowledged. A control writes a command by default (`false`), so that the adapter reacts to it                                                                                   |
| `highlight`       | Highlight the line on mouse over                                                                                                                                                                     |

### `staticInfo`

Shows static information in preformatted form, like "Title: value unit" (admin >= 7.3.3)
This control is used mostly in dynamic forms 

| Property            | Description                                                                                                                                     |
|---------------------|-------------------------------------------------------------------------------------------------------------------------------------------------|
| `data`              | Value to be shown                                                                                                                               |
| `label`             | Label for the value (could be multi-language)                                                                                                   |
| `unit`              | (optional) unit (could be multi-language)                                                                                                       |
| `narrow`            | (optional) Normally the title and value are shown on the left and right of the line. With this flag, the value will appear just after the label |
| `addColon`          | (optional) Add to label the colon at the end if not exist in label                                                                              |
| `blinkOnUpdate`     | (optional) Value should blink when updated (true or color)                                                                                      |
| `blink`             | (optional) Value should blink continuously (true or color)                                                                                      |
| `styleLabel`        | (optional) React CSS Styles                                                                                                                     |
| `styleValue`        | (optional) React CSS Styles                                                                                                                     |
| `styleUnit`         | (optional) React CSS Styles                                                                                                                     |
| `copyToClipboard`   | (optional) Show copy to clipboard button for value                                                                                              |
| `labelIcon`         | (optional) base64 icon for label                                                                                                                |
| `size`              | (optional) font size: small, normal, large or number                                                                                            |
| `highlight`         | (optional) Highlight line on mouse over                                                                                                         |
| `booleanAsCheckbox` | (optional) Show boolean values as checkbox                                                                                                      |

### `infoBox`

Shows closable static text with optional title and icon. (From admin >= 7.6.19)

| Property       | Description                                                   |
|----------------|---------------------------------------------------------------|
| `text`         | Text to be shown                                              |
| `title`        | (optional) title for info box                                 |
| `boxType`      | (optional) `warning`, `info`, `error`, `ok`. (Default `info`) |
| `closeable`    | (optional) If the box is closeable (Default `true`)           |
| `iconPosition` | (optional) `top`, `middle`  (Default `middle`)                |
| `closed`       | (optional) Will be shown as closed at the beginning           |

### `deviceManager`

show device manager. For that, the adapter must support device manager protocol. See iobroker/dm-utils.

| Property     | Description                                                    |
|--------------|----------------------------------------------------------------|
| `smallCards` | (optional) Show small device cards in the device manager       |

Here is an example of how to show the device manager in a tab:

```json5
{
    //...
    "_deviceManager": {
        "type": "panel",
        "label": "Device manager",
        "items": {
            "_dm": {
                "type": "deviceManager",
                "sm": 12,
                "style": {
                    "width": "100%",
                    "height": "100%",
                    "overflow": "hidden"
                }
            }
        },
        "style": {
            "width": "100%",
            "height": "100%",
            "overflow": "hidden"
        },
        "innerStyle": {
            "width": "100%",
            "height": "100%",
            "overflow": "hidden"
        }
    }
}
```

## Common attributes of controls

### Layout options `xl`,`lg`,`md`,`sm`,`xs`

These options are used to define the width of elements on different screen sizes, ensuring a responsive and adaptable layout across various devices.

Valid numbers are 1 to 12.

If you specify a number, for example, 6, then the width of the element will be 6/12 (50%) of the screen width or, for example, 3, then the width of the element will be 3/12 (25%) of the screen width.
Assign numbers to the different layout options specify the width of the element for the different screen sizes.

| option | description                              |
|--------|------------------------------------------|
| `xl`   | extra large screens (1536px >= width)    |
| `lg`   | large screens (1200px <= width < 1536px) |
| `md`   | middle screens (900px <= width < 1200px) |
| `sm`   | small screen (600px <= width < 900px)    |
| `xs`   | tiny screens (width < 600px)             |

The following options are the recommended presets that fit most cases

```json
"xs": 12,
"sm": 12,
"md": 6,
"lg": 4,
"xl": 4,
```

#### Recommended checking the layout

The respective layout should be checked for each adapter to see whether the layout can be displayed and used in all resolutions.

This can be tested, for example, using the Web Developer Tools, which are built into every Chromium-based browser.

Step 1: Open the Web Developer Tools with F12

Step 2: Open the device Toolbar (1)

Step 3: Select different devices (2)

![image](img/webdevtools.png)

In the Settings of the Web developer tools, you can create your own devices with the exact widths if you want.

### Further options

| option                   | description                                                                                                                                                                           |
|--------------------------|---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| `type`                   | If element has no attribute `type`, assume it has default type 'panel'. Type of an element. For currently available options see [Common Control Elements:](#common-control-elements)  |
| `newLine`                | should be shown from new line                                                                                                                                                         |
| `label`                  | String or object like {en: 'Name', ru: 'Имя'}                                                                                                                                         |
| `hidden`                 | JS function that could use `native.attribute` for calculation                                                                                                                         |
| `hideOnlyControl`        | if hidden the place will be shown, but no control                                                                                                                                     |
| `os`                     | Show this element only on these operating systems of the host, on which the instance runs: `"win32"` or `["linux", "darwin"]`                                                         |
| `notOs`                  | Do not show this element on these operating systems of the host, on which the instance runs: `"win32"` or `["linux", "darwin"]`                                                       |
| `docker`                 | Show this element only if the ioBroker runs (`true`) or does not run (`false`) in a docker container                                                                                  |
| `hiddenByAdapters`       | Hide this element if at least one of these adapters is installed: `["zigbee", "deconz"]`. See [Show elements depending on installed adapters](#show-elements-depending-on-installed-adapters) |
| `showByAdapters`         | Show this element only if at least one of these adapters is installed: `["zigbee", "deconz"]`. See [Show elements depending on installed adapters](#show-elements-depending-on-installed-adapters) |
| `disabled`               | JS function that could use `native.attribute` for calculation                                                                                                                         |
| `dependsOnStates`        | ioBroker states, on which this element depends: `{"running": ".info.browsing"}`. See [Show or disable elements depending on ioBroker states](#show-or-disable-elements-depending-on-iobroker-states) |
| `help`                   | help text (multi-language)                                                                                                                                                            |
| `helpLink`               | href to help (could be used only together with `help`)                                                                                                                                |
| `style`                  | CSS style in ReactJS notation: `radiusBorder` and not `radius-border`.                                                                                                                |
| `darkStyle`              | CSS style for dark mode                                                                                                                                                               |
| `validator`              | JS function: true no error, false - error                                                                                                                                             |
| `validatorErrorText`     | Text to show if validator fails. It is shown instead of the help text below the element, also in the cells of a table                                                                 |
| `validatorNoSaveOnError` | disable save button if error                                                                                                                                                          |
| `tooltip`                | optional tooltip                                                                                                                                                                      |
| `default`                | default value                                                                                                                                                                         |
| `defaultFunc`            | JS function to calculate default value                                                                                                                                                |
| `placeholder`            | placeholder (for text control)                                                                                                                                                        |
| `noTranslation`          | do not translate selects or other options (not for help, label or placeholder)                                                                                                        |
| `onChange`               | Structure in form `{"alsoDependsOn": ["attr1", "attr2"], "calculateFunc": "data.attr1 + data.attr2", "ignoreOwnChanges": true}`                                                       |
| `doNotSave`              | Do not save this attribute as used only for internal calculations                                                                                                                     |
| `noMultiEdit`            | if this flag set to true, this field will not be shown if user selected more than one object for edit.                                                                                |
| `expertMode`             | if this flag set to true, this field will be shown only if the expert mode is true  (from Admin 7.4.3)                                                                                |

### Show elements depending on the operating system

Every element (also `panel`, `tabs`, table columns and single `select` options) can be limited to the
operating system of the ioBroker host, **on which the configured instance runs**. It is not the operating
system of the browser.

```json5
{
    "comPort":  { "type": "text", "label": "COM port", "os": "win32" },
    "ttyPort":  { "type": "text", "label": "Serial device", "os": ["linux", "darwin"] },
    "sudoHint": { "type": "staticText", "text": "The service must be started with sudo", "notOs": "win32" }
}
```

Allowed values are the values of the node.js `process.platform` (like in `common.os` of `io-package.json`):
`aix`, `android`, `cygwin`, `darwin`, `freebsd`, `haiku`, `linux`, `netbsd`, `openbsd`, `sunos`, `win32`.

- If `os` is defined, the element will be shown **only** on the given operating systems.
- If `notOs` is defined, the element will be shown on all operating systems **except** the given ones.
- If the operating system of the host cannot be detected (e.g., the host object is not readable), the element
  will be shown. It is better to show one element too much than to hide a required one.
- A not shown element is not deleted: the value stays unchanged in the configuration, exactly like by `hidden`.
  But the `default` value of such an element will not be written into the configuration.

For more complex conditions, the variables `_os`, `_arch` and `_host` can be used in every JS function
(`hidden`, `disabled`, `validator`, `defaultFunc`, `onChange.calculateFunc`, `confirm.condition`) and in
the text patterns of `label`, `help` and so on:

```json5
{
    "type": "text",
    "label": "Path to the executable file",
    "disabled": "_os === 'win32'",
    "defaultFunc": "_os === 'win32' ? 'C:\\\\Program Files\\\\app.exe' : '/usr/bin/app'",
    "help": "Host ${_host.id} runs ${_os} on ${_arch}"
}
```

### Show or disable elements depending on ioBroker states

With `dependsOnStates`, an element can react on the values of ioBroker states. The states are subscribed,
so the element is updated immediately if a state changes - no reload of the configuration dialog is required.

```json5
{
    "startBrowse": {
        "type": "sendTo",
        "command": "browse",
        "label": "${_states.running?.val ? 'Stop browse' : 'Start browse'}",
        "dependsOnStates": { "running": ".info.browsing" },
        "disabled": "!!_states.running?.val"
    }
}
```

- `dependsOnStates` is written as `{"<alias>": "<state ID>"}`. The values are available in **all** JS functions
  (`hidden`, `disabled`, `validator`, `defaultFunc`, `onChange.calculateFunc`, `confirm.condition`) and in the
  text patterns of `label`, `help`, `tooltip` and so on as `_states.<alias>`.
- `_states.<alias>` contains the **whole state object**, so `_states.running?.val`, `_states.running?.ts`,
  `_states.running?.ack` can be used. It is `null` if the state does not exist, so always use `?.`.
- A state ID that starts with a dot addresses the own instance: `.info.browsing` => `myAdapter.0.info.browsing`.
  Every other ID is used as it is, so the states of other adapters can be monitored too.
- The ID may contain `${data.xxx}` patterns, e.g. `"device": "${data.deviceInstance}.info.connection"`.
  It will be resolved anew if the configuration changes. Wildcards (`*`) are **not** allowed.
- If one of the states changes, `hidden`, `disabled`, `label`, `help`, `validator` and `defaultFunc` of this
  element will be calculated anew. Every state is subscribed only once, independent of how many elements
  (or table lines) use it.
- The short form `"dependsOnStates": ["admin.0.info.connection"]` uses the ID itself as an alias:
  `_states['admin.0.info.connection']`.
- The attribute may be used on every element, also on `panel`, `tabs` and table columns.

**Note:** old admin versions do not know `_states` and would throw an error by the evaluation of such a
function, so the element would stay visible and enabled.

**Note:** old admin versions do not know `_os` and would evaluate `"hidden": "_os !== 'linux'"` to `true`
and so hide the element everywhere. Because of that, `os`/`notOs` should be preferred, as they are simply
ignored by old admin versions (the element will be shown). If a JS function must be used, write it
defensively: `"hidden": "!!_os && _os !== 'linux'"`.

#### Docker

If an element depends on whether the ioBroker itself runs in a docker container, the attribute `docker`
can be used:

```json5
{
    "service":    { "type": "checkbox", "label": "Install as service", "docker": false },
    "volumeHint": { "type": "staticText", "text": "The directory must be mapped as volume", "docker": true }
}
```

- `"docker": true` - the element will be shown only if the ioBroker runs in a docker container.
- `"docker": false` - the element will be shown only if the ioBroker does not run in a docker container.
- The docker state cannot be read from the objects, it must be requested from a **running** host. If the host
  does not answer, the state stays unknown and the element will be shown.
- The request will only be sent if the configuration really uses `docker` or `_host.docker`, so all other
  configurations do not cause any additional traffic.
- In the JS functions the state is available as `_host.docker` (`true`, `false` or `undefined` if unknown) and
  the version of the official ioBroker docker image as `_host.dockerVersion`.

Do not mix it up with the [`checkDocker`](#checkdocker) control: that one checks if a docker installation is
available **on the host** to control containers, and not if the ioBroker itself runs in docker.

### Show elements depending on installed adapters

Every element (also `panel`, `tabs`, table columns and single `select` options or option groups) can be shown
or hidden depending on whether other adapters are installed in the ioBroker system:

```json5
{
    "zigbeeDevice": { "type": "text", "label": "Zigbee device", "showByAdapters": ["zigbee", "zigbee2mqtt"] },
    "installHint":  { "type": "staticText", "text": "Install the zigbee adapter to use the devices", "hiddenByAdapters": ["zigbee"] }
}
```

- `showByAdapters` - the element will be shown **only** if at least one of the given adapters is installed.
- `hiddenByAdapters` - the element will be hidden if at least one of the given adapters is installed.
- The names are adapter names without `system.adapter.` and without instance number: `zigbee`, not `zigbee.0`.
  It is checked if the adapter is installed, not if an instance exists or runs.
- The installed adapters are read once, when the configuration dialog is opened, and only if the configuration
  uses one of these attributes. If they cannot be read, the element will be shown.
- A not shown element is not deleted: the value stays unchanged in the configuration, exactly like by `hidden`.
  But the `default` value of such an element will not be written into the configuration.

For other conditions, e.g., an existing instance, `getObject` can be used in `hidden`:
`"hidden": "!getObject('system.adapter.zigbee.0')"`. If a property of the object is required, use brackets,
because `await` binds weaker than `?.`: `"hidden": "!(await getObject('system.adapter.zigbee.0'))?.common?.enabled"`.

### Options with detailed configuration

#### `defaultSendTo`

command to request initial value from running instance, example: `"myInstance": {"type": "text", "defaultSendTo": "fill"}`

- `data` - static data
- `jsonData` - static data
- if no `data` and `jsonData` defined, the following info will be sent `{"attr": "<attribute name>", "value": "<current value>"}`
- `button` - button label to re-trigger request from instance
- `buttonTooltip` - Button tooltip (default: `Request data by instance`)
- `buttonTooltipNoTranslation` - Do not translate button tooltip
- `allowSaveWithError` - Allow saving of configuration even if the instance is offline

#### `confirm`

- `condition` - JS function: true show confirm dialog
- `text` - text of confirmation dialog
- `title` - title of confirmation dialog
- `ok` - Text for OK button
- `cancel` - Text for Cancel button
- `type` - One of: `info`, `warning`, `error`, `none`
- `alsoDependsOn` - array with attributes, to check the condition by these attributes too

## Autocomplete

`Number`, `text`, `checkbox`, `select` support autocomplete to allow selection of options if used as custom settings.
In this case, the value will be provided as an array of all possible values.

Example:

```json5
// ...
   "timeout": {
      "type": "number",
      "label": "Timeout"
   }
// ...

"data": {
   "timeout": [1000, 2000, 3000]
}
```

In this case input must be text, where shown `__different__`, with the autocomplete option of three possible values.
Users can select from dropdown 1000, 2000 or 3000 or input their own new value, e.g., 500.

Boolean must support indeterminate if a value is [false, true]

For non changed `__different__` the value different must be returned:

Input:
```json
"data": {
   "timeout": [1000, 2000, 3000]
}
```

Output if timeout was not changed:
```json
"newData": {
   "timeout": "__different__"
}
```

Value `__different__` is reserved and no one text input may accept it from user.

Component must look like

```jsx
<SchemaEditor
    style={customStyle}
    className={classes.myClass}
    schema={schema}
    customInstancesEditor={CustomInstancesEditor}
    data={common.native}
    onError={(error, attribute) => {/* error can be true/false or text. Attribute is optional */}}
    onChanged={(newData, isChanged) => console.log('Changed ' + isChanged)}
/>
```

If no schema is provided, the schema must be created automatically from data.

- `boolean` => checkbox
- `text` => text input
- `number` => number
- name `bind` => ip
- name `port` => number, min=1, max=0xFFFF
- name `timeout` => number, help="ms"

## Todo

The following chapters are taken from the original SCHEMA.MD.
I didn't understand the content in detail and had to be improved by bluefox.

## JS Functions

### Configuration dialog

JS function is:

```js
const myValidator = "_alive === true && data.options.myType == 2";

const func = new Function(
  'data',          // actual obj.native or obj.common.custom['adapter.X'] object
                   // If table, so data is current line in the table
  'originalData',  // data before changes
  '_system',       // system config => 'system.config'=>common
  '_alive',        // If instance is alive
  '_common',       // common part of instance = 'system.config.ADAPTER.X' => common
  '_socket',       // socket connection
  '_instance',     // instance number
  'arrayIndex',    // filled only by table and represents the row index
  'globalData',    // filled only by table and represents the obj.native or obj.common.custom['adapter.X'] object
  '_changed',      // indicator if some data was changed and must be saved
  '_href',         // Current browser href
  'getObject',     // You can call `await getObject(data.id)` in hidden, disabled, pattern functions. Use brackets to access properties: `(await getObject(data.id))?.common?.type`
  '_os',           // Operating system of the host, where the instance runs: 'win32', 'linux', 'darwin', ...
  '_arch',         // Architecture of the host, where the instance runs: 'x64', 'arm64', ...
  '_host',         // Information about the host: {id, os, osType, arch, release, nodeVersion, controllerVersion, docker, dockerVersion}
  '_states',       // Values of the states from `dependsOnStates`: {<alias>: <state object or null>}
  myValidator.includes('return') ? myValidator : 'return ' + myValidator); // e.g. "_alive === true"

const isValid = func(data, systemConfig.common, instanceAlive, adapter.common, this.props.socket);
```

If the `alive` status changes, so all fields must be updated, validated, disabled, hidden anew.

The following variables are available in JS function in adapter settings:

- `data` - native settings for this instance or current line in the table (to access all settings, use globalData)
- `_system` - system configuration
- `_alive` - is instance being alive
- `_common` - common settings for this instance
- `_socket` - socket
- `_instance` - instance number
- `arrayIndex` - used only in table and represent current line in an array
- `globalData` - used only in table for all settings and not only one table line
- `_os` - operating system of the host, on which the instance runs (`process.platform`), e.g. `linux`, `win32`, `darwin`. Empty string if unknown
- `_arch` - architecture of the host, on which the instance runs, e.g. `x64`, `arm64`
- `_host` - information about the host: `{id, os, osType, arch, release, nodeVersion, controllerVersion, docker, dockerVersion}`. `docker` is `undefined` if the docker state was not requested or the host did not answer
- `_states` - values of the states from [`dependsOnStates`](#show-or-disable-elements-depending-on-iobroker-states): `{<alias>: <state object>}`. `null` if the state does not exist

### Custom settings dialog

JS function is:

```js
const myValidator =
  "customObj.common.type === 'boolean' && data.options.myType == 2";

const func = new Function(
  "data",
  "originalData",
  "_system",
  "instanceObj",
  "customObj",
  "_socket",
  arrayIndex,
  "_os",
  "_arch",
  "_host",
  "_states",
  myValidator.includes("return") ? myValidator : "return " + myValidator
); // e.g. "_alive === true"

const isValid = func(
  data || this.props.data,
  this.props.originalData,
  this.props.systemConfig,
  instanceObj,
  customObj,
  this.props.socket
);
```

The following variables are available in JS function in custom settings:

- `data` - current custom settings or current line in the table (to access all settings, use globalData)
- `originalData` - Unchanged data
- `_system` - system configuration
- `instanceObj` - adapter instance object
- `customObj` - current object itself
- `_socket` - socket
- `arrayIndex` - used only in table and represent current line in an array
- `globalData` - used only in table for all settings and not only one table line
- `_os` - operating system of the host, on which the instance runs (`process.platform`), e.g. `linux`, `win32`, `darwin`. Empty string if unknown
- `_arch` - architecture of the host, on which the instance runs, e.g. `x64`, `arm64`
- `_host` - information about the host: `{id, os, osType, arch, release, nodeVersion, controllerVersion, docker, dockerVersion}`. `docker` is `undefined` if the docker state was not requested or the host did not answer
- `_states` - values of the states from [`dependsOnStates`](#show-or-disable-elements-depending-on-iobroker-states): `{<alias>: <state object>}`. `null` if the state does not exist

```json5
{
   "general": {
      // ....
      "customSettingsValidator": "customObj.common.type === 'boolean' && data.options.myType == 2",
      // ....
   }
}
```

You can limit the application of the custom settings only to specific states by defining the `statesFilter` on the root (`panel` or `tabs`) element of the custom settings:

`jsonCustom.json`:
```json5
{
   "i18n": true,
   "type": "panel",
   "statesFilter": true, // or "^hm-rpc\\.\\d\\..*\\.STATE$" - apply on "hm-rpc.X.*.STATE" states only
   "items": {
        // ...
   }
}
```

## Custom component

```jsx
<CustomInstancesEditor
    common={common.data}
    alive={isInstanceAlive}
    data={data}
    socket={this.props.socket}
    themeName={this.props.themeName}
    themeType={this.props.themeType}
    theme={this.props.theme}
    name="accessAllowedConfigs"
    onChange={(newData, isChanged) => {}}
    onError={error => /* error can be true/false or text */ {}}
/>
```

You can find examples in [`telegram`](https://github.com/iobroker-community-adapters/ioBroker.telegram/tree/master/src-admin) or in [`pushbullet`](https://github.com/Jens1809/ioBroker.pushbullet/tree/master/src-admin) adapter.

## Web component

A `custom` item with `webComponent` shows a custom element of
[`@iobroker/web-components`](https://github.com/ioBroker/web-components) - the same component that vis-2, devices
and aura show. It is not built against the React and MUI of admin, so it needs no `guiApi` and keeps working when
admin moves to the next generation.

```json
"schedule": {
    "type": "custom",
    "webComponent": "webcomponents/my-schedule.json",
    "label": "Schedule",
    "height": 240,
    "settings": {
        "oid": "${data.stateId}",
        "decimals": 1
    }
}
```

JSON-Config reads the manifest, imports its module once for all items that show it and gives the element what
every host gives:

| Property   | In JSON-Config                                                                                                                                                                                    |
|------------|---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| `socket`   | the connection of admin                                                                                                                                                                           |
| `settings` | the defaults of the manifest, then `settings` of the item, typed as the manifest declares them; a string with `${data.xxx}` takes the value from the configuration. A new object only on a change |
| `theme`    | the colors and the font of admin (`getWebComponentTheme()`)                                                                                                                                       |
| `dialogs`  | MUI dialogs of admin: a form is rendered by JSON-Config itself, an element is framed                                                                                                              |
| `value`    | the value of the item's attribute, see below                                                                                                                                                      |

`editMode` is not set. `label`, `help`, `hidden`, `disabled`, `validator` and the sizes work as for every item; a
disabled element is `inert` and greyed out. JSON-Config has no views, so it ignores `iob-navigate`.

The element edits the value of the item's attribute, as the
[values](https://github.com/ioBroker/web-components#values) of the contract describe: it gets it as the property
`value` and changes it with the event `iob-change` (`CHANGE_EVENT`), whose `detail` is the new value - JSON, so it
can be saved. JSON-Config stores it like the value of any other item - with `confirm`, `onChange` and the validator -
and calls `preventDefault()`, so `changeValue()` of the base class returns `true`. While the item is disabled it
ignores the event. `value` is set again when the stored value differs from the element's: changed by another item,
or not stored because the user declined the confirmation.

```js
class MySchedule extends IobWebComponent {
    render() {
        const bars = Array.isArray(this.value) ? this.value : [];
        // ... draw the bars
    }

    #onDragEnd(bars) {
        this.changeValue(bars);
    }
}
```

The element fills a box of `height` (or `size.height` of the manifest) and the width of the item; with
`size.noResize` it gets `size.width` as well. The same element stays while the item is hidden and shown again.

## JSON Tab in admin
From admin version 7.6.x you can define the tab (like `backitup` or `matter`) via JSON config.

For that you must define in `io-package.json` in `common` part following:
```json5
{
   "common": {
      // ....
      "adminTab": {
         "link": "jsonTab.json", // the name could be any, but only ends with `.json` or `.json5`
         // all following parameters are optional
         "icon": "AABBCC", // base64 icon. If not provided, the adapter icon will be taken
         "name": "TabName", // String or multi-language object for menu label 
         "singleton": true, // Tab will not have an instance number, and for all instances will exist only one menu item. 
         "order": 10, // Order in the admin tab (0 is disabled, 1 - first after static menu items, 200 is last) 
      },
      // ....
   }
}
```

The file `jsonTab.json5` could look like:
```json5 
{
   "i18n": "tabI18n", // folder name in admin, where the translations are stored (relative to "admin" folder)
   "command": "tab", // If defined, the tab will send a message by initializing to backend with command "tab" (string contained in "sendTo")
   "items": {
      "memHeapTotal": {
         // This will show "system.adapter.admin.0.memHeapTotal" value 
         "type": "state",
         "label": "Memory",
         "sm": 12,
         "system": true,
         "oid": "memHeapTotal"
      },
      "infoConnected": {
         // This will show "admin.0.info.connected" value
         "newLine": true,
         "type": "state",
         "label": "Info about connected socket clients",
         "sm": 12,
         "oid": "info.connected"
      },
      "dayTime": {
         // This will show "javascript.0.variables.dayTime" value
         "newLine": true,
         "type": "state",
         "label": "Aktuelle Zeit",
         "sm": 12,
         "foreign": true,
         "oid": "javascript.0.variables.dayTime"
      },
      "value": {
         // This will show "data.value" value from "sendTo" answer
         "newLine": true,
         "type": "text",
         "readOnly": "true",
         "label": "Value from sendTo answer",
         "sm": 12,
      }
   }
}
```

If `sendTo` is provided, the instance will receive a message (`common.messagebox` must be true in `io-package.json`) with the command `tab` or with a value stored in `sendTo` if it is a string.
The instance must answer with the structure like: 
```typescript
onMessage = (obj: ioBroker.Message): void => {
    if (obj?.command === 'tab' && obj.callback) {
        // if not instance message
        this.sendTo(obj.from, obj.command, { data: { value: 5 } }, obj.callback);
    }
};
```

## Report a schema error
Create an issue here: https://github.com/ioBroker/ioBroker.admin/issues

## For maintainer
To update the location of JsonConfig schema, create a pull request to this file: https://github.com/ioBroker/ioBroker.admin/blob/master/packages/jsonConfig/schemas/jsonConfig.json

## For developer
The schema is used here: https://github.com/SchemaStore/schemastore/blob/6da29cd9d7cc240fb4980625f0de6cf7bd8dfd06/src/api/json/catalog.json#L3214

<!--
	Placeholder for the next version (at the beginning of the line):
	### **WORK IN PROGRESS**
-->
## Changelog
### 10.1.30 (2027-01-02)
- (@ThomasPohl) `credential`: added the template "Login & private key" with a masked multiline field for the key

### 10.1.29 (2026-12-29)
- (@GermanBluefox) Fixed: `autocompleteSendTo` showed an empty field instead of the stored value when the instance was not running

### 10.1.28 (2026-12-23)
- (@GermanBluefox) Schema: `instance` no longer requires `adapter`, so `adapters` alone is valid
- (@GermanBluefox) `objectId`: the new option `showValue` shows the live value of the selected state with its unit under the field, green if it rises and red if it falls; `digits` sets the number of decimal places

### 10.1.27 (2026-11-28)
- (@GermanBluefox) `accordion`: the new option `titleCheckbox` shows a checkbox item (e.g. "enabled") in the header of every section, so it can be switched without opening the section

### 10.1.26 (2026-11-28)
- (@GermanBluefox) `sendTo`: an answer with `audio` (URL or data URL of a sound) plays the sound under the button with a player and shows `result` under it, instead of opening a new window, e.g. for the test of a text-to-speech engine
- (@GermanBluefox) `fileSelector`: `pattern` accepts several patterns separated by `|` and the new option `multipleUpload` allows uploading several files at once (#209)
- (@GermanBluefox) Fixed: `sendTo` showed the key of a result listed in `result` in a second alert; a result that is not listed is translated like an error (ioBroker.admin#3766)

### 10.1.25 (2026-11-24)
- (@GermanBluefox) Updated `@iobroker/gui-components` to 10.4.9: the folder buttons of the object browser do not open or close on hover anymore

### 10.1.24 (2026-11-17)
- (@GermanBluefox) Fixed: `sendTo` showed a success when the answer of the instance did not arrive in time or the connection was lost; an answer after the `timeout` of the schema is dropped (ioBroker.admin#3737)

### 10.1.23 (2026-11-16)
- (@GermanBluefox) Changed: the dialog of `diskSelector` is now `DialogSelectDiskPath` of `@iobroker/gui-components` (`@iobroker/gui-components` 10.4.7)

### 10.1.22 (2026-11-13)
- (@GermanBluefox) Fixed: `selectSendTo` showed an endless spinner when the instance it asks was not alive or gave no list - it shows a text field now, so the value stays editable; `autocompleteSendTo` shows its `options` (or a text field) instead of a spinner that never ends

### 10.1.21 (2026-11-11)
- (@GermanBluefox) Added: `translate` for `text`: i18n keys shown translated (`readOnly`) or translated once from `default`, also in tables (ioBroker/ioBroker.admin#3721)

### 10.1.20 (2026-11-08)
- (@GermanBluefox) Fixed: `cron` does not offer the wizard of schedules anymore: its OK wrote the JSON text `{}` into a field for CRON expressions

### 10.1.19 (2026-11-07)
- (@krobipd) Fixed: saving the configuration writes only the top-level settings that were changed in the dialog; every other setting keeps the value the instance object holds when saving, so a setting the adapter wrote into its native while the dialog was open (e.g. its device list) is no longer set back to the state of the opening, unless the same setting was changed in the dialog

### 10.1.18 (2026-11-07)
- (@GermanBluefox) Added the control `diskSelector`: selects a file or a folder on the disk of the host where the instance runs, with only the entries the user ioBroker may read, optionally fixed to a root folder (`mode`, `root`, `pattern`, `showHidden`, `disableEdit`). Needs js-controller with `CONTROLLER_READ_DISK_DIR`

### 10.1.17 (2026-11-05)
- (@GermanBluefox) Added: `mapStyle` for the map of `coordinates`: `standard` (as on openstreetmap.org), `dark`, `grey` or `auto` (darkened only in a dark theme). Until now the map was always darkened in a dark theme, which changed the colors of the map; now it shows the standard colors unless configured otherwise. The host gets the style as `mapStyle`

### 10.1.16 (2026-11-05)
- (@GermanBluefox) Added: `coordinates` shows the position on an OpenStreetMap with `map: true` (`mapHeight`, `mapZoom`). A click on the map or dragging the marker sets the position. The host hands the map in with the new property `OsmMap` of `JsonConfig` / `JsonConfigComponent`, lazy loaded, so that `leaflet` does not land in every bundle that uses this library. Without it a link to openstreetmap.org is shown
- (@GermanBluefox) Added: `readOnly` for `coordinates`, to only show a position: no editing, no buttons, the map does not change the position, and the shown values follow the data
- (@GermanBluefox) Fixed: the buttons of `coordinates` "Take position from browser" / "from system settings" were active also if the item was disabled

### 10.1.15 (2026-11-05)
- (@GermanBluefox) Added: `_instance` (the number of the instance) in the text patterns too, not only in the JS functions - e.g. `"settings": {"instance": "my-adapter.${_instance}"}` tells a web component which instance it belongs to

### 10.1.14 (2026-11-05)
- (@GermanBluefox) Added: `custom` shows web components of `@iobroker/web-components` with the new attribute `webComponent` (the manifest file). The element gets the connection, the theme and the dialogs of admin, the values of `settings` (also from the configuration with `${data.xxx}`) and the value of its attribute as `value`, which it changes with the event `iob-change`

### 10.1.13 (2026-11-05)
- (@GermanBluefox) Changed: the animated icons of `@iobroker/gui-components` are used everywhere: the trash can for the delete buttons (`table`, `accordion`, `fileSelector`, named icon `delete`), the upload symbol for upload, import and export, the refresh symbol, the funnel with the red cross for the filters of `table`, play/pause and the connection symbol for `state` and `textSendTo`, the menu symbol of the tabs on small displays
- (@GermanBluefox) Changed: the copy buttons of `text`, `uuid`, `pattern`, `textSendTo`, `staticInfo` and of the copy dialog of `sendTo` confirm the copy with a check mark instead of the alert "Copied"
- (@GermanBluefox) Changed: `fileSelector` shows the upload: the arrow moves up while the file is uploaded, then a check mark (or a cross) draws itself; the drop area pulses while a file is dragged over it; the refresh button turns while the files are read
- (@GermanBluefox) Changed: `image` shows the upload of the image in its corner and then a check mark or a cross; its drop area pulses while a file is dragged over it (also over an existing image) and a new image fades in (`UploadImage` of `@iobroker/gui-components` 10.4.1); the drop area of the CSV import of `table` pulses
- (@GermanBluefox) Changed: `table`: a new, cloned or moved row lights up for a moment, a deleted row slides out
- (@GermanBluefox) Changed: `sendTo` and `setState` confirm the result in the button with a check mark or a cross; `sendTo` does not show the alert "Ok" anymore. Named icons are animated while the request runs (`refresh` turns, `upload` moves up) or while the confirmation is shown (`delete`)
- (@GermanBluefox) Changed: the play button of `file` and `fileSelector` turns into pause while the sound plays, a click stops it
- (@GermanBluefox) Changed: `alive` shows a status LED, `checkDocker` with `noCheckbox` and the license dialog of `checkLicense` draw a check mark or a cross, the OAuth2 success text a check mark; tabs and accordion sections with errors get a red cross that draws itself; the import button of the instance settings confirms the import with a check mark
- (@GermanBluefox) Fixed: `fileSelector` subscribed to the folder again on unmount instead of unsubscribing, so every remount added one more handler
- (@GermanBluefox) Fixed: `image` with `base64: true` also wrote the image into a (broken) file of the instance
- (@GermanBluefox) Fixed: a `state` shown as boolean text used `falseImage` also for `true`
- (@GermanBluefox) Fixed: `sendTo` to an instance that is not alive kept the button in the running state
- (@GermanBluefox) Fixed: the CSV import into an empty `table` showed the rows, but did not take them into the settings

### 10.1.12 (2026-11-03)
- (@GermanBluefox) Docs: `checkDocker` checks the Docker connection the instance uses (`iobDockerApi`), also on the host of admin (ioBroker/ioBroker.admin#3715)
- (@GermanBluefox) Added: `noCheckbox` for `checkDocker`: shows only the state of Docker, for adapters that choose Docker with another control

### 10.1.11 (2026-10-29)
- (@GermanBluefox) Fixed: `validatorErrorText` was not shown, only the field was marked red. The text is shown now instead of the help text below the element, also in the cells of a table (ioBroker/ioBroker.admin#1911)
- (@GermanBluefox) Fixed: a `text` with `minRows` showed an empty red line instead of the help text when the validator failed

### 10.1.10 (2026-10-29)
- (@GermanBluefox) Added: `allowReorder` for `table`. With `noDelete: true` the rows can still be moved up and down, but not added or deleted (ioBroker/ioBroker.admin#3707)
- (@GermanBluefox) Fixed: in the cards mode of `table`, `noDelete` did not hide the add button and, with `titleAttribute`, the delete and clone buttons
- (@GermanBluefox) Fixed: the export/import buttons of the instance settings covered the last tabs and the right scroll button of the tab bar, so these tabs could not be reached (ioBroker/ioBroker.admin#3613, ioBroker/ioBroker.admin#3657)

### 10.1.9 (2026-10-27)
- (@GermanBluefox) Fixed: `checkDocker` showed the Docker of the host admin runs on, also for an instance on another host. The control sends the host of the instance now, and admin asks that host. If Docker cannot be checked there, the checkbox stays usable and the reason is shown

### 10.1.8 (2026-10-26)
- (@GermanBluefox) Fixed: a slider (`slider` or `state`) crashed the page if the value was not a number, e.g. a string

### 10.1.7 (2026-10-22)
- (@BenAhrdt) Fixed: the `autocomplete` does not translate the values entered as free text
- (@GermanBluefox) Added: `noTranslation` for single options of `autocomplete`, `autocompleteSendTo`, `selectSendTo` and `state` and for the groups of `select`
- (@GermanBluefox) Fixed: `selectSendTo` translates the items in the list even with `noTranslation`, and the chips of a multiple select show the translated label
- (@GermanBluefox) Fixed: the options of `state` were shown with a leading `$`, and the selected option showed its value instead of its label

### 10.1.6 (2026-10-22)
- (@GermanBluefox) Added: the attributes `hiddenByAdapters` and `showByAdapters` to show elements and select options depending on the installed adapters
- (@GermanBluefox) Fixed: the `getObject` example in the documentation
- (@GermanBluefox) Fixed: `checkLicense` checks the version of the license again; a vis-1 license is no longer reported as valid for vis-2 unless it was converted

### 10.1.3 (2026-10-15)
- (@GermanBluefox) Added: the `jsonEditor` dialog has a button "Format JSON" that re-indents the text, and settings stored as object are shown indented

### 10.1.2 (2026-10-12)
- (@GermanBluefox) Fixed: loading of `crypto-js` for encrypted settings when admin is opened via `index.html`, e.g. in the cloud
- (@GermanBluefox) Fixed: reading of `jsonConfig.json5` and i18n files delivered as `ArrayBuffer`, e.g. in the cloud

### 10.1.1 (2026-10-11)
- (@GermanBluefox) Fixed: the config validation URL when admin is opened via `index.html`, e.g. in the cloud

### 10.1.0 (2026-10-07)
- (@GermanBluefox) Fixed: an `encryptedNative` entry that reaches into `native`, like `hosts.password` for a table, was neither decrypted when the configuration was loaded nor encrypted when it was saved. The attribute name was looked up in `native` as it is, so `password` hit and `hosts.password` missed, and the secrets of a table went into the instance object as plain text - the adapter then decrypted plain text on start and got garbage. Such a path is resolved now, through every row of a table. A value that is already stored encrypted keeps working, and the plain text of an affected installation is encrypted the next time the configuration is saved, so nothing has to be entered again

### 10.0.9 (2026-10-01)
- (@krobipd) Fixed: a table with `encryptedAttributes` showed the stored secrets still encrypted and encrypted them a second time on the next save, so the adapter could no longer decrypt them. Since 8.5.0 the rows were only decrypted when the attribute was empty (`||=` instead of `&&=`); they are decrypted again when set, and a table stored as an object (`objKeyName`) no longer throws there
- (@GermanBluefox) Fixed: the same table decrypted its rows directly in the live configuration instead of in a copy. That encryption is a simple XOR, so a second pass turns a secret back into plain text: switching a tab remounts the table and encrypted the shown secrets again, and saving any other field wrote the table secrets unencrypted into the instance object. The rows are decrypted in a copy now, as the save path already did. A secret that a table stored this way since 8.5.0 should be entered once again

### 10.0.8 (2026-09-30)
- (@GermanBluefox) Corrected table and tabs layout

### 10.0.7 (2026-09-26)
- (@GermanBluefox) Fixed: a `selectSendTo` with `multiple: true` could not be used when the adapter answers with numeric values (`{ label: 'Heat', value: 9 }`). The checkbox of a menu item compared the value as text but stored it as a number, so it never appeared as checked and every click added the entry again instead of removing it - the configuration filled up with duplicates. The comparison is tolerant about the type now, which also repairs a configuration that was written this way, and the entries are sorted as numbers instead of as text (ioBroker.admin#3636)
- (@GermanBluefox) Fixed: in the same component, clicking a checkbox and clicking the text of a menu item disagreed about where the value lives. After the first click on a checkbox, selecting an item by its text no longer changed anything visible, because the rendered list was frozen on the internal state while only the data behind it changed

### 10.0.6 (2026-09-21)
- (@GermanBluefox) Added translations

### 10.0.5 (2026-09-18)
- (@GermanBluefox) Updated packages and schema

### 10.0.2 (2026-09-15)
- (@MiSchroe) Fixed: CRON schema accepts either simple or complex or none of them
- (@GermanBluefox) Updated Schema

### 10.0.1 (2026-09-12)

- (@GermanBluefox) The schema was corrected: closable to closeable.
- (@GermanBluefox) Updated packages

### 10.0.0 (2026-09-04)

- (@GermanBluefox) The schema allows the root property `command` of a JSON tab now. It was documented and honoured by admin, but every `jsonTab.json5` that uses it was reported as invalid: https://github.com/ioBroker/ioBroker.admin/issues/3610
- (@GermanBluefox) The schema of `divider` accepts any CSS color and a height as a CSS length, as the control has always rendered them. Until now only `primary`/`secondary` and a number were allowed
- (@GermanBluefox) Added `ack` to the `state` control: the value is written as a command (`ack: false`) by default, as before, and an adapter that only shows its own value can now ask for an acknowledged write
- (@GermanBluefox) Added `highlight` to the `state` control, which highlights the line on mouse over, like `staticInfo` already did
- (@GermanBluefox) **Breaking for hosts:** `react-ace` is not a dependency of this library anymore. The host hands the editor in with the new property `AceEditor` of `JsonConfig` / `JsonConfigComponent`, together with the modes `json`, `json5`, `yaml` and the themes `clouds_midnight`, `chrome`. Without it the editors are plain text areas. Until now every bundle that uses this library carried the whole `ace-builds` along, the custom components of all adapters included

### 9.1.2 (2026-09-01)
- (@GermanBluefox) Replaced `react-color` with the `ColorPicker` from `@iobroker/gui-components` in the `color` component

### 9.1.1 (2026-08-31)
- (@GermanBluefox) Do not show export import on narrow devices

### 9.1.0 (2026-08-31)
- (@GermanBluefox) Added progress bar to the state component
- (@GermanBluefox) Added the possibility to show or hide elements depending on the states: `dependsOnStates` and the JS variable `_states`

### 9.0.23 (2026-08-27)
- (@krobipd) Corrected: the object browser stayed empty after closing the object customization dialog if any object was changed while the dialog was open (ioBroker/ioBroker.admin#3391)
- (@krobipd) Changed: `ObjectBrowserClass.subscribes` and `.recordStates` are Sets instead of arrays now
- (@krobipd) Improved: object browser performance on large installations — bursts of object changes cause one tree rebuild instead of several, state-change echoes no longer trigger redraws, subscription bookkeeping is no longer quadratic, and rows outside the viewport skip layout and paint

### 9.0.22 (2026-08-21)
- (@GermanBluefox) Corrected layout of Config view

### 9.0.21 (2026-08-19)
- (@GermanBluefox) Added the possibility to show or hide elements depending on the operating system of the host: `os`, `notOs` and the JS variables `_os`, `_arch`, `_host`
- (@GermanBluefox) Added the possibility to show or hide elements depending on the docker installation: `docker` and `_host.docker`

### 9.0.20 (2026-08-13)
- (@GermanBluefox) Correcting ConfigSelect component

### 9.0.19 (2026-08-09)
- (@GermanBluefox) Correcting autocompleteSendTo component

### 9.0.18 (2026-08-07)
- (@GermanBluefox) Updated packages

### 9.0.14 (2026-07-31)
- (@GermanBluefox) Updated packages

### 9.0.9 (2026-07-30)
- (@GermanBluefox) Improvement of I18n

### 9.0.7 (2026-07-26)
- (@GermanBluefox) Breaking: React 19 + MUI 9 + TS 6
- (@GermanBluefox) Added loading of the new custom components

### 8.5.5 (2026-07-24)
- (@GermanBluefox) Trying to improve the behaviour of tabs

### 8.5.4 (2026-07-23)
- (@GermanBluefox) Corrected the displaying of zero number values
- (@GermanBluefox) Trying to improve the behaviour of tabs

### 8.5.3 (2026-07-20)
- (@GermanBluefox) Changed the handling of Tabs

### 8.5.0 (2026-07-12)
- (@GermanBluefox) No functional updates, but only strict types for all components and attributes. This will help to avoid errors in the future.

### 8.4.15 (2026-07-04)
- (@GermanBluefox) Extended Credentials Component with AWS and Azure

### 8.4.13 (2026-06-29)
- (@GermanBluefox) Corrected the file selector component
- (@GermanBluefox) Implemented no translation for the select component
- (@GermanBluefox) Implemented debug mode for components to analyze JS functions
- (@ThomasPohl) Corrected rendering of the link in the static text component

### 8.4.11 (2026-06-21)
- (@GermanBluefox) Added missing translations

### 8.4.10 (2026-06-20)
- (@GermanBluefox) Fixed state component

### 8.4.9 (2026-06-19)
- (@GermanBluefox) Moved translations from adapter-react to this repository

### 8.4.8 (2026-06-18)
- (@GermanBluefox) Allowed creating credentials directly in the `credential` component (templates with icons, filtered by `credentialType`; can be disabled with `disableCreation`)

### 8.4.7 (2026-06-07)
- (@GermanBluefox) Added a credential component

### 8.4.5 (2026-05-30)
- (@GermanBluefox) Fixing help rendering

### 8.4.4 (2026-05-29)
- (@GermanBluefox) Corrected groups in the select component

### 8.4.3 (2026-05-24)
- (@GermanBluefox) Optimization of interfaces

### 8.4.1 (2026-05-19)
- (@GermanBluefox) Allowed to use `(await getObject(data.oid))?.common?.type === 'boolean'` in hidden, pattern or disabled

### 8.3.13 (2026-05-16)
- (@GermanBluefox) Added `_href` to `jsonData`

### 8.3.11 (2026-04-29)
- (@GermanBluefox) Added `instance` option for all `sendTo` components to override the target adapter instance

### 8.3.9 (2026-04-17)
- (@GermanBluefox) Updated packages

### 8.3.8 (2026-04-13)
- (@GermanBluefox) Adjust a path to images

### 8.3.5 (2026-04-11)
- (@GermanBluefox) Extend schema for staticLink and staticImage components

### 8.3.4 (2026-04-09)
- (@GermanBluefox) Added `horizontal` option for `select` component with `format: "radio"` to display radio buttons in a row
- (@GermanBluefox) Added `icon` option for `select` component options to display icons next to labels

### 8.3.2 (2026-03-31)
- (@GermanBluefox) Added possibility to provide custom components

### 8.2.22 (2026-03-29)
- (@GermanBluefox) Corrected error for "state" component

### 8.2.19 (2026-03-27)
- (@GermanBluefox) Added option "small cards" for device manager

### 8.2.18 (2026-03-25)
- (@GermanBluefox) Added the possibility to use own Client ID for oauth authentication
- (@GermanBluefox) Added the possibility to show a small image and open it in full size by clicking on it

### 8.2.11 (2026-03-20)
- (@GermanBluefox) Correcting unit in schema
- (@GermanBluefox) Fill other config fields when an object ID is selected

### 8.2.8 (2026-03-15)
- (@GermanBluefox) Added radio button control for the state component ('select')

### 8.2.7 (2026-03-14)
- (@GermanBluefox) Made the secondary text in 'select' and 'selectSendTo' smaller, italic and semi-transparent

### 8.2.6 (2026-03-14)
- (@GermanBluefox) Added description for options in 'select' or 'selectSendTo' component

### 8.2.5 (2026-03-12)
- (@GermanBluefox) Extended the staticText component with HTML and JSON visualization

### 8.2.3 (2026-03-04)
- (@GermanBluefox) Increased the QR code padding

### 8.2.2 (2026-03-03)
- (@GermanBluefox) Added option `sendFirstByClick` to `imageSendTo`
- (@GermanBluefox) Added a new component: `qrCodeSendTo`
- (@GermanBluefox) Added option `digits` to `state` component
- (@GermanBluefox) Trying to fix indication of the problems in the table

### 8.1.11 (2026-02-12)
- (@GermanBluefox) Added the copy-to-clipboard dialog for `sendTo`

### 8.1.9 (2026-02-10)
- (@GermanBluefox) Hiding the whole line in the table if shown as card and the line is empty
- (@GermanBluefox) Added the header to the table in the card mode

### 8.1.3 (2026-02-09)
- (@GermanBluefox) Added component `yamlEditor` for editing YAML files in admin

### 8.1.1 (2026-02-06)
- (@GermanBluefox) Added `iframe` and `iframeSendTo` components

### 8.0.8 (2026-01-27)
- (@GermanBluefox) Fixing the `alive` component
- (@GermanBluefox) Fixing the `datePicker` component

### 8.0.7 (2026-01-27)
- (@GermanBluefox) Updated adapter-react-v5

### 8.0.6 (2025-11-10)
- (@GermanBluefox) Added width to many table elements

### 8.0.5 (2025-10-25)
- (@GermanBluefox) Do not translate certificates names
- (@GermanBluefox) Update packages

### 8.0.3 (2025-10-23)
- (@GermanBluefox) Do not translate certificates names

### 8.0.2 (2025-10-23)
- (@GermanBluefox) Renamed gui-components to adapter-react-v5

### 8.0.1 (2025-10-23)
- (@GermanBluefox) initial commit

## License

The MIT License (MIT)

Copyright (c) 2019-2027 @GermanBluefox <dogafox@gmail.com>

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
