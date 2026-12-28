/**
 * Whether a number meets a condition like `>30000`, as it stands in the news of ioBroker.
 *
 * The news come from the internet, so the condition is read and never executed. One that cannot be read is not met.
 *
 * @param value number to check
 * @param condition comparison operator and a number
 */
export function compareNumber(value: number, condition: string): boolean {
    const m = /^\s*(>=|<=|>|<|===?|!==?)\s*(-?\d+(?:\.\d+)?)\s*$/.exec(String(condition));
    if (!m) {
        return false;
    }
    const limit = parseFloat(m[2]);
    switch (m[1]) {
        case '>=':
            return value >= limit;
        case '<=':
            return value <= limit;
        case '>':
            return value > limit;
        case '<':
            return value < limit;
        case '!=':
        case '!==':
            return value !== limit;
        default:
            return value === limit;
    }
}
