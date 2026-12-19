import React, { Component, type JSX } from 'react';

import {
    Dialog,
    DialogContent,
    DialogActions,
    DialogTitle,
    Rating,
    Button,
    IconButton,
    InputAdornment,
    TextField,
    List,
    ListItem,
    ListItemText,
    ListItemAvatar,
    InputLabel,
    MenuItem,
    FormControl,
    Select,
    Typography,
    Box,
    Alert,
} from '@mui/material';

import {
    HowToVote as VoteIcon,
    Close as CloseIcon,
    Info as InfoIcon,
    Forum as ForumIcon,
    BugReport as IssueIcon,
} from '@mui/icons-material';

import type { IobTheme, Translate } from '@iobroker/gui-components';
import { FORUM_URL, looksLikeQuestion } from '@/helpers/ratingQuestion';

const styles: Record<string, any> = {
    rating: {
        marginBottom: 20,
    },
    listRating: {
        marginRight: 8,
    },
    listTime: {
        opacity: 0.5,
        fontStyle: 'italic',
    },
    list: {
        // maxHeight: 200,
    },
    listOwn: (theme: IobTheme) => ({
        // decided by the type, not by the name - otherwise every new light theme (modernLight)
        // would get the dark colour of the else branch
        backgroundColor: theme.palette.mode === 'light' ? '#16516e2e' : theme.palette.secondary.dark,
    }),
    listTitle: (theme: IobTheme) => ({
        backgroundColor: theme.palette.primary.dark,
        pt: '4px',
        pb: '4px',
        mb: '4px',
        color: '#ffffff',
        textAlign: 'center',
    }),
    languageFilter: {
        width: 300,
    },
    ratingTextControl: {
        width: 'calc(100% - 138px)',
        marginRight: 8,
    },
    ratingLanguageControl: {
        width: 130,
    },
    noComments: {
        width: '100%',
        textAlign: 'center',
        marginTop: 16,
    },
    commentCount: {
        marginTop: 2,
        marginLeft: 8,
        opacity: 0.8,
        fontSize: 10,
        float: 'right',
    },
    infoText: {
        textAlign: 'left',
        fontSize: '14px',
    },
    infoTextContainer: {
        display: 'flex',
        paddingBottom: '10px',
        alignItems: 'center',
        gap: '10px',
    },
};

const LANGUAGES = [
    {
        id: 'en',
        title: 'English',
    },
    {
        id: 'de',
        title: 'Deutsch',
    },
    {
        id: 'ru',
        title: 'русский',
    },
    {
        id: 'pt',
        title: 'Portugues',
    },
    {
        id: 'nl',
        title: 'Nederlands',
    },
    {
        id: 'fr',
        title: 'français',
    },
    {
        id: 'it',
        title: 'Italiano',
    },
    {
        id: 'es',
        title: 'Espanol',
    },
    {
        id: 'pl',
        title: 'Polski',
    },
    {
        id: 'uk',
        title: 'Українська',
    },
    {
        id: 'zh-cn',
        title: '简体中文',
    },
];
// {
//     "adapter": "history",
//     "rating": {
//     "r": 3.5,
//         "c": 20
//     },
//     "3.0.1": {
//         "r": 3.8,
//         "c": 5
//     }
// }
export interface RatingDialogRepository {
    rating: {
        r: number;
        ts: number;
    };
    [version: string]: {
        r: number;
        ts: number;
    };
}

interface RatingDialogVotings {
    rating?: Record<string, { r: number; ts: number }>;
    comments?: Array<{ comment: string; lang: string; rating: number; ts: number; uuid: string; version: string }>;
}

interface RatingDialogProps {
    t: Translate;
    lang: string;
    uuid: string;
    version: string;
    currentRating: { rating?: { r: number; c: number }; title: string } | undefined;
    adapter: string;
    /** The issues of the adapter on GitHub, if its repository is known */
    issuesUrl?: string;
    onClose: (update?: RatingDialogRepository | null) => void;
}

interface RatingDialogState {
    ratingNumber: number | null;
    ratingComment: string;
    votings: RatingDialogVotings | null;
    ratingLang: string;
    filterLang: string;
    commentsByLanguage: Record<string, number>;
    /** The comment looks like a question: asked before it is sent */
    askQuestion: boolean;
}

