import { WorkloadLines } from "@/components/orders/workload";
import type { OutsourcedWorkerDetail } from "@/lib/outsourced-workers/queries";
import { getWorkload } from "@/lib/outsourced-workers/workload-queries";
import { listAssignableServices } from "@/lib/services/queries";
import { ServiceRatesPanel } from "./service-rates-panel";
import { PanelLink, WorkerPanel } from "./worker-panel";

/** The Workload tab: what they're working on now, per unit (2026-11-11). */
export async function WorkloadTab({ workerId }: { workerId: string }) {
  const workload = await getWorkload(workerId);

  return (
    <WorkerPanel
      title="Current workload"
      description="Pending, processing and refill tasks. Delivered out of what was asked, and what's left."
      action={<PanelLink href={`/orders?outsourcedWorker=${workerId}`}>Their orders</PanelLink>}
    >
      <WorkloadLines workload={workload} className="px-5 py-4 sm:px-6" />
    </WorkerPanel>
  );
}

/** The Rates tab: what they charge per service. */
export async function RatesTab({ worker, canEdit }: { worker: OutsourcedWorkerDetail; canEdit: boolean }) {
  const services = canEdit ? await listAssignableServices() : [];

  return (
    <WorkerPanel title="Rates" description="What they charge per unit. Auto-fills an item's cost when you assign them.">
      <ServiceRatesPanel workerId={worker.id} rates={worker.rates} services={services} canEdit={canEdit} />
    </WorkerPanel>
  );
}
