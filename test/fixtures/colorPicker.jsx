// Isolated browser fixture: the color picker of the real user dialog. The parent keeps the user in its state.
import React from 'react';
import { createRoot } from 'react-dom/client';
import { createTheme, ThemeProvider } from '@mui/material';
import UserEditDialog from '../../src-admin/src/components/Users/UserEditDialog';

const theme = createTheme({
    palette: { grey: { main: '#9e9e9e', dark: '#616161', light: '#e0e0e0', contrastText: '#000' } },
});
const root = createRoot(document.getElementById('root'));

class Users extends React.Component {
    constructor(props) {
        super(props);
        this.state = {
            user: {
                _id: 'system.user.test',
                type: 'user',
                common: { name: 'test', password: 'secret', enabled: true, color: props.color },
                native: {},
            },
        };
    }

    static getDerivedStateFromError(error) {
        window.crash = error.message;
        return { crash: true };
    }

    render() {
        if (this.state.crash) {
            return null;
        }
        window.color = this.state.user.common.color;
        return (
            <UserEditDialog
                open
                t={text => text}
                lang="en"
                theme={theme}
                styles={{}}
                users={[this.state.user]}
                user={this.state.user}
                getText={text => (typeof text === 'object' ? text?.en : text) || ''}
                socket={{ getState: async () => null, getObject: async () => null }}
                onChange={user =>
                    this.props.late ? setTimeout(() => this.setState({ user }), 0) : this.setState({ user })
                }
                saveData={() => {}}
                onClose={() => {}}
            />
        );
    }
}

let key = 0;
window.openUser = (color, late) => {
    window.crash = null;
    root.render(
        <ThemeProvider theme={theme}>
            <Users
                key={++key}
                color={color}
                late={late}
            />
        </ThemeProvider>,
    );
};
