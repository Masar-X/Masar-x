/**
 * CSS custom property published by `BottomBannerStack` while the web-only
 * banners are on screen (issue #503).
 *
 * Anything pinned to the bottom of the viewport that has to stay clickable,
 * such as the chat composer, adds this to its own bottom padding instead of
 * guessing a fixed offset. The variable is absent when the stack is not
 * mounted, so every consumer needs a `0px` fallback.
 */
export const BOTTOM_BANNER_STACK_HEIGHT_VAR = "--bottom-banner-stack-height";
