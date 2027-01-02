/** `skipped`: the user did not want to wait for it */
export type InstallStatus = 'waiting' | 'running' | 'done' | 'error' | 'skipped';

export interface InstallItem {
    adapter: string;
    status: InstallStatus;
}

export interface InstallProgress {
    /** Something is installed at the moment or waits for it */
    busy: boolean;
    /** Which one is being installed, counted from 1 */
    current: number;
    total: number;
    /** The adapter that is being installed */
    running: string;
    failed: string[];
    skipped: string[];
}

/** How far the installation is */
export function getInstallProgress(items: InstallItem[]): InstallProgress {
    const withStatus = (...status: InstallStatus[]): string[] =>
        items.filter(item => status.includes(item.status)).map(item => item.adapter);
    const skipped = withStatus('skipped');
    const finished = withStatus('done', 'error').length;
    const total = items.length - skipped.length;

    return {
        busy: !!withStatus('waiting', 'running').length,
        current: Math.min(finished + 1, total),
        total,
        running: withStatus('running')[0] || '',
        failed: withStatus('error'),
        skipped,
    };
}

/**
 * Installs the adapters of the setup wizard one after another.
 *
 * Only this page knows what is still to be installed. So the wizard must not leave it, or let admin restart, while the
 * queue is busy: the rest would never be installed.
 */
export class InstallQueue {
    private items: InstallItem[] = [];

    private working = false;

    /**
     * @param install installs one adapter and returns the exit code
     * @param onChange called with every change
     */
    constructor(
        private readonly install: (adapter: string) => Promise<number | undefined>,
        private readonly onChange: (items: InstallItem[]) => void,
    ) {}

    /**
     * Install these adapters, and those of an earlier selection no more if they still wait.
     * What is installed already, or is being installed, is not installed again: it would be a second instance.
     */
    select(adapters: string[]): void {
        const kept = this.items.filter(({ status }) => status === 'done' || status === 'running');
        const added = adapters.filter(adapter => !kept.some(item => item.adapter === adapter));
        this.set([...kept, ...added.map((adapter): InstallItem => ({ adapter, status: 'waiting' }))]);
        void this.work();
    }

    /** Do not wait any longer. What is being installed now is finished by the host, also without this page */
    skip(): void {
        this.set(
            this.items.map(item =>
                item.status === 'waiting' || item.status === 'running' ? { ...item, status: 'skipped' } : item,
            ),
        );
    }

    private set(items: InstallItem[]): void {
        this.items = items;
        this.onChange(items);
    }

    private setStatus(adapter: string, status: InstallStatus): void {
        this.set(this.items.map(item => (item.adapter === adapter ? { ...item, status } : item)));
    }

    private async work(): Promise<void> {
        if (this.working) {
            return;
        }
        this.working = true;
        for (;;) {
            const next = this.items.find(({ status }) => status === 'waiting');
            if (!next) {
                break;
            }
            this.setStatus(next.adapter, 'running');
            let exitCode: number | undefined;
            try {
                exitCode = await this.install(next.adapter);
            } catch (e) {
                console.error(`Cannot install ${next.adapter}: ${e as Error}`);
                exitCode = 1;
            }
            this.setStatus(next.adapter, exitCode ? 'error' : 'done');
        }
        this.working = false;
    }
}
