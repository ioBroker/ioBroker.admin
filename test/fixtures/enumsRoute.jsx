// Isolated browser fixture: the real enums tab. The connection is faked, it only keeps the objects in memory.
import React from 'react';
import { createRoot } from 'react-dom/client';
import { createTheme, ThemeProvider } from '@mui/material';
import EnumsMain from '../../src-admin/src/components/Enums/EnumsMain';

const theme = createTheme({
    palette: { grey: { main: '#9e9e9e', dark: '#616161', light: '#e0e0e0', contrastText: '#000' } },
});
const root = createRoot(document.getElementById('root'));
let key = 0;
let objects = {};
let onChange = null;

const getEnum = (id, name) => ({ _id: id, type: 'enum', common: { name, members: [] }, native: {} });
const change = (id, obj) => {
    if (obj) {
        objects[id] = obj;
    } else {
        delete objects[id];
    }
    onChange?.(id, obj);
};
window.deleteEnum = id => change(id, null);

const socket = {
    isAdministrator: () => true,
    subscribeObject: async (_pattern, cb) => (onChange = cb),
    unsubscribeObject: async () => (onChange = null),
    subscribeState: async () => {},
    unsubscribeState: () => {},
    getForeignObjects: async () => JSON.parse(JSON.stringify(objects)),
    getObjects: async () => objects,
    getObjectsById: async () => ({}),
    getObject: async id => objects[id],
    setObject: async (id, obj) => change(id, JSON.parse(JSON.stringify(obj))),
    delObject: async id => change(id, null),
};

window.closeEnums = () => root.render(null);

/** Open the tab anew with the current address, as after a reload of the page */
window.openEnums = () => {
    // no assistant for an empty system and no object list, it needs much more of the connection
    window.localStorage.setItem('enumsWizardOffered', 'true');
    window.localStorage.setItem('enumsShowObjects', 'false');
    objects = Object.fromEntries(
        [
            getEnum('enum.rooms', 'Rooms'),
            getEnum('enum.rooms.bath', 'Bath'),
            getEnum('enum.rooms.upstairs', 'Upstairs'),
            getEnum('enum.rooms.upstairs.büro/süd', 'Office'),
            getEnum('enum.functions', 'Functions'),
            getEnum('enum.functions.light', 'Light'),
        ].map(obj => [obj._id, obj]),
    );
    root.render(
        <ThemeProvider theme={theme}>
            <div style={{ height: 800 }}>
                <EnumsMain
                    key={++key}
                    socket={socket}
                    t={(text, ...args) => args.reduce((result, arg) => result.replace('%s', arg), text)}
                    lang="en"
                    theme={theme}
                    themeType="light"
                />
            </div>
        </ThemeProvider>,
    );
};
