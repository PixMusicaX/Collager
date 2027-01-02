import type { Metadata } from "next";
import { TravelStudio } from "@/components/TravelStudio";

export const metadata: Metadata = { title: "Travel · collager26" };

export default function TravelPage() {
  return <TravelStudio />;
}
