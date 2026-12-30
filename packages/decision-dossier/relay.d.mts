/** Install the Pages relay before the framed document's own scripts run. */
export function installDecisionRelay(parentOrigin: string): () => void;
/** Relay over a port belonging to an already established connection. */
export function relayDecisionPort(port: MessagePort): () => void;
