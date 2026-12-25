// Isolated browser fixture: the real tab "Intro" with one host and its Node.js update dialog, no ioBroker connection.
import React from 'react';
import { createRoot } from 'react-dom/client';
import { createTheme, ThemeProvider } from '@mui/material';
import { I18n } from '@iobroker/gui-components';
import Intro from '../../src-admin/src/tabs/Intro';
import en from '../../src-admin/src/i18n/en.json';

const HOST = 'system.host.test';
const theme = createTheme();

I18n.extendTranslations(en, 'en');
I18n.setLanguage('en');

// Everything of the tab but the host and the dialog needs a backend
class TestIntro extends Intro {
    constructor(props) {
        super(props);
        this.state = {
            ...this.state,
            instances: [],
            nodeUpdateSupported: true,
            hostsData: {
                [HOST]: {
                    alive: true,
                    Platform: 'linux',
                    'Node.js': 'v22.19.0',
                    _nodeNewest: 'v22.21.1',
                    _nodeNewestNext: 'v24.12.0',
                },
            },
        };
        window.hostGoesOffline = () => this.setState({ hostsData: { [HOST]: { alive: false } } });
    }

    componentDidMount() {}

    componentWillUnmount() {}

    getInstancesCards() {
        return [
            <div
                key="host"
                id="host"
            >
                {this.getHostDescription(HOST)}
            </div>,
        ];
    }

    getLinkCards() {
        return [];
    }
}

createRoot(document.getElementById('root')).render(
    <ThemeProvider theme={theme}>
        <TestIntro
            t={I18n.t}
            theme={theme}
            // the answer of the host is not needed: the upgrade stays in progress
            socket={{ upgradeOsPackages: () => new Promise(() => {}) }}
        />
    </ThemeProvider>,
);
