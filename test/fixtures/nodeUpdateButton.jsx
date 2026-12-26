// Isolated browser fixture: the real host description of the tab "Intro", no ioBroker connection.
import React from 'react';
import { createRoot } from 'react-dom/client';
import { createTheme, ThemeProvider } from '@mui/material';
import Intro from '../../src-admin/src/tabs/Intro';

const HOST = 'system.host.test';
const theme = createTheme();

// Only the description of one host is rendered, everything else of the tab needs a backend
class TestIntro extends Intro {
    constructor(props) {
        super(props);
        this.state = { ...this.state, nodeUpdateSupported: true, hostsData: { [HOST]: props.hostData } };
    }

    componentDidMount() {}

    componentWillUnmount() {}

    render() {
        return this.getHostDescription(HOST);
    }
}

const root = createRoot(document.getElementById('root'));
let key = 0;
window.showHost = hostData =>
    root.render(
        <ThemeProvider theme={theme}>
            <TestIntro
                key={++key}
                t={text => text}
                theme={theme}
                hostData={{ alive: true, Platform: 'linux', ...hostData }}
            />
        </ThemeProvider>,
    );
