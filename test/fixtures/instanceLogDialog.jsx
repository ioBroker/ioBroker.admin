// Isolated browser fixture: the log of one instance with a faked connection
import React from 'react';
import { createRoot } from 'react-dom/client';
import { createTheme, ThemeProvider } from '@mui/material';
import { I18n } from '@iobroker/gui-components';
import InstanceLogDialog from '../../src-admin/src/components/Instances/InstanceLogDialog';
import en from '../../src-admin/src/i18n/en.json';

I18n.extendTranslations(en, 'en');
I18n.setLanguage('en');

const pad = (value, length = 2) => String(value).padStart(length, '0');
const fileLine = (ts, severity, text) => {
    const d = new Date(ts);
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}.${pad(d.getMilliseconds(), 3)}  - \u001b[32m${severity}\u001b[39m: ${text}`;
};

const start = Date.now() - 60_000;
let onLog;
const socket = {
    getState: async () => ({ val: true, lc: start }),
    getCompactHosts: async () => [],
    registerLogHandler: cb => (onLog = cb),
    unregisterLogHandler: () => {},
    sendTo: async (_instance, _command, { source }) => {
        await new Promise(resolve => {
            window.answer = window.answer ? (first => () => (first(), resolve()))(window.answer) : resolve;
        });
        return source === 'demo.0'
            ? {
                  lines: Array.from({ length: window.count }, (_, i) =>
                      fileLine(start + 100 * (i + 1), 'info', `demo.0 (12) entry ${i + 1}`),
                  ),
                  until: Date.now(),
              }
            : { lines: [fileLine(start, 'info', 'host.nuc instance system.adapter.demo.0 started with pid 12')] };
    },
};
window.log = text => onLog({ severity: 'info', ts: Date.now() + 1000, from: 'demo.0', message: `demo.0 (12) ${text}` });

window.openLog = (count, mode = 'light') => {
    window.count = count;
    createRoot(document.getElementById('root')).render(
        <ThemeProvider theme={createTheme({ palette: { mode } })}>
            <InstanceLogDialog
                socket={socket}
                t={I18n.t}
                themeType={mode}
                instanceId="demo.0"
                host="nuc"
                adminInstance="admin.0"
                running
                canStart
                onClose={() => {}}
            />
        </ThemeProvider>,
    );
};
