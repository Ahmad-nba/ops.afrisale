import type { Metadata } from "next";
import { SellerLayoutClient } from "@/components/seller/SellerLayoutClient";

export const metadata: Metadata = {
  title: "Afrisale Seller",
  description: "Manage your Afrisale catalogue and orders.",
};

/**
 * Seller section chrome. Moved out of the root layout (unchanged visually) so
 * the admin console can define its own full-width layout independently.
 */
export default function SellerLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <SellerLayoutClient>{children}</SellerLayoutClient>;
}
