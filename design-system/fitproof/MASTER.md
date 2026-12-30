# FitProof design system

Based on UI/UX Pro Max: the "Accessible & Ethical" style, its navy palette and
the "News Editorial" type pairing. Its suggested marketplace page pattern was
left out because FitProof is a single-purpose tool.

- **Idea:** a proof sheet. Text taken from the resume is always set in the serif
  face with a rule beside it, so proof never looks like the app's own words.
- **Type:** Newsreader for headings and quotes, Roboto for everything else.
  Body text is at least 16px; only counts and the footer go down to 14px.
- **Color:** tokens live in `src/app/globals.css`. Navy is for actions, focus
  and the brand. Green, amber and red are only for statuses and errors.
- **Status:** always an icon and a word, never color alone.
- **Layout:** one column on phones, two from 768px. Rules and space separate
  things. No card grids, gradients or decoration.
- **Controls:** at least 44px high, with a 3px navy focus ring.
- **Motion:** color changes and the loading spinner only. The spinner stops when
  the visitor prefers reduced motion.
- **Light mode only** for now.
