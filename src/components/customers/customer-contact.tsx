"use client";

import { Mail, Phone, User, X } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { SiWhatsapp } from "react-icons/si";

import { Modal, SHEET_CLASS } from "@/components/ui/modal";
import { customerWhatsappUrl } from "@/lib/customers/whatsapp";
import { cn } from "@/lib/utils";

export type CustomerContact = {
  id?: string;
  name: string;
  email: string | null;
  phone: string | null;
  whatsappNumber: string | null;
};

/**
 * The customer's contact lines — email, phone and a WhatsApp link — the same
 * everywhere a customer is shown (owner request, 2026-12-24).
 */
export function CustomerContactLines({ customer, className }: { customer: CustomerContact; className?: string }) {
  const whatsappLink = customerWhatsappUrl(customer.whatsappNumber);
  if (!customer.email && !customer.phone && !whatsappLink) {
    return <p className={cn("text-[13px] text-zinc-400", className)}>No contact details yet</p>;
  }
  return (
    <ul className={cn("space-y-1.5 text-[13px]", className)}>
      {customer.email ? (
        <li>
          <a href={`mailto:${customer.email}`} className="inline-flex items-center gap-2 text-zinc-700 hover:text-indigo-600 hover:underline">
            <Mail aria-hidden="true" className="size-3.5 text-zinc-400" />
            {customer.email}
          </a>
        </li>
      ) : null}
      {customer.phone ? (
        <li>
          <a href={`tel:${customer.phone}`} className="inline-flex items-center gap-2 text-zinc-700 hover:text-indigo-600 hover:underline">
            <Phone aria-hidden="true" className="size-3.5 text-zinc-400" />
            {customer.phone}
          </a>
        </li>
      ) : null}
      {whatsappLink ? (
        <li>
          <a href={whatsappLink} target="_blank" rel="noreferrer noopener" className="inline-flex items-center gap-2 text-zinc-700 hover:text-emerald-700 hover:underline">
            <SiWhatsapp aria-hidden="true" className="size-3.5 text-[#25D366]" />
            {customer.whatsappNumber}
            <span className="sr-only">(opens WhatsApp)</span>
          </a>
        </li>
      ) : null}
    </ul>
  );
}

/**
 * The customer's name as a button that opens a small popup with their contact
 * details and a link to WhatsApp (and to the full customer page when allowed).
 */
export function CustomerContactButton({
  customer,
  canOpenProfile = false,
  className,
  headingClassName,
}: {
  customer: CustomerContact;
  canOpenProfile?: boolean;
  className?: string;
  /** Makes the name the page's <h1>, with these classes. The popup stays outside it. */
  headingClassName?: string;
}) {
  const [open, setOpen] = useState(false);
  const titleId = `customer-contact-${customer.id ?? customer.name}`;
  const trigger = (
    <button type="button" onClick={() => setOpen(true)} className={cn("text-right font-medium text-indigo-600 hover:underline", className)}>
      {customer.name}
    </button>
  );

  return (
    <>
      {headingClassName ? <h1 className={headingClassName}>{trigger}</h1> : trigger}
      {open ? (
        <Modal open onClose={() => setOpen(false)} labelledBy={titleId} className={cn(SHEET_CLASS, "sm:max-w-sm")}>
          <div className="flex items-start justify-between gap-3 border-b border-zinc-100 px-5 py-4">
            <div className="flex items-center gap-3">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-indigo-50 text-indigo-600">
                <User aria-hidden="true" className="size-4" />
              </span>
              <div>
                <p className="text-xs text-zinc-500">Customer</p>
                <h2 id={titleId} className="text-[15px] font-semibold text-zinc-900">
                  {customer.name}
                </h2>
              </div>
            </div>
            <button type="button" onClick={() => setOpen(false)} aria-label="Close" className="rounded-[8px] p-1.5 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700">
              <X aria-hidden="true" className="size-4" />
            </button>
          </div>
          <div className="px-5 py-4">
            <CustomerContactLines customer={customer} />
          </div>
          {canOpenProfile && customer.id ? (
            <div className="border-t border-zinc-100 px-5 py-3 text-right">
              <Link href={`/customers/${customer.id}`} className="text-[13px] font-medium text-indigo-600 hover:underline">
                Open customer page
              </Link>
            </div>
          ) : null}
        </Modal>
      ) : null}
    </>
  );
}
