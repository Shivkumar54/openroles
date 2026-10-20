import type { Metadata } from "next";
import { AppliedPage } from "@/components/AppliedPage";

export const metadata: Metadata = { title: "Applied — openroles", robots: { index: false } };

export default function Applied() {
  return <AppliedPage />;
}