class RatingDialog extends Component<RatingDialogProps, RatingDialogState> {
    constructor(props: RatingDialogProps) {
        super(props);

        this.state = {
            ratingNumber: 0,
            ratingComment: '',
            votings: null,
            ratingLang: this.props.lang,
            filterLang:
                (((window as any)._localStorage as Storage) || window.localStorage).getItem('app.commentLang') ||
                this.props.lang,
            commentsByLanguage: {},
            askQuestion: false,
        };
    }

    componentDidMount(): void {
        void fetch(`https://rating.iobroker.net/adapter/${this.props.adapter}?uuid=${this.props.uuid}`)
            .then(res => res.json())
            .then((votings: RatingDialogVotings) => {
                votings ||= {};
                votings.rating ||= {};
                const versions = Object.keys(votings.rating);
                versions.sort((a, b) =>
                    votings.rating![a].ts > votings.rating![b].ts
                        ? -1
                        : votings.rating![a].ts < votings.rating![b].ts
                          ? 1
                          : 0,
                );
                const commentsByLanguage: Record<string, number> = {};

                if (votings.comments) {
                    votings.comments.sort((a, b) => (a.ts > b.ts ? -1 : a.ts < b.ts ? 1 : 0));

                    votings.comments.forEach(comment => {
                        commentsByLanguage[comment.lang] = commentsByLanguage[comment.lang] || 0;
                        commentsByLanguage[comment.lang]++;
                    });
                }

                if (versions.length) {
                    const item = votings.rating[versions[0]];
                    this.setState({ votings, ratingNumber: item ? item.r : 0, commentsByLanguage });
                } else {
                    this.setState({ votings, commentsByLanguage });
                }
            });
    }

