"use client";

import { Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/input";
import { CURRENCIES } from "@/lib/finance/money";
import { clearServiceRateAction, setServiceRateAction } from "@/lib/outsourced-workers/actions";
import type { ServiceRateRow } from "@/lib/outsourced-workers/queries";

/**
 * An External Worker's price per service — owner-directed, confirmed
 * directly (2026-10-08): "subscriber service by Zia charges are 3.5pkr for
 * 1 subscriber." Looked up by `assignOrderItemWorker`
 * (`src/lib/orders/service.ts`) to auto-fill cost when assigning this
 * worker to an Order Item.
 *
 * Restyled 2026-11-03: rows with real buttons instead of underlined text
 * links, and the "add a rate" controls in their own tinted row. Same actions.
 * 2026-12-28: a rate sheet running edge to edge inside its panel.
 */
export function ServiceRatesPanel({
  workerId,
  rates,
  services,
  canEdit,
}: {
  workerId: string;
  rates: readonly ServiceRateRow[];
  services: readonly { id: string; name: string; categoryName: string }[];
  canEdit: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [editingServiceId, setEditingServiceId] = useState<string | null>(null);
  const [rateValue, setRateValue] = useState("");
  const [currency, setCurrency] = useState("PKR");
  const [addingServiceId, setAddingServiceId] = useState("");

  const ratedServiceIds = useMemo(() => new Set(rates.map((r) => r.serviceId)), [rates]);
  const unratedServices = useMemo(() => services.filter((s) => !ratedServiceIds.has(s.id)), [services, ratedServiceIds]);

  const openEdit = (rate: ServiceRateRow) => {
    setEditingServiceId(rate.serviceId);
    setRateValue(rate.rate);
    setCurrency(rate.currency);
  };

  const save = (serviceId: string) => {
    startTransition(async () => {
      const result = await setServiceRateAction({ workerId, serviceId, rate: rateValue, currency });
      if (result.ok) {
        toast.success(result.message);
        setEditingServiceId(null);
        setAddingServiceId("");
        router.refresh();
      } else {
        toast.error(result.error);
      }
    });
  };

  const clear = (serviceId: string) => {
    startTransition(async () => {
      const result = await clearServiceRateAction({ workerId, serviceId });
      if (result.ok) {
        toast.success(result.message);
        router.refresh();
      } else {
        toast.error(result.error);
      }
    });
  };

  const currencySelect = (label: string) => (
    <Select aria-label={label} value={currency} onChange={(event) => setCurrency(event.target.value)} className="w-20 sm:w-24">
      {CURRENCIES.map((code) => (
        <option key={code} value={code}>
          {code}
        </option>
      ))}
    </Select>
  );

  return (
    <div>
      {rates.length === 0 ? (
        <p className="px-5 py-8 text-center text-[13px] text-zinc-500">
          No rates set yet{canEdit ? " — add one below." : "."}
        </p>
      ) : (
        <ul className="divide-y divide-zinc-100">
          {rates.map((rate) => {
            const editing = editingServiceId === rate.serviceId;
            return (
              <li key={rate.serviceId} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3.5 text-[13px] hover:bg-zinc-50/70 sm:px-6">
                <span className="min-w-0 flex-1 font-medium text-zinc-900">{rate.serviceName}</span>
                {editing ? (
                  <div className="flex w-full items-center gap-2 sm:w-auto">
                    <Input
                      aria-label={`Rate for ${rate.serviceName}`}
                      inputMode="decimal"
                      value={rateValue}
                      onChange={(event) => setRateValue(event.target.value)}
                      className="w-0 min-w-0 flex-1 tabular-nums sm:w-28 sm:flex-none"
                      autoFocus
                    />
                    {currencySelect(`Currency for ${rate.serviceName}`)}
                    <Button variant="primary" size="sm" onClick={() => save(rate.serviceId)} disabled={pending || !rateValue.trim()}>
                      Save
                    </Button>
                    <Button variant="ghost" size="sm" onClick={() => setEditingServiceId(null)} disabled={pending}>
                      Cancel
                    </Button>
                  </div>
                ) : (
                  <>
                    <span className="whitespace-nowrap text-[15px] font-semibold tabular-nums text-zinc-900">
                      {rate.rate} {rate.currency}
                      <span className="text-xs font-normal text-zinc-500"> / unit</span>
                    </span>
                    {canEdit ? (
                      <div className="ml-auto flex items-center gap-1 sm:ml-0 sm:border-l sm:border-zinc-200 sm:pl-3">
                        <Button variant="ghost" size="sm" onClick={() => openEdit(rate)} disabled={pending}>
                          Edit
                        </Button>
                        <Button variant="dangerGhost" size="sm" onClick={() => clear(rate.serviceId)} disabled={pending}>
                          Clear
                        </Button>
                      </div>
                    ) : null}
                  </>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {canEdit && unratedServices.length > 0 ? (
        <div className="flex flex-wrap items-center gap-2 border-t border-zinc-100 bg-zinc-50/70 px-5 py-3 sm:px-6">
          <Plus aria-hidden="true" className="size-4 text-zinc-400" />
          <Select
            aria-label="Add a rate for a service"
            value={addingServiceId}
            onChange={(event) => {
              setAddingServiceId(event.target.value);
              setRateValue("");
              setCurrency("PKR");
            }}
            className="w-auto min-w-0 flex-1 sm:min-w-56 sm:flex-none"
          >
            <option value="">Add a rate for…</option>
            {unratedServices.map((service) => (
              <option key={service.id} value={service.id}>
                {service.categoryName} · {service.name}
              </option>
            ))}
          </Select>
          {addingServiceId ? (
            <>
              <Input
                aria-label="Rate"
                inputMode="decimal"
                value={rateValue}
                onChange={(event) => setRateValue(event.target.value)}
                placeholder="e.g. 0.4"
                className="w-28 tabular-nums"
              />
              {currencySelect("Currency")}
              <Button variant="primary" size="sm" onClick={() => save(addingServiceId)} disabled={pending || !rateValue.trim()}>
                Add rate
              </Button>
            </>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
