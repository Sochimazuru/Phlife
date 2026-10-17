// Wallet top-up packages. Prices are provisional (set by the product owner; not live offers) and only apply
// once billing is properly enabled. Package ids are permanent: historical orders refer to them, so renaming a
// package changes only its display name. The server is the only source of truth for price, currency and
// award; clients send a package id only.

export interface TopUpPackage {
  id: string;
  name: string;
  /** Game money awarded after a verified payment. */
  award: number;
  /** Checkout price in whole naira (NGN is the settlement currency). */
  priceNgn: number;
  /** Reference price used for the comparison label. */
  referenceNgn: number;
}

export const TOPUP_PACKAGES: readonly TopUpPackage[] = [
  { id: "small_enjoyment", name: "Soft Life", award: 50_000, priceNgn: 800, referenceNgn: 1_000 },
  { id: "owambe", name: "Jolly", award: 300_000, priceNgn: 4_000, referenceNgn: 5_000 },
  { id: "big_step", name: "New Taker", award: 700_000, priceNgn: 8_000, referenceNgn: 10_000 },
  { id: "odogwu", name: "Agba Baller", award: 1_600_000, priceNgn: 15_000, referenceNgn: 20_000 },
];

export const packageById = (id: string) => TOPUP_PACKAGES.find((p) => p.id === id);

export type OrderStatus = "pending" | "paid" | "failed" | "cancelled" | "error";

export interface OrderDTO {
  id: string;
  packageId: string;
  packageName: string;
  amount: number;
  currency: string;
  award: number;
  status: OrderStatus;
  /** Safe, non-secret reference for support (the tx_ref). */
  reference: string;
  createdAt: string;
  updatedAt: string;
}

export interface BillingConfigDTO {
  enabled: boolean;
  mode: "test";
  currency: "NGN";
  reason?: string;
  /** Indicative USD per NGN from configuration only; never used for charging. */
  usdIndicativeRate?: number;
}
