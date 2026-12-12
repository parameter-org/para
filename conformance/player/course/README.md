# Player conformance

A course that checks a player against the [player specification](../../../docs/src/content/docs/spec/player.md). Open it in a player and go through every card.

- A **lesson** checks itself as it is shown. Each line says `pass` or `fail`, and a line that waits on something loading says `waiting` until it does.
- A **question** asks you to do one thing, and then says `pass` or `fail`. Where the player's own behaviour is the check, such as which report it records, the card says what the player should do.

Each check carries `data-conformance="pass"`, `"fail"`, or `"waiting"`, so a player's own tests can open the course and look for any `fail`.
