# Software Factory

Shared domain vocabulary for the local-first software factory operating on `no-more-css`.

## Tasks and Runs

**Task**:
A kind of work the factory performs, defined once and run many times (such as implementing a ticket or fixing review threads).
_Avoid_: job, workflow

**Trigger**:
The event that starts a run.

**Run**:
One autonomous execution of a task, from trigger to finish, that never waits for a human.
_Avoid_: session (when referring to factory runs)

**Session**:
An interactive human-and-agent conversation (such as grilling a spec or running `/implement` by hand), distinct from a headless factory run.

**Runner**:
The isolated execution environment where a run executes.
_Avoid_: server, host, box, compute, sandbox

## Tickets and State

**Ticket**:
A self-contained, tracer-bullet slice of a spec, stored as a markdown file next to its spec.

**Ticket tracker**:
The system where tickets live and humans schedule work.
_Avoid_: issue tracker, ticket manager, project board

**Ticket state**:
A ticket's position in the queue, split between durable states (`draft`, `ready`, `done`) and transient states (`in progress`, `in review`, `blocked`, `waiting for quota`).

## Services and Safety

**Git host**:
Where branches, pull requests, and code reviews live.
_Avoid_: code host, forge

**Orchestrator**:
The component that receives triggers, starts runs on runners, and tracks which tickets are queued, in progress, or finished.
_Avoid_: dispatcher, scheduler

**Observability platform**:
Where runs report logs, status, and activity so a human can inspect what happened inside each run.
_Avoid_: monitoring, dashboard

**Brake**:
A gate that slows the factory down to protect quality: automated checks, automated review, and human review.

---

# CSS Framework

Shared domain vocabulary for the `no-more-css` stylesheet architecture.

## Layers

**Core**:
The imported base stylesheet covering standard HTML5 semantic elements, native browser primitives, top-level landmark defaults, theme tokens, and curated utilities.
_Avoid_: classless base, reset-only

**Component**:
A reusable UI design pattern or ARIA widget not provided natively by HTML, shipped in the components bundle and as a copy-paste recipe.
_Avoid_: widget, pattern

**Layout**:
A copy-paste page structure built from semantic HTML landmarks and modern CSS, never distributed as an imported stylesheet.
_Avoid_: template, shell, page component

**Teaching layer**:
The vertical discipline across Core, Components, and Layouts that uses idiomatic source CSS, annotated documentation, and breakout guides to teach modern CSS.
_Avoid_: tutorial layer, docs-only

## Theming

**Semantic intent**:
A universal status or emphasis role (such as primary, secondary, success, danger, warning, info, surface, or disabled) that sets local context colors consumed by any element or component.
_Avoid_: color variant, component color class

**Surface modifier**:
A modifier (such as outline or muted) that changes how an element or component renders its active semantic intent.
_Avoid_: style variant

**Derived override token**:
An optional, unset state token evaluated at point of use that falls back to automatic color derivation unless explicitly overridden by the developer.
_Avoid_: computed token, default state token
