/** Stands in for `@/helpers/pushRequest` in the browser tests: the plain answer of sendTo */
export async function sendPushRequest(socket, instance, command, message) {
    return socket.sendTo(instance, command, message);
}
