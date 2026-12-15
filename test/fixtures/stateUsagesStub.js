/** Stands in for `@/helpers/stateUsages` in the browser test: the usages the instances would report */
export async function loadStateUsages() {
    await new Promise(resolve => setTimeout(resolve, 20));
    return window.usages;
}
