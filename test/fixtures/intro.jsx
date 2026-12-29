// Isolated browser fixture: saves the cards of the tab "Intro". The socket is faked, it only keeps what is written.
import Intro from '../../src-admin/src/tabs/Intro';

window.saveCards = async (systemConfig, state) => {
    let written = null;
    const tab = {
        state,
        setState: () => {},
        props: {
            showAlert: () => {},
            socket: {
                getSystemConfig: async () => JSON.parse(JSON.stringify(systemConfig)),
                setSystemConfig: async config => {
                    written = config;
                },
            },
        },
    };
    await Intro.prototype.saveCards.call(tab);
    return written;
};
