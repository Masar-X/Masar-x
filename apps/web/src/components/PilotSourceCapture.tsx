"use client";

import { useEffect } from "react";

import { rememberPilotSource } from "@/lib/pilot";

/**
 * Records the pilot survey source from `?src=` on whatever page the link
 * lands on (#456), so a WhatsApp link to the home page still attributes the
 * student who signs up two clicks later. Renders nothing and never throws:
 * if cookies are blocked, the signup page still reads the URL directly.
 */
export function PilotSourceCapture() {
  useEffect(() => {
    try {
      rememberPilotSource(window.location.search);
    } catch {
      // Cookie storage unavailable — the signup page falls back to the URL.
    }
  }, []);

  return null;
}
