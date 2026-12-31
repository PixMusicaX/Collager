import type { Metadata } from "next";
import { Studio } from "@/components/Studio";

export const metadata: Metadata = { title: "Default · collager26" };

export default function DefaultPage() {
  return <Studio />;
}
