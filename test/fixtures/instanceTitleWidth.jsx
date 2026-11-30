// Isolated browser fixture: real instance rows, no ioBroker connection or object writes.
import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { createTheme, ThemeProvider } from '@mui/material';
import InstanceRow from '../../src-admin/src/components/Instances/InstanceRow';
import translations from '../../src-admin/src/i18n/en.json';
import {
    clampInstanceTitleWidth,
    readInstanceTitleWidth,
    saveInstanceTitleWidth,
} from '../../src-admin/src/helpers/instanceTitleWidth';

const theme = createTheme();
const context = {
    adminInstance: 'admin.0',
    hosts: [],
    lang: 'en',
    t: (text, ...args) => {
        let result = translations[text] || text;
        args.forEach(value => (result = result.replace('%s', String(value))));
        return result;
    },
    themeType: 'light',
    theme,
    getInstanceStatus: () => 'green',
    socket: { isAdministrator: () => true },
    repositoryWorker: {},
    expertMode: false,
    maxCompactGroupNumber: 1,
    states: {},
    onToggleExpanded: () => {},
    onRegisterClose: () => {},
    hasAnyResource: false,
    lockedChange: null,
    lockedDelete: null,
};

// The details and dialog contents need a backend; keep the real summary, edit button and dialog state.
class TestRow extends InstanceRow {
    renderDetails() {
        return <div data-testid="details">Instance details</div>;
    }

    renderEditNameDialog() {
        return <div role="dialog">Edit title</div>;
    }
}

function Fixture() {
    const [width, setWidth] = useState(() => readInstanceTitleWidth(localStorage));
    const onChange = value => {
        window.titleWidthChanges = (window.titleWidthChanges || 0) + 1;
        const next = clampInstanceTitleWidth(value);
        setWidth(next);
        saveInstanceTitleWidth(localStorage, next);
    };
    return (
        <ThemeProvider theme={theme}>
            {[0, 1].map(idx => {
                const id = `mqtt.${idx}`;
                const instance = {
                    id,
                    host: 'local',
                    mode: 'daemon',
                    enabled: true,
                    obj: { common: { name: 'mqtt', title: 'MQTT', enabled: true, mode: 'daemon' }, native: {} },
                };
                const item = {
                    id,
                    name: 'MQTT Broker Client Kamera Einfahrt mit einem sehr langen Anzeigenamen',
                    nameId: id,
                    running: true,
                    alive: true,
                    connected: true,
                    connectedToHost: true,
                    logLevel: 'info',
                    logLevelObject: 'info',
                    usedResources: [],
                    inputOutput: { stateInput: 0, stateOutput: 0 },
                    memRss: 20,
                    allowInstanceSettings: true,
                    allowInstanceLink: true,
                    allowInstanceDelete: true,
                };
                return (
                    <TestRow
                        key={id}
                        id={id}
                        idx={idx}
                        instance={instance}
                        item={item}
                        context={context}
                        titleWidth={width}
                        titleResizeTabIndex={idx === 0 ? 0 : -1}
                        onTitleWidthChange={onChange}
                        saveScrollPosition={() => {}}
                    />
                );
            })}
        </ThemeProvider>
    );
}

const root = createRoot(document.getElementById('root'));
window.unmountFixture = () => root.unmount();
root.render(<Fixture />);
