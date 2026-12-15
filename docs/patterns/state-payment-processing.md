# Design Pattern Catalogue: State Pattern for Payment Processing

- **Pattern:** State (GoF behavioral pattern)
- **Owner:** Student 3 — Payment Processing
- **Final code:** `src/modules/payment-processing/domain/`
- **Related tests:** `tests/unit/payment-processing/payment-state.test.ts`
- **Brief reference:** Payment lifecycle states and transition rules in Section 2.5

## 1. Problem solved

A payment can be initiated, held, submitted to a biller, completed, refused, timed out, or refunded after a definitive failure. Each state permits only a small set of next states. A timeout is especially sensitive: `UNKNOWN` must keep the wallet hold until a later status query or callback confirms success or refusal. Directly refunding an unknown payment can return money after a biller has actually charged it.

Centralizing transition checks in payment orchestration makes invalid edges easy to introduce as new outcomes are added. The State pattern assigns the allowed next states to a handler for each canonical payment state. Invalid edges raise `InvalidPaymentStateTransitionError` before the aggregate changes state.

## 2. Original implementation before the refactor

The pre-refactor snapshot in commit `1151b06` used one static transition map in `PaymentStateMachine`. This was already restrictive, but state policy lived in one central class rather than in per-state handlers:

```ts
export class PaymentStateMachine {
  private static readonly TRANSITIONS: Readonly<
    Partial<Record<PaymentState, readonly PaymentState[]>>
  > = {
    [PaymentState.INITIATED]: [PaymentState.FUNDS_HELD, PaymentState.REJECTED],
    [PaymentState.FUNDS_HELD]: [PaymentState.SENT_TO_BILLER],
    [PaymentState.SENT_TO_BILLER]: [
      PaymentState.COMPLETED,
      PaymentState.FAILED,
      PaymentState.UNKNOWN,
    ],
    [PaymentState.UNKNOWN]: [PaymentState.COMPLETED, PaymentState.FAILED],
    [PaymentState.FAILED]: [PaymentState.REFUNDED],
  };

  static canTransition(from: PaymentState, to: PaymentState): boolean {
    return this.TRANSITIONS[from]?.includes(to) ?? false;
  }

  static requireTransition(from: PaymentState, to: PaymentState): void {
    if (!this.canTransition(from, to)) {
      throw new ValidationError(
        `Invalid payment state transition: ${from} -> ${to}`,
        "INVALID_PAYMENT_TRANSITION",
        { from, to },
      );
    }
  }
}
```

## 3. AI prompt and proposed solution

The Phase 1 prompt recorded in `docs/prompt-log.md` asked for a pure TypeScript GoF State pattern for all eight canonical states, outbound ports and stubs, shared event contracts, and append-only state history.

The proposed design was a `PaymentStateHandler` contract, one handler per payment state, a registry that resolves the handler for a state, a `Payment` aggregate that delegates transitions to its current handler, and state-history entries containing the prior state, next state, cause, actor, and timestamp.

The initial AI-generated payment diagram drafts are also preserved in `docs/prompt-log.md`: one invented noncanonical states and another refunded immediately after a timeout. Those drafts were rejected before implementation.

## 4. Critique of the proposed solution

The state-per-class structure fits the eight canonical states and keeps allowed transitions next to the state that owns them. It also gives terminal states an explicit representation with no allowed successors. However, the payment state classes should remain small and free of side effects: wallet calls, biller requests, persistence, and event publication belong in application services and repositories.

The static transition map was concise and already rejected invalid edges, so adding classes is more code. The refactor is justified here by keeping each state's transition policy explicit as lifecycle behavior evolves. The final registry reuses stateless handler instances; per-payment state history remains on the aggregate and in repository/database records rather than mutable shared handler objects.

Review of the generated diagrams caught two financial defects: invented states that contradicted Section 2.5, and automatic release/refund on an ambiguous timeout. The final model keeps `UNKNOWN -> COMPLETED` or `UNKNOWN -> FAILED -> REFUNDED`; it has no direct `UNKNOWN -> REFUNDED` edge.

## 5. Final implementation

`PaymentStateHandler` exposes `state`, `isTerminal`, `allowedNextStates`, `canTransitionTo`, and `transitionTo`. `BasePaymentState` rejects invalid transitions through `InvalidPaymentStateTransitionError`. `PaymentStateRegistry` maps each enum value to its handler, and `PaymentStateMachine` provides the domain facade. `Payment.transition()` records the transition cause, actor, and timestamp before replacing its state handler. `PrismaPaymentRepository` writes state history and the corresponding lifecycle outbox event.

| Current state | Valid next states |
| --- | --- |
| `INITIATED` | `FUNDS_HELD`, `REJECTED` |
| `FUNDS_HELD` | `SENT_TO_BILLER` |
| `SENT_TO_BILLER` | `COMPLETED`, `FAILED`, `UNKNOWN` |
| `UNKNOWN` | `COMPLETED`, `FAILED` |
| `FAILED` | `REFUNDED` |
| `COMPLETED` | none (terminal) |
| `REJECTED` | none (terminal) |
| `REFUNDED` | none (terminal) |

Examples of invalid transitions include `UNKNOWN -> REFUNDED`, `COMPLETED -> FAILED`, and `REJECTED -> FUNDS_HELD`.

## 6. Repository folder

The pattern implementation is in `src/modules/payment-processing/domain/`: `payment-state.enum.ts`, `payment-state.pattern.ts`, `payment-state.ts`, and `payment.entity.ts`. Persistence history is adapted in `src/modules/payment-processing/infrastructure/prisma-payment.repository.ts`.
