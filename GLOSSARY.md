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
