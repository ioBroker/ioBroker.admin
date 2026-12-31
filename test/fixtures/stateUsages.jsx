// Isolated browser fixture: the usages of a state, as in the object dialog and in the delete dialog (`compact`)
import React from 'react';
import { createRoot } from 'react-dom/client';
import { createTheme, ThemeProvider } from '@mui/material';
import { I18n } from '@iobroker/gui-components';
import StateUsages from '../../src-admin/src/components/Object/StateUsages';
import de from '../../src-admin/src/i18n/de.json';

I18n.extendTranslations(de, 'de');
I18n.setLanguage('de');

const socket = {
    getCurrentInstance: async () => 'admin.0',
    getObjectViewSystem: async () => ({}),
    sendTo: async () => window.usages,
};
let root;

/** Show what the backend answers */
window.showUsages = (usages, compact) => {
    window.usages = usages;
    root?.unmount();
    root = createRoot(document.getElementById('root'));
    root.render(
        <ThemeProvider theme={createTheme()}>
            <StateUsages
                socket={socket}
                id="hue.0.lamp.on"
                t={I18n.t}
                lang="de"
                compact={compact}
            />
        </ThemeProvider>,
    );
};
