/**
 * Right-hand cluster of an immersive match header (room toolbar + game buttons). On narrow screens it
 * scrolls sideways instead of pushing buttons past the screen edge, where the page's overflow-hidden
 * would clip them away. Full header height leaves room for unread badges without a vertical scroll.
 */
export const MATCH_HEADER_TOOLS =
  'pointer-events-auto ml-auto flex h-full min-w-0 items-center gap-1.5 overflow-x-auto pr-1 [scrollbar-width:none] sm:gap-3 [&::-webkit-scrollbar]:hidden [&>*]:shrink-0'
