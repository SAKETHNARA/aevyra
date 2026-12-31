# F5 Stage 1 — Planner Contracts

## Scope

Stage 1 is limited to shared TypeScript contracts, runtime validation, focused
unit tests, and this decision note. It establishes a provider-neutral boundary
between trip-planning inputs, place candidates, itinerary output, route
uncertainty, budget estimates, and AI responses.

The contracts preserve the handoff constraints from the future-module rules:

- Inputs that are unavailable are represented in `missingFields`; dates and
  prices are never silently invented.
- Place, route, itinerary, and budget values carry provenance or explicit
  estimate/unknown flags.
- Existing `PlanTripPage`, `TripPlanningStudio`, and `itineraryStore` remain
  unchanged. An adapter may translate the existing local itinerary shape into
  these contracts in a later stage.
- Stage 1 adds no provider client, database write, auth behavior, persistence
  migration, or UI rewrite.

## ₹0 and provider decision

The contract layer introduces no paid API and no Google Maps billing dependency.
The current executable AI boundary is Groq when configured, with a deterministic
fallback when it is unavailable. Although `@google/genai` is present as a
dependency, Stage 1 does not treat Gemini as an active runtime integration.
`AiPlannerEnvelope.provider` remains open to `groq`, `gemini`, and
`deterministic_fallback` so a later provider decision does not change the
consumer contract.

Nominatim, Overpass, MapLibre, the vector fallback, and the theme system are
outside this stage and remain untouched. Road routing remains
`osrm_or_policy_pending`; straight-line distances are explicitly marked as
Haversine estimates.

## Holds and open decisions

- **M4 hold:** no M4 migration, SQL execution, RLS/auth change, or remote
  verification is part of Stage 1. M4 reconciliation and deletion-guard work
  remains owner-approved work for a later stage.
- **Stage 7 hold:** no Stage 7 persistence, provider activation, or deployment
  work begins until the contract consumers, canonical membership model, and
  remote migration plan are approved.
- Decide whether `destinationOrRegion` becomes separate destination/region
  fields before adding UI adapters.
- Decide the authoritative road-routing provider and policy before exposing
  road ETAs or fares.
- Decide how verified hours, ticket prices, accommodation, and transport prices
  are sourced; unknown values must remain null with a disclaimer.
- Decide how the existing local trip/activity IDs map to `PlaceCandidate.id`,
  `ItineraryStop.placeCandidateId`, and `sourceIds` without rewriting history.

