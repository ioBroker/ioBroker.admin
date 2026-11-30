export const INSTANCE_TITLE_WIDTH_KEY = 'Instances.titleWidth';
export const DEFAULT_INSTANCE_TITLE_WIDTH = 200;
export const MIN_INSTANCE_TITLE_WIDTH = 100;
export const MAX_INSTANCE_TITLE_WIDTH = 600;

type WidthStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export function clampInstanceTitleWidth(width: number): number {
    return Number.isFinite(width)
        ? Math.round(Math.min(MAX_INSTANCE_TITLE_WIDTH, Math.max(MIN_INSTANCE_TITLE_WIDTH, width)))
        : DEFAULT_INSTANCE_TITLE_WIDTH;
}

export function readInstanceTitleWidth(storage: WidthStorage): number {
    try {
        const stored = storage.getItem(INSTANCE_TITLE_WIDTH_KEY);
        const width = stored?.trim() ? Number(stored) : NaN;
        return Number.isInteger(width) && width >= MIN_INSTANCE_TITLE_WIDTH && width <= MAX_INSTANCE_TITLE_WIDTH
            ? width
            : DEFAULT_INSTANCE_TITLE_WIDTH;
    } catch {
        return DEFAULT_INSTANCE_TITLE_WIDTH;
    }
}

export function saveInstanceTitleWidth(storage: WidthStorage, width: number): void {
    try {
        const validated = clampInstanceTitleWidth(width);
        if (validated === DEFAULT_INSTANCE_TITLE_WIDTH) {
            storage.removeItem(INSTANCE_TITLE_WIDTH_KEY);
        } else {
            storage.setItem(INSTANCE_TITLE_WIDTH_KEY, validated.toString());
        }
    } catch {
        // A blocked/full browser storage must not prevent resizing the column.
    }
}
