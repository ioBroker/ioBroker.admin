// Isolated browser fixture: the real rating dialog, the rating server is faked and nothing is sent anywhere.
import React from 'react';
import { createRoot } from 'react-dom/client';
import { createTheme, ThemeProvider } from '@mui/material';
import RatingDialog from '../../src-admin/src/dialogs/RatingDialog';
import translations from '../../src-admin/src/i18n/en.json';

// admin's own theme has a color "grey" for the buttons
const theme = createTheme({
    palette: { grey: { main: '#9e9e9e', dark: '#616161', light: '#e0e0e0', contrastText: '#000' } },
});
const t = (text, ...args) => {
    let result = translations[text] || text;
    args.forEach(value => (result = result.replace('%s', String(value))));
    return result;
};

window.votes = [];
window.alerts = [];
window.dialogClosed = 0;
window.alert = text => window.alerts.push(text);
window.fetch = async (url, options) => {
    if (options?.method === 'POST') {
        window.votes.push(JSON.parse(options.body));
        return { json: async () => ({ adapter: 'hue', rating: { r: 4, c: 1 } }) };
    }
    return { json: async () => ({ rating: {}, comments: [] }) };
};

createRoot(document.getElementById('root')).render(
    <ThemeProvider theme={theme}>
        <RatingDialog
            t={t}
            lang="en"
            uuid="test-uuid"
            version="3.9.0"
            adapter="hue"
            issuesUrl="https://github.com/iobroker-community-adapters/iobroker.hue/issues"
            currentRating={{ rating: { r: 4, c: 10 }, title: '' }}
            onClose={() => window.dialogClosed++}
        />
    </ThemeProvider>,
);
