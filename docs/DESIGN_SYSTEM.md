# Aevyra Unified Premium Design System

Phase 3.5 consolidates the existing palette and glass architecture without changing palette identifiers, theme preference storage, routes, or application state schemas.

## Source of truth

- Palette definitions: `frontend/src/themes/palettes.ts`
- Theme application and persistence: `frontend/src/store/themeStore.tsx`
- Global semantic tokens and glass primitives: `frontend/src/index.css`
- Reusable glass controls: `frontend/src/components/glass/GlassPrimitives.tsx`
- Motion tiers and reduced-motion behavior: `frontend/src/motion/`

## Canonical semantic tokens

| Token | Purpose |
| --- | --- |
| `--accent-primary`, `--accent-secondary`, `--accent-text`, `--accent-earth` | Palette-driven accents |
| `--accent-gradient` / `--gold-gradient` | Palette-driven primary action gradient |
| `--bg-canvas`, `--bg-surface`, `--bg-elevated`, `--bg-glass` | Page and glass surfaces |
| `--surface-input`, `--surface-selected` | Inputs and selected controls |
| `--text-primary`, `--text-secondary`, `--text-muted` | Content hierarchy |
| `--glass-border`, `--glass-border-subtle`, `--glass-border-strong`, `--border-focus` | Borders and focus boundaries |
| `--shadow-glass-sm`, `--shadow-glass-md`, `--shadow-glass-lg`, `--shadow-card` | Elevation and glass shadows |
| `--interactive-hover-bg`, `--interactive-disabled-bg`, `--interactive-disabled-text` | Interaction states |
| `--status-success`, `--status-warning`, `--status-error`, `--status-info` | Palette-independent semantic status colors |
| `--hero-deep`, `--hero-text`, `--hero-muted` | Readable interface overlays over natural photography |

The five existing palettes remain unchanged: Imperial Horizon, Himalayan Escape, Sandstone Dusk, Backwater Monsoon, and Highland Cobalt. The existing `aevyra_theme_prefs_v2` storage key remains unchanged.

## Component conventions

- Use `GlassCard`, `GlassPanel`, `GlassButton`, `GlassInput`, `GlassDropdown`, `GlassTabs`, `GlassModal`, `GlassTooltip`, `GlassEmptyState`, and `GlassSkeleton` before creating new glass surfaces.
- Use palette tokens for interface accents; never recolor destination photography, mountain imagery, sunrise, terrain, or 3D materials.
- Use `:focus-visible` rings from `--border-focus` and maintain 44px minimum interactive targets on touch layouts.
- Use existing motion tiers. No continuous animation is added for Phase 3.5.

## Contrast note

Token names and state mappings are centralized for consistent behavior across light, dark, and system modes. WCAG AA contrast has not been formally measured in this phase; manual verification should prioritize muted labels, placeholders, selected controls, and text over photography.
