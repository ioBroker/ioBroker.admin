// Isolated browser fixture: the pictures of hosts, categories, users and groups next to their names
import React from 'react';
import { createRoot } from 'react-dom/client';
import { createTheme, ThemeProvider } from '@mui/material';
import { I18n } from '@iobroker/gui-components';
import EntityIcon, { HostIcon, HostList, TextWithIcons } from '../../src-admin/src/components/EntityIcon';
import UserDeleteDialog from '../../src-admin/src/components/Users/UserDeleteDialog';
import GroupDeleteDialog from '../../src-admin/src/components/Users/GroupDeleteDialog';
import EnumDeleteDialog from '../../src-admin/src/components/Enums/EnumDeleteDialog';
import en from '../../src-admin/src/i18n/en.json';

I18n.extendTranslations(en, 'en');
I18n.setLanguage('en');

const picture = color =>
    `data:image/svg+xml;base64,${btoa(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"><rect width="8" height="8" fill="${color}"/></svg>`)}`;
const pictures = { nuc: picture('red'), user: picture('green'), group: picture('blue'), enum: picture('teal') };

// the picture that cannot be loaded was tried
window.addEventListener('error', () => (window.brokenShown = true), true);

const root = createRoot(document.getElementById('root'));
const show = element => root.render(<ThemeProvider theme={createTheme()}>{element}</ThemeProvider>);

const socket = {
    getCompactHosts: async () => [
        { _id: 'system.host.nuc', common: { name: 'nuc', icon: pictures.nuc } },
        { _id: 'system.host.pi', common: { name: 'pi' } },
        { _id: 'system.host.broken', common: { name: 'broken', icon: 'data:image/png;base64,AAAA' } },
    ],
};

window.showHosts = () =>
    show(
        <>
            <p id="id">
                <HostIcon
                    socket={socket}
                    host="system.host.nuc"
                />
            </p>
            <p id="broken">
                <HostIcon
                    socket={socket}
                    host="broken"
                />
            </p>
            <p id="offline">
                <HostIcon
                    socket={{ getCompactHosts: () => Promise.reject(new Error('no connection')) }}
                    host="nuc"
                />
            </p>
            <p id="list">
                <TextWithIcons text={hosts => `Is updated on: ${hosts} now`}>
                    <HostList
                        socket={socket}
                        hosts={[{ host: 'nuc', note: '1.2.3' }, { host: 'pi' }]}
                    />
                </TextWithIcons>
            </p>
            <p id="noEnumPicture">
                <EntityIcon type="enum" />
            </p>
        </>,
    );

const props = { t: I18n.t, getText: text => text, getName: text => text, styles: {}, onClose: () => {} };
const object = (type, id) => ({ _id: id, type, common: { name: type, icon: pictures[type] }, native: {} });
window.showDelete = type => {
    const Dialog = { user: UserDeleteDialog, group: GroupDeleteDialog, enum: EnumDeleteDialog }[type];
    show(
        <Dialog
            {...props}
            {...{ [type]: object(type, `system.${type}.test`) }}
            deleteUser={() => {}}
            deleteGroup={() => {}}
            deleteEnum={() => {}}
        />,
    );
};
