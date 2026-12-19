/**
 * Einmalige Wahl beim ersten Öffnen der Gesundheitsseite: sachlich oder mit Mio.
 * Die Prüfung selbst bleibt gleich; nur die Darstellung wird festgehalten.
 */
import React from 'react';
import { Button, Dialog, DialogContent, DialogTitle, Stack, Typography } from '@mui/material';
import type { Translate } from './messages';

export default function MioChoiceDialog({
    onChoose,
    t,
}: {
    onChoose: (withMio: boolean) => void;
    t: Translate;
}): React.JSX.Element {
    return (
        <Dialog
            open
            // Kein onClose: Escape und Klick daneben sollen den Dialog nicht schließen, sonst bliebe der Standard unbemerkt.
            maxWidth="sm"
            fullWidth
            aria-labelledby="mio-choice-title"
        >
            <DialogTitle id="mio-choice-title">{t('How should Health look?')}</DialogTitle>
            <DialogContent dividers>
                <Typography
                    variant="body2"
                    color="text.secondary"
                >
                    {t('The checks stay the same. You can change this later in Settings.')}
                </Typography>
                <Stack
                    spacing={1.5}
                    sx={{ mt: 2 }}
                >
                    <Button
                        variant="outlined"
                        onClick={() => onChoose(false)}
                        sx={{ justifyContent: 'flex-start', textAlign: 'left', py: 1.5 }}
                    >
                        <Stack>
                            <Typography variant="subtitle2">{t('Plain')}</Typography>
                            <Typography
                                variant="caption"
                                color="text.secondary"
                            >
                                {t('A help symbol and factual texts, without playful remarks.')}
                            </Typography>
                        </Stack>
                    </Button>
                    <Button
                        variant="outlined"
                        onClick={() => onChoose(true)}
                        sx={{ justifyContent: 'flex-start', textAlign: 'left', py: 1.5 }}
                    >
                        <Stack>
                            <Typography variant="subtitle2">{t('With Mio')}</Typography>
                            <Typography
                                variant="caption"
                                color="text.secondary"
                            >
                                {t('The cat Mio, with his remarks about the findings.')}
                            </Typography>
                        </Stack>
                    </Button>
                </Stack>
            </DialogContent>
        </Dialog>
    );
}
