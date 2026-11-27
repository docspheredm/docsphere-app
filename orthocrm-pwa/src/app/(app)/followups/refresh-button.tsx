"use client";
import { useTransition } from "react";
import { RefreshCw } from "lucide-react";
import { refreshFollowups } from "../actions";

export function RefreshButton() {
  const [pending, start] = useTransition();
  return (
    <button className="btn-ghost" disabled={pending} onClick={() => start(async () => { await refreshFollowups(); })}>
      <RefreshCw size={16} className={pending ? "animate-spin" : ""} /> Refresh
    </button>
  );
}
