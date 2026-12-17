/**
 * Update of the Docker container of a host through iob-docker-agent (https://github.com/ioBroker/iob-docker-agent)
 *
 * js-controller (from 8.1, feature `CONTROLLER_DOCKER_UPDATE`) reports the agent that serves its container in
 * `system.host.<host>.dockerAgent`, asks it to update with the host command `updateDockerImage` and shows the
 * progress in `dockerUpdateStatus`.
 */

/** Category of the system notification of js-controller about a newer image */
export const DOCKER_UPDATE_CATEGORY = 'dockerUpdate';

/** Category of the system notification of js-controller that the update of the container failed */
export const DOCKER_IMAGE_UPDATE_FAILED_CATEGORY = 'dockerImageUpdateFailed';

/** Feature of js-controller: host commands `updateDockerImage` and `checkDockerImage` */
export const FEATURE_DOCKER_UPDATE = 'CONTROLLER_DOCKER_UPDATE';

/** The agent writes `agent.json` at least every hour; older than this, it is gone. Same as in js-controller */
export const DOCKER_AGENT_STALE_MS = 2 * 60 * 60_000 + 5 * 60_000;

/** An image, as the agent reports it */
export interface DockerImageInfo {
    /** The reference the container was created with, e.g. `iobroker/iobroker:latest` */
    ref: string;
    /** The image ID */
    id: string;
    /** The digest in the registry */
    digest?: string;
    /** The version of the image */
    version?: string;
    /** When the image was built */
    created?: string;
}

/** What `system.host.<host>.dockerAgent` holds: `agent.json` of the agent */
export interface DockerAgentInfo {
    /** Version of the agent */
    version: string;
    /** When the agent wrote it, ms */
    seen: number;
    /** The commands the agent takes */
    commands: string[];
    /** The container of the host */
    container: { id: string; name: string; image: DockerImageInfo };
    /** The last check for a newer image */
    update?: { checked: number; available: boolean; digest?: string; error?: string };
}

/** The steps of an update, see `DockerUpdateState` of js-controller */
export type DockerUpdateState =
    | 'backup'
    | 'requested'
    | 'pulling'
    | 'recreating'
    | 'starting'
    | 'done'
    | 'upToDate'
    | 'rolledBack'
    | 'failed'
    | 'checked';

/** The steps after which nothing happens any more */
export const DOCKER_UPDATE_FINAL_STATES: readonly DockerUpdateState[] = [
    'done',
    'upToDate',
    'rolledBack',
    'failed',
    'checked',
];

/** The steps of a running update, in their order */
export const DOCKER_UPDATE_STEPS: readonly DockerUpdateState[] = [
    'backup',
    'requested',
    'pulling',
    'recreating',
    'starting',
];

/** What `system.host.<host>.dockerUpdateStatus` holds */
export interface DockerUpdateStatus {
    /** ID of the request */
    requestId: string;
    /** `update` or `check` */
    command: string;
    /** The step */
    state: DockerUpdateState;
    /** The result, or what went wrong */
    message?: string;
    /** Start, ms */
    start: number;
    /** End, ms */
    end?: number;
    /** The image before */
    from?: DockerImageInfo;
    /** The image after */
    to?: DockerImageInfo;
    /** The last lines of what the agent did */
    log: string[];
}

/** What the host commands `updateDockerImage` and `checkDockerImage` answer */
export interface DockerUpdateAnswer {
    success: boolean;
    requestId?: string;
    error?: string;
}

const STATES: readonly string[] = [...DOCKER_UPDATE_STEPS, ...DOCKER_UPDATE_FINAL_STATES];

function isObject(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseJson(val: unknown): Record<string, unknown> | null {
    if (typeof val !== 'string' || !val) {
        return null;
    }
    try {
        const data: unknown = JSON.parse(val);
        return isObject(data) ? data : null;
    } catch {
        return null;
    }
}

function parseImage(data: unknown): DockerImageInfo | undefined {
    if (!isObject(data) || typeof data.ref !== 'string' || typeof data.id !== 'string') {
        return undefined;
    }
    return {
        ref: data.ref,
        id: data.id,
        digest: typeof data.digest === 'string' ? data.digest : undefined,
        version: typeof data.version === 'string' ? data.version : undefined,
        created: typeof data.created === 'string' ? data.created : undefined,
    };
}

/**
 * The agent that serves the container of a host, from `system.host.<host>.dockerAgent`
 *
 * @param val value of the state
 * @param now the time now, ms
 * @returns null if no agent serves it, it did not write for two hours or it cannot update
 */
export function parseDockerAgent(val: unknown, now = Date.now()): DockerAgentInfo | null {
    const data = parseJson(val);
    if (
        !data ||
        typeof data.seen !== 'number' ||
        now - data.seen > DOCKER_AGENT_STALE_MS ||
        !Array.isArray(data.commands) ||
        !data.commands.includes('update') ||
        !isObject(data.container)
    ) {
        return null;
    }
    const image = parseImage(data.container.image);
    if (!image) {
        return null;
    }
    const update = isObject(data.update) ? data.update : null;
    return {
        version: typeof data.version === 'string' ? data.version : '',
        seen: data.seen,
        commands: data.commands.filter((item): item is string => typeof item === 'string'),
        container: {
            id: typeof data.container.id === 'string' ? data.container.id : '',
            name: typeof data.container.name === 'string' ? data.container.name : '',
            image,
        },
        update:
            update && typeof update.checked === 'number'
                ? {
                      checked: update.checked,
                      available: update.available === true,
                      digest: typeof update.digest === 'string' ? update.digest : undefined,
                      error: typeof update.error === 'string' ? update.error : undefined,
                  }
                : undefined,
    };
}

/**
 * The last or the running update of the container, from `system.host.<host>.dockerUpdateStatus`
 *
 * @param val value of the state
 * @returns null if it holds none
 */
export function parseDockerUpdateStatus(val: unknown): DockerUpdateStatus | null {
    const data = parseJson(val);
    if (
        !data ||
        typeof data.requestId !== 'string' ||
        typeof data.state !== 'string' ||
        !STATES.includes(data.state) ||
        typeof data.start !== 'number'
    ) {
        return null;
    }
    return {
        requestId: data.requestId,
        command: typeof data.command === 'string' ? data.command : 'update',
        state: data.state as DockerUpdateState,
        message: typeof data.message === 'string' ? data.message : undefined,
        start: data.start,
        end: typeof data.end === 'number' ? data.end : undefined,
        from: parseImage(data.from),
        to: parseImage(data.to),
        log: Array.isArray(data.log) ? data.log.filter((line): line is string => typeof line === 'string') : [],
    };
}

/**
 * Whether an update of the container runs
 *
 * @param status the status of the host
 */
export function isDockerUpdateRunning(status: DockerUpdateStatus | null): boolean {
    return !!status && status.command === 'update' && !DOCKER_UPDATE_FINAL_STATES.includes(status.state);
}

/**
 * The version of an image to show: its version, else the start of its digest or ID
 *
 * @param image the image
 */
export function imageVersionText(image: DockerImageInfo | undefined): string {
    if (!image) {
        return '';
    }
    if (image.version) {
        return image.version;
    }
    const hash = image.digest || image.id;
    return hash.replace(/^sha256:/, '').slice(0, 12);
}