    setAdapterRating(
        adapter: string,
        version: string,
        rating: number,
        comment: string,
        lang: string,
    ): Promise<RatingDialogRepository | null> {
        return fetch('https://rating.iobroker.net/vote', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            redirect: 'follow',
            body: JSON.stringify({
                uuid: this.props.uuid,
                adapter,
                version,
                rating,
                comment,
                lang,
            }),
        })
            .then(res => res.json())
            .then((update: RatingDialogRepository & { adapter?: string }) => {
                window.alert(`${this.props.t('Vote:')} ${adapter}@${version}=${rating}`);
                delete update.adapter;
                return update;
            })
            .catch((e: unknown): null => {
                window.alert(`Cannot vote: ${e as Error}`);
                return null;
            });
    }

    /**
     * Renders the info text component, which explains the rating section
     */
    renderInfoText(): JSX.Element {
        return (
            <div style={styles.infoTextContainer}>
                <InfoIcon />
                <Typography style={styles.infoText}>{this.props.t('use GitHub for issues')}</Typography>
            </div>
        );
    }

    /** The links to the places where questions and errors are answered */
    renderQuestionLinks(): JSX.Element {
        return (
            <>
                <Button
                    size="small"
                    color="inherit"
                    href={FORUM_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    startIcon={<ForumIcon />}
                >
                    {this.props.t('Ask in the forum')}
                </Button>
                {this.props.issuesUrl ? (
                    <Button
                        size="small"
                        color="inherit"
                        href={this.props.issuesUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        startIcon={<IssueIcon />}
                    >
                        {this.props.t('Open an issue')}
                    </Button>
                ) : null}
            </>
        );
    }

    /** Shown while the comment looks like a question, before it is sent */
    renderQuestionHint(): JSX.Element | null {
        if (!looksLikeQuestion(this.state.ratingComment)) {
            return null;
        }
        return (
            <Alert
                severity="warning"
                sx={{ mt: 1, textAlign: 'left' }}
            >
                {this.props.t('rating question hint')}
                <Box sx={{ mt: 0.5 }}>{this.props.t('rating report on GitHub')}</Box>
                <Box sx={{ mt: 0.5, ml: -0.5, display: 'flex', flexWrap: 'wrap', gap: 1 }}>
                    {this.renderQuestionLinks()}
                </Box>
            </Alert>
        );
    }

    /** Asks before a comment that looks like a question is sent */
    renderQuestionDialog(item: { r: number; ts: number } | undefined): JSX.Element | null {
        if (!this.state.askQuestion) {
            return null;
        }
        return (
            <Dialog
                open={!0}
                onClose={() => this.setState({ askQuestion: false })}
                maxWidth="xs"
            >
                <DialogTitle>{this.props.t('A question in a rating?')}</DialogTitle>
                <DialogContent>
                    <Typography>{this.props.t('rating question hint')}</Typography>
                    <Typography sx={{ mt: 1 }}>{this.props.t('rating report on GitHub')}</Typography>
                    <Box sx={{ mt: 2, display: 'flex', flexWrap: 'wrap', gap: 1 }}>{this.renderQuestionLinks()}</Box>
                </DialogContent>
                <DialogActions>
                    <Button
                        color="grey"
                        onClick={() => {
                            this.setState({ askQuestion: false });
                            this.vote(item, true);
                        }}
                    >
                        {this.props.t('Send the rating anyway')}
                    </Button>
                    <Button
                        variant="contained"
                        autoFocus
                        onClick={() => this.setState({ askQuestion: false })}
                    >
                        {this.props.t('Back')}
                    </Button>
                </DialogActions>
            </Dialog>
        );
    }

    /**
     * Send the rating, or first ask if the comment looks like a question
     *
     * @param item the last rating of this user
     * @param asked the user was asked about the question already
     */
    vote(item: { r: number; ts: number } | undefined, asked = false): void {
        if (this.state.ratingNumber === item?.r && !this.state.ratingComment) {
            this.props.onClose();
            return;
        }
        if (!asked && looksLikeQuestion(this.state.ratingComment)) {
            this.setState({ askQuestion: true });
            return;
        }
        void this.setAdapterRating(
            this.props.adapter,
            this.props.version,
            this.state.ratingNumber || 5,
            this.state.ratingComment,
            this.state.ratingLang,
        ).then(update => this.props.onClose(update));
    }

    renderComments(): JSX.Element | null {
        if (this.state.votings?.comments && this.state.votings.comments.length) {
            const found = this.state.votings.comments.find(
                comment =>
                    !(this.state.filterLang && this.state.filterLang !== '_' && comment.lang !== this.state.filterLang),
            );

            return (
                <div style={{ width: '100%', textAlign: 'left' }}>
                    <Box
                        component="h3"
                        sx={styles.listTitle}
                    >
                        {this.props.t('Comments')}
                    </Box>
                    <FormControl
                        variant="standard"
                        style={styles.languageFilter}
                    >
                        <InputLabel>{this.props.t('Show comments in language')}</InputLabel>
                        <Select
                            variant="standard"
                            value={this.state.filterLang}
                            onChange={e => {
                                (((window as any)._localStorage as Storage) || window.localStorage).setItem(
                                    'app.commentLang',
                                    e.target.value,
                                );
                                this.setState({ filterLang: e.target.value });
                            }}
                        >
                            <MenuItem value="_">
                                {this.props.t('All')}{' '}
                                <span style={styles.commentCount}>{this.state.votings.comments.length}</span>
                            </MenuItem>
                            {LANGUAGES.map(item => (
                                <MenuItem
                                    key={item.id}
                                    value={item.id}
                                >
                                    {item.title}{' '}
                                    {this.state.commentsByLanguage[item.id] ? (
                                        <span style={styles.commentCount}>
                                            {this.state.commentsByLanguage[item.id]}
                                        </span>
                                    ) : null}
                                </MenuItem>
                            ))}
                        </Select>
                    </FormControl>
                    <List
                        style={styles.list}
                        dense
                        disablePadding
                    >
                        {found &&
                            this.state.votings.comments.map((comment, i) => {
                                if (
                                    this.state.filterLang &&
                                    this.state.filterLang !== '_' &&
                                    comment.lang !== this.state.filterLang
                                ) {
                                    return null;
                                }
                                return comment ? (
                                    <ListItem
                                        key={i}
                                        title={comment.uuid ? this.props.t('Your comment') : ''}
                                        sx={{ '&.MuiListItem-root': comment.uuid ? styles.listOwn : undefined }}
                                        dense
                                    >
                                        <ListItemAvatar style={styles.listRating}>
                                            <Rating
                                                readOnly
                                                defaultValue={comment.rating}
                                                size="small"
                                            />
                                        </ListItemAvatar>
                                        <ListItemText
                                            primary={comment.comment}
                                            secondary={`${new Date(comment.ts).toLocaleString()} / v${comment.version}`}
                                            sx={{ '& .MuiListItemText-secondary': styles.listTime }}
                                        />
                                    </ListItem>
                                ) : null;
                            })}
                        {!found && (
                            <div style={styles.noComments}>{this.props.t('No comments in selected language')}</div>
                        )}
                    </List>
                </div>
            );
        }
        return null;
    }

    render(): JSX.Element {
        let item: { r: number; ts: number } | undefined;
        let versions: string[] | undefined;
        if (this.state.votings) {
            const votings = this.state.votings.rating || {};
            versions = Object.keys(votings);
            versions.sort((a, b) => (votings[a].ts > votings[b].ts ? -1 : votings[a].ts < votings[b].ts ? 1 : 0));
            if (versions.length) {
                item = votings[versions[0]];
            }
        }

        return (
            <Dialog
                open={!0}
                onClose={() => this.props.onClose()}
            >
                <DialogTitle>{`${this.props.t('Review')} ${this.props.adapter}${this.props.version ? `@${this.props.version}` : ''}`}</DialogTitle>
                <DialogContent
                    style={{ textAlign: 'center' }}
                    title={this.props.currentRating?.title || ''}
                >
                    {this.renderInfoText()}
                    <Rating
                        style={styles.rating}
                        name={this.props.adapter}
                        value={this.props.version ? this.state.ratingNumber : this.props.currentRating?.rating?.r}
                        size="large"
                        readOnly={!this.props.version}
                        onChange={(_event, newValue) => this.setState({ ratingNumber: newValue })}
                    />
                    {this.props.version ? (
                        <div style={{ width: '100%', textAlign: 'left' }}>
                            <TextField
                                variant="standard"
                                style={styles.ratingTextControl}
                                value={this.state.ratingComment}
                                label={this.props.t('Comment to version')}
                                helperText={this.props.t('Max length %s characters', 200)}
                                onChange={e => this.setState({ ratingComment: e.target.value })}
                                slotProps={{
                                    input: {
                                        endAdornment: this.state.ratingComment ? (
                                            <InputAdornment position="end">
                                                <IconButton
                                                    tabIndex={-1}
                                                    size="small"
                                                    onClick={() => this.setState({ ratingComment: '' })}
                                                >
                                                    <CloseIcon />
                                                </IconButton>
                                            </InputAdornment>
                                        ) : null,
                                    },
                                    htmlInput: {
                                        maxLength: 200,
                                    },
                                }}
                            />
                            <FormControl
                                variant="standard"
                                style={styles.ratingLanguageControl}
                            >
                                <InputLabel>{this.props.t('Language')}</InputLabel>
                                <Select
                                    variant="standard"
                                    value={this.state.ratingLang}
                                    onChange={e => this.setState({ ratingLang: e.target.value })}
                                >
                                    {LANGUAGES.map(it => (
                                        <MenuItem
                                            key={it.id}
                                            value={it.id}
                                        >
                                            {it.title}
                                        </MenuItem>
                                    ))}
                                </Select>
                            </FormControl>
                            {this.renderQuestionHint()}
                        </div>
                    ) : null}
                    {this.props.version ? (
                        <div style={{ paddingTop: 20, paddingBottom: 16 }}>
                            {this.props.t(
                                'Rate how good this version of the adapter works on your system. You can vote for every new version.',
                            )}
                        </div>
                    ) : null}

                    {versions && item ? (
                        <div>
                            {this.props.t(
                                'You voted for %s on %s',
                                versions[0],
                                new Date(item.ts).toLocaleDateString(),
                            )}
                        </div>
                    ) : null}
                    {this.renderComments()}
                </DialogContent>
                <DialogActions>
                    {this.props.version && (
                        <Button
                            variant="contained"
                            autoFocus
                            color="primary"
                            disabled={!this.state.ratingNumber || this.state.votings === null}
                            onClick={() => this.vote(item)}
                            startIcon={<VoteIcon />}
                        >
                            {this.props.t('Rate')}
                        </Button>
                    )}
                    <Button
                        autoFocus={!this.props.version}
                        variant="contained"
                        onClick={() => this.props.onClose()}
                        color="grey"
                        startIcon={<CloseIcon />}
                    >
                        {this.props.t('Close')}
                    </Button>
                </DialogActions>
                {this.renderQuestionDialog(item)}
            </Dialog>
        );
    }
}

export default RatingDialog;
