# ADR-001: Modular Monolith

## Status
Accepted

## Context
PayLink has multiple business modules with
different responsibilities.

We need clear module boundaries without
introducing distributed deployment complexity.

## Decision
Use a NestJS Modular Monolith with
Hexagonal Architecture inside business modules.

## Alternatives
- Traditional layered monolith
- Microservices

## Consequences
- Simpler deployment and debugging.
- Clear business module boundaries.
- Easier future service extraction.
- Requires discipline to prevent
  cross-module coupling.
