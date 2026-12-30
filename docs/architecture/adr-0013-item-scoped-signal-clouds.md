# ADR 0013: Item-scoped Signal Clouds

## Status

Accepted

Date: 2026-12-20.

Implementation status: pending.

## Context

Items need an optional ordered association with centrally defined Signal
Clouds. This extends the configurable showcase model in ADR 0001 while
preserving bounded authoring, YAML portability and existing runtime authority.
It introduces no generic form builder, conditional questions, content types,
submission backend or vertical-specific behavior. Existing single-choice,
replacement-only answers, no public counters, no comments and no personal-data
collection remain unchanged.

## Decision

### Content contract

An Item may declare:

```yaml
signal_clouds:
  - cloud-id-a
  - cloud-id-b
```

- An absent property inherits globally enabled clouds in existing configuration
  order. An explicit empty array selects no clouds. A nonempty array selects
  clouds in declared item order.
- References to disabled clouds are valid and retained, but excluded from
  public rendering.
- Unknown, duplicate or ambiguous references are invalid. Reject null, scalars,
  mappings, nested arrays, non-string entries and blank strings.
- Identity is case-sensitive with existing surrounding whitespace normalization.
  Reject ambiguous normalized identities in custom associations without
  requiring unrelated legacy cleanup.
- Diagnostics identify the item file and array index. Invalid input must never
  silently become inheritance. No migration or materialization of inheritance
  is mandatory.

### Runtime and visitor state

Use one shared pure domain policy for validation and resolution. The server
owns effective-list resolution against the complete registry before availability
filtering, preserving existing enabled semantics. Supply the same resolved list
to SignalCloud and VisitorBrief. An empty effective list hides the entire
visitor question/brief section; FAQ eligibility remains independent and
unchanged. SSR remains deterministic and storage-free.

Preserve existing item/cloud storage keys and option IDs. Answers outside the
effective list remain dormant; removed options count as unanswered. Restore
dormant answers when the same identities become applicable and valid again,
using current editorial labels. Never transfer answers between items or recycle
identities for different meanings. Mounted components must revalidate on item
identity, association, order and option changes. No storage migration or
server-side answer persistence is introduced.

### Studio authoring

Expose three explicit modes:

- **Inherit:** omit or remove the property.
- **Custom:** persist a nonempty ordered array; no selection is invalid.
- **No clouds:** persist an empty array.

Provide accessible ordering, identify disabled clouds and preserve submitted
values after errors. Older forms omitting the new group preserve existing
associations on edit and inherit on creation. Preserve unrelated item fields.
Validate before writes and upload side effects.

### Referential integrity and Local concurrency

Cloud and option IDs remain immutable through Studio. Reject deletion of
explicitly referenced clouds, including references from draft items and
references to disabled clouds, and report referencing items. Inherited items
do not pin particular cloud IDs. Do not cascade mutations. Enforce checks at
shared write boundaries; unreadable or malformed reference sources fail closed.
Disabling and reactivating clouds preserves associations.

Use bounded form-load revision checks for affected writes. Recheck references
after asynchronous preparation and immediately before persistence. Serialize
application-controlled reference checks and writes, and rescan item membership
before cloud deletion. These checks do not provide transaction guarantees
against external filesystem writers; external edits require validation before
publication. No general persistence refactor is included.

### Authority and portability

Visitor remains read-only. Local uses existing bounded authoring authority.
Hosted and Demo item/cloud authoring remain unavailable. No route, mutation or
repository allow-list expands, and Redis gains no editorial responsibilities.
Future Hosted support requires separate authorization, consistent repository
snapshots and atomic persistence.

Preserve existing scaffold defaults. Upgrade preserves client content and
configuration. Use shared validation and actionable Content Doctor diagnostics;
strict Doctor fails on relevant invalid references. Valid disabled associations
are not readiness warnings.

## Consequences

Existing items retain inherited behavior without content rewrites. Explicit
associations provide bounded selection and ordering while centralized definitions
remain authoritative. Dormant browser answers survive editorial applicability
changes without becoming answers to different items or meanings.

Studio writes and cloud deletion require reference validation and bounded stale
edit/race protection. Local serialization has an explicit external-writer limit.
Implementation and qualification remain pending; this ADR records an approved
contract, not completed functionality or observed verification.

## Required verification

Cover all three modes, malformed references, ordering, normalized identity
ambiguity, legacy compatibility, disabled references, rejected mutations without
side effects, stale edits, delete-versus-associate races and runtime denials.
Cover SSR/hydration, browser navigation, dormant answers, copy/contact summary
correctness, scaffold and upgrade behavior.

Canonical gates for implementation are focused tests, `npm test`,
`npm run check`, `npm run content:validate`, `npm run content:doctor`, strict
Doctor on clean fixtures (`npm run content:doctor -- --strict`) and
`npm run build`. These are required future checks, not results of this decision.

## Implementation sequence

1. ISC-M003: domain policy and validation.
2. ISC-M004: Visitor runtime.
3. ISC-M005: Studio authoring.
4. ISC-M006: referential integrity and bounded concurrency.
5. ISC-M007: regression and portability.
6. ISC-M008: Linea Infissi qualification.
