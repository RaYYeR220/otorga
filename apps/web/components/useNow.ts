"use client";

import { useEffect, useState } from "react";

/** Unix seconds, ticking every second, corrected by the server clock offset. */
export function useNow(serverNow?: number): number {
  const [offset, setOffset] = useState(0);
  const [now, setNow] = useState(() => Math.floor(Date.now() / 1000));
  useEffect(() => {
    if (serverNow) setOffset(serverNow - Math.floor(Date.now() / 1000));
  }, [serverNow]);
  useEffect(() => {
    const id = setInterval(() => setNow(Math.floor(Date.now() / 1000)), 1000);
    return () => clearInterval(id);
  }, []);
  return now + offset;
}
