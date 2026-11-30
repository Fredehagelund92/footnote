/** Notifications: the outbox relay, which writes the inbox items. */
export {
  createRelay,
  mayChange,
  outboxRelayJob,
  relayAfterChanges,
  relayOutbox,
  type Relay,
  type RelayOptions,
  type RelayPass,
} from './relay.ts'
