"use client";

import type { OrderItemStatus } from "@/generated/prisma/client";
import {
  Ban,
  Camera,
  Banknote,
  CheckCircle2,
  Hourglass,
  ChevronRight,
  MessageSquareText,
  Pencil,
  Trash2,
  PenLine,
  Plus,
  RotateCcw,
  Send,
  UserRound,
  UserRoundX,
  XCircle,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, useTransition } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { DeadlineCountdown, formatDeadlineDate, useNowMinute } from "@/components/ui/deadline";
import { formatDuration } from "@/lib/time/countdown";
import { formatPay } from "@/lib/finance/format-pay";
import type { WorkerPaidQuestion } from "@/lib/orders/service";
import { ITEM_STATUS_TONE } from "@/lib/orders/status-tone";
import { ServicePicker } from "@/components/catalog/service-picker";
import { hasStatsToShow, ItemStatsPanel, RefreshStatsButton } from "./item-stats";
import {
  AskScreenshotsDialog,
  CantContinueDialog,
  clearUpdatesParam,
  ItemUpdatesSheet,
  progressSentence,
} from "@/components/orders/item-updates";
import { keepWithWorkerAction } from "@/lib/order-updates/actions";
import { RejectTaskDialog } from "../reject-task-button";
import { ActionMenu, type ActionMenuItem } from "@/components/ui/action-menu";
import { UnreadBadge } from "@/components/orders/unread-badge";
import { AssignmentDeliveryStep, MessageWorkerDialog } from "./assignment-delivery";
import type { AssignmentMessageOutcome } from "@/lib/orders/assignment-notify";
import { YoutubeLinkPreview } from "@/components/catalog/youtube-link-preview";
import { CategoryThumb } from "@/components/catalog/category-thumb";
import { itemLinkParts } from "@/lib/youtube/link-parts";
import { ItemLinkLine } from "./item-link-line";
import { Field, Input, Select, Textarea } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { ConfirmDoneDialog } from "@/components/orders/confirm-done-dialog";
import { EmptyState } from "@/components/ui/page";
import { StatusBadge } from "@/components/ui/status-dot";
import { CURRENCIES } from "@/lib/finance/money";
import {
  addOrderItemAction,
  assignOrderItemWorkerAction,
  reassignRemainderAction,
  cancelOrderItemWithAdjustedCostAction,
  acceptItemDeliveryAction,
  setItemWorkerPaidAction,
  changeOrderItemStatusAction,
  removeOrderItemAction,
  setOrderItemDeadlineAction,
  updateOrderItemAction,
} from "@/lib/orders/actions";
import { isAssignedToIdentity } from "@/lib/orders/assignment";
import type { OrderItemRow } from "@/lib/orders/queries";
import { computeAssignmentCost } from "@/lib/orders/rate";
import { canTransitionItem, OPEN_ITEM_STATUSES, ORDER_ITEM_STATUS_LABELS } from "@/lib/orders/state-machine";
import { refreshOrderItemStatsAction } from "@/lib/youtube/actions";
import { cn } from "@/lib/utils";
import { METRIC_CURRENT_LABELS, METRIC_TARGET_LABELS, SERVICE_METRIC_TYPE_LABELS } from "@/lib/services/metric-type";
import { linkFieldFor } from "@/lib/services/link-field";
import { completionBlocker } from "@/lib/orders/completion";
import type { ServicePickerRow } from "@/lib/services/queries";
import type { Workload } from "@/lib/outsourced-workers/workload";
import { pktInputToIso, toPktInputValue } from "@/lib/time/pkt";
import { WorkloadHint } from "@/components/orders/workload";

/** A rate per service, so the assign modal can auto-fill cost the moment a worker is chosen. */
export type OutsourcedWorkerOption = {
  id: string;
  name: string;
  rates: readonly { serviceId: string; rate: string; currency: string }[];
  /** What they're already working on (2026-11-11). */
  workload: Workload;
};

const ITEM_STATUSES = Object.keys(ORDER_ITEM_STATUS_LABELS) as OrderItemStatus[];


/** Rounded, colour-accented field styling shared by this panel's two modals (owner-directed, 2026-10-14/15 — real depth, not the flat default). */
const FIELD = "rounded-[8px] focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100";
const MODAL_SHELL = "m-auto w-full max-w-lg rounded-[16px] border border-zinc-200 bg-white p-0 shadow-xl shadow-zinc-900/10 backdrop:bg-zinc-950/30";

/**
 * Who the item is assigned to, as an avatar at the left of its header
 * (owner request, 2026-11-14). For people who can assign, a click opens
 * Assign to change it; otherwise it just shows who.
 */
function AssigneeAvatar({ name, onEdit }: { name: string | null; onEdit?: () => void }) {
  const face = (
    <span
      className={cn(
        "relative flex size-9 items-center justify-center rounded-full text-[12px] font-semibold ring-2 ring-white",
        name ? "bg-indigo-600 text-white" : "border border-dashed border-zinc-300 bg-white text-zinc-400",
      )}
    >
      {name ? initials(name) : <UserRound aria-hidden="true" className="size-4" />}
      {onEdit ? (
        <span className="absolute -bottom-0.5 -right-0.5 flex size-4 items-center justify-center rounded-full bg-white text-zinc-500 shadow ring-1 ring-zinc-200">
          <Pencil aria-hidden="true" className="size-2.5" />
        </span>
      ) : null}
    </span>
  );
  const label = name ? `Assigned to ${name}` : "Not assigned yet";
  if (!onEdit) {
    return (
      <span className="shrink-0" title={label}>
        {face}
        <span className="sr-only">{label}</span>
      </span>
    );
  }
  return (
    <button
      type="button"
      onClick={onEdit}
      title={name ? `${label}. Change` : "Assign someone"}
      aria-label={name ? `${label}. Change who it's assigned to` : "Assign someone"}
      className="shrink-0 rounded-full transition-transform hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2"
    >
      {face}
    </button>
  );
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/);
  return ((parts[0]?.[0] ?? "") + (parts[1]?.[0] ?? "")).toUpperCase() || "?";
}

/**
 * The button for moving an item to `to` (owner-directed rework, 2026-11-03):
 * the worker accepts (straight into Processing — no separate Start), then
 * marks it done; an admin can send a done item to Refill, after which the
 * worker marks the refill done.
 */
function workflowAction(
  from: OrderItemStatus,
  to: OrderItemStatus,
): { label: string; icon: LucideIcon; variant: "accent" | "secondary" | "dangerGhost" } {
  if (to === "CANCELLED") return { label: "Cancel item", icon: XCircle, variant: "dangerGhost" };
  if (to === "PROCESSING") return { label: "Accept", icon: CheckCircle2, variant: "accent" };
  if (to === "DONE") return { label: from === "REFILL" ? "Refill done" : "Mark done", icon: CheckCircle2, variant: "accent" };
  if (to === "REFILL") return { label: "Send to refill", icon: RotateCcw, variant: "secondary" };
  return { label: ORDER_ITEM_STATUS_LABELS[to], icon: ChevronRight, variant: "secondary" };
}

const EMPTY_ITEM_FORM = {
  serviceId: "",
  description: "",
  channelLink: "",
  targetCount: "",
  currentCount: "",
  /** Started at, when editing an existing item (2026-11-18). */
  startingCount: "",
  // Only used when adding a new item (confirmed directly, 2026-10-05): "i'll
  // enter 1000 as starting count, and 5000 as required, it'll automatically
  // set target to 6000" — `currentCount` doubles as "starting count" here
  // (it genuinely is the current count at creation time), and this is the
  // "how many more" half; submitItem sums them into targetCount. Editing an
  // existing item still sets targetCount directly — see openEdit/submitItem.
  requiredCount: "",
};

export type ItemActionsOptions = {
  /** The order "Add item" adds to; absent where items of many orders are listed. */
  orderId?: string;
  services: readonly ServicePickerRow[];
  outsourcedWorkers: readonly OutsourcedWorkerOption[];
  currentUserId: string;
  /** Set when the signed-in actor is an External Worker — see `Actor.outsourcedWorkerId`. */
  currentOutsourcedWorkerId: string | null;
  canCreate: boolean;
  canEdit: boolean;
  canAssign: boolean;
  canChangeStatus: boolean;
  canViewAll: boolean;
  /** False for an actor who may not see what workers are paid. */
  showCosts: boolean;
  /** `finance.worker_payments.manage`: may mark an item's worker pay as already paid (2026-11-18). */
  canMarkPaid?: boolean;
  /** An item whose updates open on load (from a notification, 2026-11-11). */
  openUpdatesId?: string | null;
};

export type ItemStep = { label: string; icon: LucideIcon; disabled: boolean; hint?: string; onSelect: () => void };

/**
 * Everything that can be done to an order item, with the dialogs it opens: one
 * source for the order page and the Items tab (2026-12-28). `forItem` gives an
 * item's next steps and menu; render `dialogs` once.
 */
export function useItemActions({
  orderId,
  services,
  outsourcedWorkers,
  currentUserId,
  currentOutsourcedWorkerId,
  canCreate,
  canEdit,
  canAssign,
  canChangeStatus,
  canViewAll,
  showCosts,
  canMarkPaid = false,
  openUpdatesId = null,
}: ItemActionsOptions) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [dialogItemId, setDialogItemId] = useState<string | null | "new">(null);
  const [form, setForm] = useState(EMPTY_ITEM_FORM);
  const [error, setError] = useState<string | undefined>();
  const [cancelDialogItem, setCancelDialogItem] = useState<OrderItemRow | null>(null);
  const [assignDialogItem, setAssignDialogItem] = useState<OrderItemRow | null>(null);
  const [messageItemId, setMessageItemId] = useState<string | null>(null);
  // The updates thread replaces the old inline count edit (2026-11-11).
  const [updatesItemId, setUpdatesItemId] = useState<string | null>(openUpdatesId);
  const [askItem, setAskItem] = useState<OrderItemRow | null>(null);
  // "Can't continue" (2026-11-11): the worker's popup, and the team's reassign dialog.
  const [giveUpItem, setGiveUpItem] = useState<OrderItemRow | null>(null);
  // Reject from the menu (2026-11-15).
  const [rejectItem, setRejectItem] = useState<OrderItemRow | null>(null);
  const [reassignItem, setReassignItem] = useState<OrderItemRow | null>(null);
  const [deadlineItem, setDeadlineItem] = useState<OrderItemRow | null>(null);
  const [confirmDoneItem, setConfirmDoneItem] = useState<{ item: OrderItemRow; asWorker: boolean } | null>(null);
  // Marking a worker paid who holds credit asks which money it was (2026-12-28).
  const [paidQuestion, setPaidQuestion] = useState<{ itemId: string; question: Extract<WorkerPaidQuestion, { kind: "method" }> } | null>(null);

  const serviceById = useMemo(() => new Map(services.map((s) => [s.id, s])), [services]);
  const selectedService = serviceById.get(form.serviceId) ?? null;
  const selectedMetricType = selectedService?.metricType ?? null;
  // A wrong YouTube link stops the item being saved (2026-11-12), reported by the preview.
  const [linkProblem, setLinkProblem] = useState<string | null>(null);
  const dialogLink = selectedMetricType
    ? linkFieldFor(selectedMetricType, serviceById.get(form.serviceId)?.categoryName)
    : { label: "Link", placeholder: "https://…", noun: "link" };

  const closeDialog = () => {
    setDialogItemId(null);
    setForm(EMPTY_ITEM_FORM);
    setError(undefined);
  };

  const openAdd = () => {
    setForm(EMPTY_ITEM_FORM);
    setError(undefined);
    setDialogItemId("new");
  };

  const openEdit = (item: OrderItemRow) => {
    setForm({
      serviceId: item.service.id,
      description: item.description ?? "",
      channelLink: item.channelLink ?? "",
      targetCount: item.targetCount != null ? String(item.targetCount) : "",
      currentCount: item.currentCount != null ? String(item.currentCount) : "",
      startingCount: item.startingCount != null ? String(item.startingCount) : "",
      requiredCount: "",
    });
    setError(undefined);
    setDialogItemId(item.id);
  };

  const submitItem = () => {
    startTransition(async () => {
      const isNew = dialogItemId === "new";
      const startingCount = form.currentCount !== "" ? Number(form.currentCount) : 0;
      const payload = {
        serviceId: form.serviceId,
        description: form.description || undefined,
        channelLink: selectedMetricType || selectedService?.hasLink ? form.channelLink || undefined : undefined,
        targetCount: selectedMetricType
          ? isNew
            ? form.requiredCount !== ""
              ? startingCount + Number(form.requiredCount)
              : undefined
            : form.targetCount !== ""
              ? Number(form.targetCount)
              : undefined
          : undefined,
        currentCount: selectedMetricType && form.currentCount !== "" ? Number(form.currentCount) : undefined,
        startingCount: !isNew && selectedMetricType && form.startingCount !== "" ? Number(form.startingCount) : undefined,
      };
      const result =
        dialogItemId === "new"
          ? await addOrderItemAction({ orderId, ...payload })
          : await updateOrderItemAction({ itemId: dialogItemId as string, ...payload });
      if (result.ok) {
        toast.success(result.message);
        closeDialog();
        router.refresh();
      } else {
        setError(result.error);
      }
    });
  };

  const removeItem = (itemId: string) => {
    startTransition(async () => {
      const result = await removeOrderItemAction({ itemId });
      if (result.ok) {
        toast.success(result.message);
        router.refresh();
      } else {
        toast.error(result.error);
      }
    });
  };

  const changeStatus = (itemId: string, status: OrderItemStatus, forceComplete?: boolean) => {
    startTransition(async () => {
      const result = await changeOrderItemStatusAction({ itemId, status, forceComplete });
      if (result.ok) {
        toast.success(result.message);
        router.refresh();
      } else {
        toast.error(result.error);
      }
    });
  };

  const acceptDelivery = (itemId: string) => {
    startTransition(async () => {
      const result = await acceptItemDeliveryAction({ itemId });
      if (result.ok) {
        toast.success(result.message);
        router.refresh();
      } else {
        toast.error(result.error);
      }
    });
  };

  const setWorkerPaid = (itemId: string, paid: boolean, answer: { method?: "credit" | "outside"; confirmed?: boolean } = {}) => {
    startTransition(async () => {
      const result = await setItemWorkerPaidAction({ itemId, paid, ...answer });
      if (!result.ok) {
        // The question is out of date by now; closing it also lets the message be seen.
        setPaidQuestion(null);
        toast.error(result.error);
        return;
      }
      if (!("question" in result)) {
        setPaidQuestion(null);
        toast.success(result.message);
        router.refresh();
        return;
      }
      const { question } = result;
      if (question.kind === "method") {
        setPaidQuestion({ itemId, question });
      } else if (
        window.confirm(`Mark as not paid?\n\n${formatPay(question.amount, question.currency)} from a payment goes back to ${question.worker} as credit.`)
      ) {
        setWorkerPaid(itemId, false, { confirmed: true });
      }
    });
  };

  const forItem = (item: OrderItemRow) => {
    const isSelf = isAssignedToIdentity(
      { workerId: item.worker?.id ?? null, outsourcedWorkerId: item.outsourcedWorker?.id ?? null },
      { userId: currentUserId, outsourcedWorkerId: currentOutsourcedWorkerId },
    );
    const asAssignedWorkerOnly = !canViewAll && isSelf;
    const canActorChangeThisItem = canChangeStatus && (canViewAll || isSelf);
    // Updates thread (2026-11-11): the team on any item; the worker on their own unless cancelled.
    // A worker posts only once they've accepted (2026-11-12).
    const canPostUpdate = canViewAll || (canChangeStatus && isSelf && (item.status === "PROCESSING" || item.status === "REFILL" || item.status === "DONE"));
    const workerView = isSelf && !canViewAll;
    const workerMustAnswer = workerView && canChangeStatus && item.status === "PENDING";
    const nextStatuses = canActorChangeThisItem
      ? ITEM_STATUSES.filter(
          (s) =>
            canTransitionItem(item.status, s, { asAssignedWorkerOnly }) &&
            // Accepting needs someone to accept it.
            !(s === "PROCESSING" && !item.outsourcedWorker && !item.worker),
        )
      : [];
    // Cancel always renders last and visually de-emphasised — every
    // other action is the forward-moving happy path.
    const orderedNextStatuses = [...nextStatuses.filter((s) => s !== "CANCELLED"), ...nextStatuses.filter((s) => s === "CANCELLED")];
    // A worker marks a YouTube count done only once YouTube shows the target (2026-11-12).
    const doneBlocker = asAssignedWorkerOnly
      ? completionBlocker({
          metricType: item.service.metricType,
          categoryName: item.category.name,
          currentCount: item.currentCount,
          targetCount: item.targetCount,
        })
      : null;
    // The team accepts a worker's done item, which puts its pay in their balance.
    const awaitingAcceptance = item.status === "DONE" && !item.deliveryAcceptedAt;

    // The next step(s): buttons on the order page, the top of the row's menu on the Items tab.
    const nextSteps: ItemStep[] = [];
    for (const status of orderedNextStatuses) {
      const action = workflowAction(item.status, status);
      if (action.variant !== "accent") continue;
      nextSteps.push({
        label: action.label,
        icon: action.icon,
        disabled: pending || (status === "DONE" && doneBlocker !== null),
        hint: status === "DONE" && doneBlocker ? doneBlocker : undefined,
        onSelect: () => {
          if (status === "DONE" && item.service.metricType) {
            const pct = doneProgressPercent(item);
            // The team is asked only when short of the target; the worker always, to add a screenshot.
            if (asAssignedWorkerOnly || pct < 100) {
              setConfirmDoneItem({ item, asWorker: asAssignedWorkerOnly });
              return;
            }
          }
          changeStatus(item.id, status);
        },
      });
    }
    if (canViewAll && canChangeStatus && awaitingAcceptance && (item.outsourcedWorker || item.worker)) {
      nextSteps.push({ label: "Accept delivery", icon: CheckCircle2, disabled: pending, onSelect: () => acceptDelivery(item.id) });
    }
    const menu: ActionMenuItem[] = [];
    if (workerMustAnswer) {
      menu.push({ label: "Reject", icon: XCircle, tone: "danger", onSelect: () => setRejectItem(item) });
    } else {
      menu.push({
        label: `${canPostUpdate ? "Post update" : "Updates"}${item.updateCount > 0 ? ` (${item.updateCount})` : ""}`,
        icon: MessageSquareText,
        onSelect: () => setUpdatesItemId(item.id),
      });
    }
    if (workerView && canPostUpdate && (item.status === "PROCESSING" || item.status === "REFILL")) {
      menu.push(
        item.hasOpenRequest
          ? { label: "Screenshots requested", icon: Camera, disabled: true, hint: "Waiting for the team" }
          : { label: "Ask for screenshots", icon: Camera, onSelect: () => setAskItem(item) },
      );
    }
    if (canAssign) menu.push({ label: item.outsourcedWorker || item.worker ? "Change assignee" : "Assign", icon: UserRound, onSelect: () => setAssignDialogItem(item) });
    if (canAssign && item.outsourcedWorker && item.status !== "DONE" && item.status !== "CANCELLED") {
      menu.push({ label: "Message worker", icon: Send, onSelect: () => setMessageItemId(item.id) });
    }
    for (const status of orderedNextStatuses) {
      const action = workflowAction(item.status, status);
      if (action.variant === "accent") continue;
      menu.push({
        label: action.label,
        icon: action.icon,
        tone: action.variant === "dangerGhost" ? "danger" : "default",
        disabled: pending,
        onSelect: () => (status === "CANCELLED" && item.outsourcedWorker ? setCancelDialogItem(item) : changeStatus(item.id, status)),
      });
    }
    // Stop an outsourced worker unasked (2026-12-28). One who asked has "Reassign what's left" instead.
    if (canViewAll && canAssign && canCreate && item.outsourcedWorker && !item.withdrawRequest && OPEN_ITEM_STATUSES.includes(item.status)) {
      menu.push({ label: "Stop and reassign rest", icon: UserRoundX, onSelect: () => setReassignItem(item) });
    }
    // Already paid outside the payments list (2026-11-18): left out of the worker's earnings.
    if (canMarkPaid && showCosts && item.workerCost && (item.outsourcedWorker || item.worker)) {
      menu.push(
        item.workerPaidAt
          ? { label: "Mark worker not paid", icon: RotateCcw, disabled: pending, onSelect: () => setWorkerPaid(item.id, false) }
          : { label: "Mark worker paid", icon: Banknote, disabled: pending, onSelect: () => setWorkerPaid(item.id, true) },
      );
    }
    if (canEdit) menu.push({ label: "Edit item", icon: Pencil, onSelect: () => openEdit(item) });
    const danger: ActionMenuItem[] = [];
    if (workerView && canPostUpdate && (item.status === "PROCESSING" || item.status === "REFILL")) {
      danger.push(
        item.withdrawRequest
          ? { label: "Waiting for reassignment", icon: Ban, disabled: true, hint: "You said you can't continue" }
          : { label: "Can't continue", icon: Ban, tone: "danger", onSelect: () => setGiveUpItem(item) },
      );
    }
    if (canEdit) danger.push({ label: "Remove item", icon: Trash2, tone: "danger", disabled: pending, onSelect: () => removeItem(item.id) });
    const actions: ActionMenuItem[] = danger.length ? [...menu, "separator", ...danger] : menu;

    return { nextSteps, menu: actions, awaitingAcceptance, workerMustAnswer, asAssignedWorkerOnly, doneBlocker, canMarkDone: orderedNextStatuses.includes("DONE") };
  };

  const dialogs = (
    <>
      {confirmDoneItem ? (
        <ConfirmDoneDialog
          itemId={confirmDoneItem.item.id}
          asWorker={confirmDoneItem.asWorker}
          metricLabel={confirmDoneItem.item.service.metricType ? SERVICE_METRIC_TYPE_LABELS[confirmDoneItem.item.service.metricType].toLowerCase() : null}
          currentCount={confirmDoneItem.item.currentCount}
          targetCount={confirmDoneItem.item.targetCount}
          progressPercent={doneProgressPercent(confirmDoneItem.item)}
          onClose={() => setConfirmDoneItem(null)}
        />
      ) : null}

      <Modal open={dialogItemId !== null} onClose={closeDialog} labelledBy="order-item-dialog-title" className={MODAL_SHELL}>
        <div className="flex items-start gap-3 border-b border-zinc-100 px-6 py-5">
          <div className="flex size-9 shrink-0 items-center justify-center rounded-[8px] bg-indigo-50 text-indigo-600">
            <PenLine aria-hidden="true" className="size-[18px]" />
          </div>
          <div>
            <h2 id="order-item-dialog-title" className="text-[15px] font-semibold text-zinc-900">
              {dialogItemId === "new" ? "Add item" : "Edit item"}
            </h2>
            <p className="mt-0.5 text-[13px] text-zinc-500">
              {dialogItemId === "new" ? "Add a unit of work to this order." : "Update this item's details."}
            </p>
          </div>
        </div>

        <div className="max-h-[65vh] space-y-4 overflow-y-auto px-6 py-5">
          <Field label="Service" htmlFor="item-service">
            <ServicePicker
              id="item-service"
              services={services}
              value={form.serviceId}
              emptyLabel="Choose a service…"
              onChange={(serviceId) => setForm((c) => ({ ...c, serviceId }))}
            />
          </Field>

          {selectedService && !selectedMetricType && selectedService.hasLink ? (
            <Field label={selectedService.linkOptional ? "Link (optional)" : "Link"} htmlFor="item-channel-link">
              <Input
                id="item-channel-link"
                className={FIELD}
                type="url"
                placeholder="https://…"
                value={form.channelLink}
                onChange={(event) => setForm((c) => ({ ...c, channelLink: event.target.value }))}
              />
            </Field>
          ) : null}

          {selectedMetricType ? (
            <div className="space-y-3 rounded-[12px] bg-zinc-50 p-4 max-sm:bg-transparent max-sm:p-0">
              <Field label={dialogLink.label} htmlFor="item-channel-link" hint={`The client's ${dialogLink.noun}.`}>
                <Input
                  id="item-channel-link"
                  className={FIELD}
                  type="url"
                  placeholder={dialogLink.placeholder}
                  value={form.channelLink}
                  onChange={(event) => setForm((c) => ({ ...c, channelLink: event.target.value }))}
                />
                <YoutubeLinkPreview
                  url={form.channelLink}
                  serviceId={form.serviceId}
                  metricType={selectedMetricType}
                  categoryName={serviceById.get(form.serviceId)?.categoryName}
                  currentValue={form.currentCount}
                  onUseValue={(value) => setForm((c) => ({ ...c, currentCount: String(value) }))}
                  onProblem={setLinkProblem}
                  onReplaceLink={(url) => setForm((c) => ({ ...c, channelLink: url }))}
                />
              </Field>
              {dialogItemId === "new" ? (
                // Confirmed directly, 2026-10-05: "a video has 1000 views, and
                // customer wants 5000 more so i'll enter 1000 as starting
                // count, and 5000 as required, it'll automatically set target
                // to 6000" — the absolute target is computed, not typed.
                <>
                  <div className="grid grid-cols-2 gap-3">
                    <Field label={METRIC_CURRENT_LABELS[selectedMetricType]} htmlFor="item-current-count" hint="Where it stands right now. Optional — defaults to 0.">
                      <Input
                        id="item-current-count"
                        className={FIELD}
                        inputMode="numeric"
                        value={form.currentCount}
                        onChange={(event) => setForm((c) => ({ ...c, currentCount: event.target.value }))}
                      />
                    </Field>
                    <Field label={METRIC_TARGET_LABELS[selectedMetricType]} htmlFor="item-required-count" hint="How many more the customer wants.">
                      <Input
                        id="item-required-count"
                        className={FIELD}
                        inputMode="numeric"
                        value={form.requiredCount}
                        onChange={(event) => setForm((c) => ({ ...c, requiredCount: event.target.value }))}
                      />
                    </Field>
                  </div>
                  {form.requiredCount !== "" ? (
                    <p className="rounded-[8px] bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-700">
                      Target: {(form.currentCount !== "" ? Number(form.currentCount) : 0) + Number(form.requiredCount)}{" "}
                      {SERVICE_METRIC_TYPE_LABELS[selectedMetricType].toLowerCase()}
                    </p>
                  ) : null}
                </>
              ) : (
                <div className="grid grid-cols-3 gap-3">
                  <Field label="Started at" htmlFor="item-starting-count">
                    <Input
                      id="item-starting-count"
                      className={FIELD}
                      inputMode="numeric"
                      value={form.startingCount}
                      onChange={(event) => setForm((c) => ({ ...c, startingCount: event.target.value }))}
                    />
                  </Field>
                  <Field label={METRIC_TARGET_LABELS[selectedMetricType]} htmlFor="item-target-count">
                    <Input
                      id="item-target-count"
                      className={FIELD}
                      inputMode="numeric"
                      value={form.targetCount}
                      onChange={(event) => setForm((c) => ({ ...c, targetCount: event.target.value }))}
                    />
                  </Field>
                  <Field label={METRIC_CURRENT_LABELS[selectedMetricType]} htmlFor="item-current-count">
                    <Input
                      id="item-current-count"
                      className={FIELD}
                      inputMode="numeric"
                      value={form.currentCount}
                      onChange={(event) => setForm((c) => ({ ...c, currentCount: event.target.value }))}
                    />
                  </Field>
                </div>
              )}
            </div>
          ) : null}

          <Field label="Note" htmlFor="item-description" hint="Optional.">
            <Textarea id="item-description" className={FIELD} rows={2} value={form.description} onChange={(event) => setForm((c) => ({ ...c, description: event.target.value }))} />
          </Field>

          {/* No worker-cost field here, 2026-10-08 — cost now lives entirely
              with assignment (the assign modal below), computed from the
              assigned External Worker's rate and editable right there. One
              place to set it, not two. */}

          {error ? (
            <p role="alert" className="text-[13px] text-red-600">
              {error}
            </p>
          ) : null}
        </div>

        <div className="flex justify-end gap-2 border-t border-zinc-100 px-6 py-4">
          <Button variant="secondary" className="rounded-[8px]" onClick={closeDialog} disabled={pending}>
            Cancel
          </Button>
          <Button
            variant="accent"
            className="rounded-[8px]"
            onClick={submitItem}
            disabled={
              pending ||
              !form.serviceId ||
              (!selectedMetricType && selectedService?.hasLink && !selectedService.linkOptional && !form.channelLink.trim()) ||
              (selectedMetricType != null &&
                (!form.channelLink.trim() ||
                  linkProblem !== null ||
                  (dialogItemId === "new" ? form.requiredCount.trim() === "" : form.targetCount.trim() === "")))
            }
          >
            {pending ? "Saving…" : dialogItemId === "new" ? "Add item" : "Save"}
          </Button>
        </div>
      </Modal>

      {assignDialogItem ? (
        <AssignWorkerModal
          item={assignDialogItem}
          workers={outsourcedWorkers}
          onClose={() => setAssignDialogItem(null)}
        />
      ) : null}

      {deadlineItem ? (
        <Modal open onClose={() => setDeadlineItem(null)} labelledBy="item-deadline-title" className={MODAL_SHELL}>
          <div className="px-6 py-5">
            <h2 id="item-deadline-title" className="text-[15px] font-semibold text-zinc-900">
              Worker deadline
            </h2>
            <p className="mt-0.5 mb-4 text-[13px] text-zinc-500">{deadlineItem.service.name}</p>
            <ItemDeadline item={deadlineItem} canEdit={canEdit} label="Worker deadline" startEditing onDone={() => setDeadlineItem(null)} />
          </div>
        </Modal>
      ) : null}
      {paidQuestion ? (
        <Modal open onClose={() => setPaidQuestion(null)} labelledBy="worker-paid-title" className={MODAL_SHELL}>
          <div className="px-6 py-5">
            <h2 id="worker-paid-title" className="text-[15px] font-semibold text-zinc-900">
              How was {paidQuestion.question.worker} paid?
            </h2>
            <p className="mt-1 text-[13px] text-zinc-600">
              This task is {formatPay(paidQuestion.question.price, paidQuestion.question.currency)}. They hold{" "}
              {formatPay(paidQuestion.question.credit, paidQuestion.question.currency)} of credit from earlier payments.
              {paidQuestion.question.canUseCredit ? "" : " That doesn't cover this task."}
            </p>
            <div className="mt-4 flex flex-col gap-2">
              {paidQuestion.question.canUseCredit ? (
                <Button variant="primary" disabled={pending} onClick={() => setWorkerPaid(paidQuestion.itemId, true, { method: "credit" })}>
                  Use their credit
                </Button>
              ) : null}
              <Button variant="secondary" disabled={pending} onClick={() => setWorkerPaid(paidQuestion.itemId, true, { method: "outside" })}>
                Paid separately, keep the credit
              </Button>
              <Button variant="ghost" disabled={pending} onClick={() => setPaidQuestion(null)}>
                Cancel
              </Button>
            </div>
          </div>
        </Modal>
      ) : null}
      {rejectItem ? <RejectTaskDialog itemId={rejectItem.id} serviceName={rejectItem.service.name} onClose={() => setRejectItem(null)} /> : null}
      {askItem ? <AskScreenshotsDialog itemId={askItem.id} serviceName={askItem.service.name} onClose={() => setAskItem(null)} /> : null}
      {giveUpItem ? (
        <CantContinueDialog
          itemId={giveUpItem.id}
          serviceName={giveUpItem.service.name}
          progress={progressSentence(giveUpItem, giveUpItem.service.metricType ? SERVICE_METRIC_TYPE_LABELS[giveUpItem.service.metricType].toLowerCase() : null)}
          onClose={() => setGiveUpItem(null)}
        />
      ) : null}
      {reassignItem ? <ReassignRemainderDialog item={reassignItem} workers={outsourcedWorkers} onClose={() => setReassignItem(null)} /> : null}

      {updatesItemId ? (
        <ItemUpdatesSheet
          itemId={updatesItemId}
          onClose={() => {
            setUpdatesItemId(null);
            clearUpdatesParam(router.replace);
          }}
        />
      ) : null}

      {messageItemId ? <MessageWorkerDialog itemId={messageItemId} onClose={() => setMessageItemId(null)} /> : null}

      {cancelDialogItem ? (
        <CancelWithAdjustmentDialog item={cancelDialogItem} onClose={() => setCancelDialogItem(null)} />
      ) : null}
    </>
  );

  return {
    forItem,
    dialogs,
    serviceById,
    openAdd,
    openAssign: setAssignDialogItem,
    openReassign: setReassignItem,
    openDeadline: setDeadlineItem,
    openUpdates: setUpdatesItemId,
  };
}

export function OrderItemsPanel({
  items,
  unreadByItem = {},
  ...options
}: ItemActionsOptions & {
  items: readonly OrderItemRow[];
  /** Unread update notifications per item for the viewer (2026-11-15). */
  unreadByItem?: Record<string, number>;
}) {
  const { canCreate, canEdit, canAssign, canViewAll, showCosts } = options;
  const { forItem, dialogs, openAdd, openAssign, openReassign, openUpdates } = useItemActions(options);

  const assignedCount = items.filter((item) => item.worker || item.outsourcedWorker).length;

  return (
    <div>
      {/* Compact header (owner request, 2026-11-15): "Items (2/3 assigned)", Add on the right. */}
      <div className="flex items-center justify-between gap-3 px-4 py-3 sm:px-5">
        <h2 className="text-[15px] font-semibold text-zinc-900">
          Items
          {items.length > 0 ? (
            <span className="ml-1.5 text-[13px] font-normal tabular-nums text-zinc-500">
              ({assignedCount}/{items.length} assigned)
            </span>
          ) : null}
        </h2>
        {canCreate && items.length > 0 ? (
          <Button variant="accent" size="sm" className="rounded-[8px]" onClick={openAdd}>
            <Plus aria-hidden="true" className="size-3.5" />
            Add
          </Button>
        ) : null}
      </div>
      {items.length === 0 ? (
        <EmptyState
          title="No items yet"
          description="Add the first item to this order."
          action={
            canCreate ? (
              <Button variant="accent" className="rounded-[8px]" onClick={openAdd}>
                + Add item
              </Button>
            ) : undefined
          }
        />
      ) : (
        <>
          {/* Items as rows divided by hairlines inside the one Items card (2026-11-11):
              a shadowed card per item inside that card read as boxes in boxes. */}
          {/* Each item is its own block with a shaded header, a grey gap between them (owner request,
              2026-11-14: hairlines alone made two items read as one). Full width on phones, so no box in a box. */}
          <ul className="space-y-3 border-t border-zinc-100 bg-zinc-50/70 p-3 max-sm:space-y-2 max-sm:bg-zinc-100 max-sm:px-0 max-sm:py-2 sm:p-4">
            {items.map((item) => {
              const { nextSteps, menu, workerMustAnswer, asAssignedWorkerOnly, doneBlocker, canMarkDone } = forItem(item);

              return (
                <li
                  key={item.id}
                  id={`item-${item.id}`}
                  className={cn(
                    "scroll-mt-20 rounded-[12px] border border-zinc-200 shadow-[0_1px_2px_rgba(16,24,40,0.05)] max-sm:rounded-none max-sm:border-x-0 max-sm:shadow-none",
                    // Waiting for this worker's Accept or Reject: a soft blink (2026-11-15).
                    workerMustAnswer ? "pending-blink border-amber-200" : "bg-white",
                  )}
                >
                  {/* Compact item (owner request, 2026-11-15): who has it, logo + service + link, status and a
                      "⋯" menu on one header line; the figures with a ring; who and when on one footer line, with
                      only the next step as a button. */}
                  <div className="flex items-start gap-3 px-4 pt-3.5 sm:px-5">
                    <AssigneeAvatar
                      name={item.outsourcedWorker?.name ?? item.worker?.fullName ?? null}
                      onEdit={canAssign ? () => openAssign(item) : undefined}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                        <CategoryThumb name={item.category.name} imageUrl={item.category.imageUrl} size={18} className="shrink-0 rounded-[5px]" />
                        <p className="min-w-0 truncate text-[15px] font-semibold text-zinc-900" title={`${item.category.name} · ${item.service.name}`}>
                          {item.service.name}
                        </p>
                        <StatusBadge tone={ITEM_STATUS_TONE[item.status]} label={ORDER_ITEM_STATUS_LABELS[item.status]} className="px-2 py-0.5" />
                        <UnreadBadge count={unreadByItem[item.id] ?? 0} onClick={() => openUpdates(item.id)} />
                        <AcceptanceBadge item={item} />
                      </div>
                      {(() => {
                        const parts = itemLinkParts(item.channelLink, item.stats);
                        return parts ? <ItemLinkLine parts={parts} /> : null;
                      })()}
                      {/* The team sees this until someone answers the worker's request (2026-11-11). */}
                      {canViewAll && item.hasOpenRequest ? (
                        <button
                          type="button"
                          onClick={() => openUpdates(item.id)}
                          className="mt-1.5 inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-800 ring-1 ring-inset ring-amber-200 hover:bg-amber-100"
                        >
                          <Camera aria-hidden="true" className="size-3.5" />
                          Screenshots requested · Answer
                        </button>
                      ) : null}
                    </div>
                    <ActionMenu label={`Actions for ${item.service.name}`} className="-mr-1.5 shrink-0" items={menu} />
                  </div>

                  <div className="space-y-3 px-4 pb-4 pt-3 sm:px-5">
                    {item.description ? <p className="text-[13px] text-zinc-600">{item.description}</p> : null}

                    {canViewAll && item.withdrawRequest ? (
                      <WithdrawBanner
                        item={item}
                        canReassign={canAssign && canCreate}
                        onReassign={() => openReassign(item)}
                        onOpenUpdates={() => openUpdates(item.id)}
                      />
                    ) : null}

                    {item.service.metricType ? (
                      <ItemFigures item={item} refresh={item.stats ? <RefreshStatsButton itemId={item.id} fetchedAt={item.stats.fetchedAt} /> : null} />
                    ) : item.stats ? (
                      <div className="flex justify-end">
                        <RefreshStatsButton itemId={item.id} fetchedAt={item.stats.fetchedAt} />
                      </div>
                    ) : null}

                    {item.stats && hasStatsToShow(item.stats) ? <ItemStatsPanel stats={item.stats} metricType={item.service.metricType} /> : null}
                  </div>

                  {/* Footer: who and by when on one line, then the next step. */}
                  <div className="flex flex-wrap items-center gap-x-5 gap-y-2 rounded-b-[12px] border-t border-zinc-100 bg-zinc-50/60 px-4 py-2.5 text-[13px] max-sm:rounded-none sm:px-5">
                    <div className="min-w-0">
                      <span className="text-zinc-500">Assigned to </span>
                      <span className="font-medium text-zinc-900">{item.outsourcedWorker?.name ?? item.worker?.fullName ?? "Nobody yet"}</span>
                      {showCosts && item.workerCost ? <span className="text-zinc-500"> · {item.workerCost} {item.workerCostCurrency}</span> : null}
                      {!showCosts && asAssignedWorkerOnly && item.workerCost ? (
                        <span className="ml-1.5 font-semibold tabular-nums text-emerald-700">
                          {item.workerPaidAt ? "Paid" : "You earn"} {formatPay(item.workerCost, item.workerCostCurrency)}
                        </span>
                      ) : null}
                      {item.workerPaidAt && item.workerCost && showCosts ? <PaidBadge /> : null}
                      {item.assignedAt && (item.outsourcedWorker || item.worker) ? (
                        <AssignedSince assignedAt={item.assignedAt} finishedAt={item.status === "DONE" ? item.finishedAt : null} />
                      ) : null}
                    </div>
                    <div className="flex min-w-0 items-center gap-1.5">
                      <span className="text-zinc-500">{canViewAll ? "Worker deadline" : "Deadline"}</span>
                      <ItemDeadline item={item} canEdit={canEdit} label={canViewAll ? "Worker deadline" : "Deadline"} />
                    </div>
                    <div className="flex flex-wrap items-center gap-2 max-sm:w-full sm:ml-auto">
                      {nextSteps.map((step) => (
                        <Button
                          key={step.label}
                          variant="accent"
                          size="sm"
                          className="rounded-[8px] max-sm:h-10 max-sm:flex-1"
                          disabled={step.disabled}
                          title={step.hint}
                          onClick={step.onSelect}
                        >
                          <step.icon aria-hidden="true" className="size-3.5" />
                          {step.label}
                        </Button>
                      ))}
                    </div>
                    {doneBlocker && canMarkDone ? <p className="w-full text-xs text-zinc-500">{doneBlocker}</p> : null}
                  </div>
                </li>
              );
            })}
          </ul>
        </>
      )}

      {dialogs}
    </div>
  );
}

/** Whether the team has accepted a done item's delivery; nothing for other items. */
export function AcceptanceBadge({ item }: { item: Pick<OrderItemRow, "status" | "deliveryAcceptedAt" | "worker" | "outsourcedWorker"> }) {
  if (item.status !== "DONE" || (!item.outsourcedWorker && !item.worker)) return null;
  return (
    <span
      className={cn(
        "inline-flex h-6 items-center whitespace-nowrap rounded-full px-2 text-[11px] font-medium",
        item.deliveryAcceptedAt ? "bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-200" : "bg-amber-50 text-amber-800 ring-1 ring-inset ring-amber-200",
      )}
    >
      {item.deliveryAcceptedAt ? "Delivery accepted" : "Awaiting acceptance"}
    </span>
  );
}

/**
 * Progress at a glance (owner request, 2026-11-15, matching the worker's
 * popup): a ring, then Started at / Current / Completed / Remaining, with
 * Refresh from YouTube at the end.
 */
function ItemFigures({ item, refresh }: { item: OrderItemRow; refresh?: React.ReactNode }) {
  const start = Math.max(0, item.startingCount ?? 0);
  const required = Math.max(0, (item.targetCount ?? 0) - start);
  const delivered = Math.max(0, (item.currentCount ?? start) - start);
  const remaining = Math.max(0, required - delivered);
  const percent = required > 0 ? Math.min(100, Math.round((delivered / required) * 100)) : 0;
  const figures: { label: string; value: number | null; tone?: string }[] = [
    { label: "Started at", value: item.startingCount },
    { label: "Current", value: item.currentCount },
    { label: "Completed", value: delivered, tone: "text-indigo-700 font-semibold" },
    { label: "Remaining", value: remaining, tone: remaining === 0 ? "text-emerald-700 font-semibold" : "text-amber-700 font-semibold" },
  ];
  return (
    <div className="flex items-center gap-3">
      <Ring percent={percent} />
      <dl className="grid min-w-0 flex-1 grid-cols-2 gap-x-4 gap-y-1.5 sm:grid-cols-4">
        {figures.map((f) => (
          <div key={f.label} className="min-w-0">
            <dt className="truncate text-[11px] font-medium uppercase tracking-wide text-zinc-500">{f.label}</dt>
            <dd className={cn("text-[15px] tabular-nums", f.tone ?? "font-medium text-zinc-900")}>{f.value !== null ? numberFormat.format(f.value) : "—"}</dd>
          </div>
        ))}
      </dl>
      {refresh ? <div className="shrink-0 self-start">{refresh}</div> : null}
    </div>
  );
}

/** Progress as a ring with the percentage inside. */
function Ring({ percent, size = 48 }: { percent: number; size?: number }) {
  const stroke = 4;
  const r = (size - stroke) / 2 - 1;
  const c = 2 * Math.PI * r;
  const value = Math.max(0, Math.min(100, percent));
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={`${value}% done`} className="shrink-0">
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} className="stroke-zinc-200/80" />
      {value > 0 ? (
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c.toFixed(2)}
          strokeDashoffset={(c * (1 - value / 100)).toFixed(2)}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
          className={value >= 100 ? "stroke-emerald-500" : "stroke-indigo-600"}
        />
      ) : null}
      <text x="50%" y="50%" dominantBaseline="central" textAnchor="middle" className="fill-zinc-800 text-[11px] font-semibold tabular-nums">
        {value}%
      </text>
    </svg>
  );
}

const numberFormat = new Intl.NumberFormat("en-US");

/**
 * How long ago the item was assigned, counting up (owner request, 2026-11-03:
 * "the outsourced worker should see how much time has passed since he's been
 * assigned"). Once the item is done it freezes into how long it took.
 */
function AssignedSince({ assignedAt, finishedAt }: { assignedAt: Date; finishedAt: Date | null }) {
  const now = useNowMinute();
  if (now === null) return null;
  const start = new Date(assignedAt).getTime();
  const text = finishedAt
    ? `done ${formatDuration(new Date(finishedAt).getTime() - start)} after assignment`
    : `assigned ${formatDuration(now - start)} ago`;
  return (
    <span className="ml-1.5 inline-flex items-center gap-1 text-xs text-zinc-500" title={formatDeadlineDate(assignedAt)}>
      <Hourglass aria-hidden="true" className="size-3" />
      {text}
    </span>
  );
}

/**
 * The item's deadline as a countdown, with a small pencil that swaps it for a
 * date-time picker (owner request, 2026-11-03: "don't give input by default …
 * show deadline on order item with small edit icon"). For admins this is the
 * WORKER's deadline: by default the order deadline minus the gap in
 * Settings → System; once edited here it stays put until reset to automatic.
 */
function ItemDeadline({
  item,
  canEdit,
  label,
  startEditing = false,
  onDone,
}: {
  item: OrderItemRow;
  canEdit: boolean;
  label: string;
  /** Opened straight into the picker, in a dialog that `onDone` closes. */
  startEditing?: boolean;
  onDone?: () => void;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [editing, setEditing] = useState(startEditing);
  const [value, setValue] = useState(() => (startEditing ? toPktInputValue(item.deadline) : ""));
  const stopEditing = () => (onDone ? onDone() : setEditing(false));
  const finished = item.status === "DONE" || item.status === "CANCELLED";

  if (!item.deadline && !canEdit) return null;

  const save = (deadline: string | null) => {
    startTransition(async () => {
      const result = await setOrderItemDeadlineAction({ itemId: item.id, deadline });
      if (result.ok) {
        toast.success(result.message);
        stopEditing();
        router.refresh();
      } else {
        toast.error(result.error);
      }
    });
  };

  if (editing) {
    return (
      <div className="flex flex-wrap items-center gap-2">
        <label htmlFor={`item-deadline-${item.id}`} className="sr-only">
          {label}
        </label>
        <Input
          id={`item-deadline-${item.id}`}
          type="datetime-local"
          autoFocus
          value={value}
          onChange={(event) => setValue(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Escape") stopEditing();
            if (event.key === "Enter" && value) save(pktInputToIso(value));
          }}
          className="h-8 w-auto rounded-[6px] text-[13px] focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
        />
        <Button
          variant="accent"
          size="sm"
          className="rounded-[6px]"
          disabled={pending || !value}
          onClick={() => save(pktInputToIso(value))}
        >
          {pending ? "Saving…" : "Save"}
        </Button>
        <Button variant="ghost" size="sm" className="rounded-[6px]" disabled={pending} onClick={stopEditing}>
          Cancel
        </Button>
        {item.deadlineOverridden ? (
          <button
            type="button"
            disabled={pending}
            onClick={() => save(null)}
            className="text-xs font-medium text-indigo-600 hover:underline disabled:opacity-50"
          >
            Use automatic
          </button>
        ) : null}
      </div>
    );
  }

  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-zinc-500">
      {item.deadline ? (
        <DeadlineCountdown deadline={item.deadline} finished={finished} />
      ) : (
        <span className="text-zinc-400">Not set — set the order deadline first</span>
      )}
      {canEdit && item.deadline ? (
        <span
          className={cn(
            "rounded-full px-1.5 py-px text-[10px] font-medium uppercase tracking-wide ring-1 ring-inset",
            item.deadlineOverridden ? "bg-indigo-50 text-indigo-700 ring-indigo-200/70" : "bg-zinc-50 text-zinc-500 ring-zinc-200",
          )}
          title={item.deadlineOverridden ? "Set by hand on this item" : "Follows the order deadline and the gap in Settings"}
        >
          {item.deadlineOverridden ? "Manual" : "Auto"}
        </span>
      ) : null}
      {canEdit ? (
        <button
          type="button"
          aria-label={`Edit ${label.toLowerCase()}`}
          title="Edit deadline"
          onClick={() => {
            setValue(toPktInputValue(item.deadline));
            setEditing(true);
          }}
          className="grid size-6 place-items-center rounded-[6px] text-zinc-400 transition hover:bg-zinc-100 hover:text-zinc-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/40"
        >
          <Pencil aria-hidden="true" className="size-3.5" />
        </button>
      ) : null}
    </div>
  );
}

/**
 * Assigning a worker and setting their cost, as its own focused modal — a
 * complete redesign (owner-directed, confirmed directly 2026-10-15: "the
 * design is too flat redesign the whole page from scratch... dont use the
 * existing structure at all") replacing the old inline dropdown-plus-input
 * row. Worker rows read like a picker, not a bare `<select>`: an avatar
 * initial, their rate for this service if one exists, and a clear selected
 * state. Cost still auto-fills the instant a worker is picked and stays a
 * normal editable field — "anyone putting the item there should be able to
 * change the amount for it" (2026-10-08) — the redesign changes how this is
 * presented, not that underlying rule.
 */
function AssignWorkerModal({
  item,
  workers,
  onClose,
}: {
  item: OrderItemRow;
  workers: readonly OutsourcedWorkerOption[];
  onClose: () => void;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [workerId, setWorkerId] = useState(item.outsourcedWorker?.id ?? "");
  const [cost, setCost] = useState(item.workerCost ?? "");
  const [costCurrency, setCostCurrency] = useState(item.workerCostCurrency);
  // After assigning a new worker: how they were told (email sent? WhatsApp to send), 2026-11-11.
  const [delivery, setDelivery] = useState<AssignmentMessageOutcome | null>(null);

  const pick = (id: string) => {
    setWorkerId(id);
    if (!id) {
      setCost("");
      return;
    }
    const rate = workers.find((w) => w.id === id)?.rates.find((r) => r.serviceId === item.service.id);
    const auto = computeAssignmentCost(
      { metricType: item.service.metricType, targetCount: item.targetCount, startingCount: item.startingCount },
      rate ?? null,
    );
    setCost(auto?.cost ?? "");
    setCostCurrency(auto?.currency ?? "PKR");
  };

  const save = () => {
    startTransition(async () => {
      const result = await assignOrderItemWorkerAction({
        itemId: item.id,
        outsourcedWorkerId: workerId || null,
        cost: workerId ? cost : "",
        costCurrency,
      });
      if (result.ok) {
        toast.success(result.message);
        router.refresh();
        if (result.delivery) setDelivery(result.delivery);
        else onClose();
      } else {
        toast.error(result.error);
      }
    });
  };

  if (delivery) {
    return (
      <Modal open onClose={onClose} labelledBy="assignment-delivery-title" className={MODAL_SHELL}>
        <AssignmentDeliveryStep itemId={item.id} delivery={delivery} onDone={onClose} />
      </Modal>
    );
  }

  return (
    <Modal open onClose={onClose} labelledBy="assign-worker-title" className={MODAL_SHELL}>
      <div className="flex items-start gap-3 border-b border-zinc-100 px-6 py-5">
        <div className="flex size-9 shrink-0 items-center justify-center rounded-[8px] bg-indigo-50 text-indigo-600">
          <UserRound aria-hidden="true" className="size-[18px]" />
        </div>
        <div>
          <h2 id="assign-worker-title" className="text-[15px] font-semibold text-zinc-900">
            Assign worker
          </h2>
          <p className="mt-0.5 text-[13px] text-zinc-500">{item.service.name}</p>
        </div>
      </div>

      <div className="max-h-72 space-y-1 overflow-y-auto px-3 py-3">
        <button
          type="button"
          onClick={() => pick("")}
          className={cn(
            "flex w-full items-center gap-3 rounded-[8px] px-3 py-2.5 text-left transition-colors",
            workerId === "" ? "bg-indigo-50" : "hover:bg-zinc-50",
          )}
        >
          <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-zinc-100 text-zinc-400">
            <UserRound aria-hidden="true" className="size-4" />
          </span>
          <span className="flex-1 text-[13px] font-medium text-zinc-500">Unassigned</span>
          {workerId === "" ? <CheckCircle2 aria-hidden="true" className="size-4 text-indigo-600" /> : null}
        </button>

        {workers.filter((w) => w.rates.some((r) => r.serviceId === item.service.id)).map((worker) => {
          const rate = worker.rates.find((r) => r.serviceId === item.service.id);
          const selected = workerId === worker.id;
          return (
            <button
              key={worker.id}
              type="button"
              onClick={() => pick(worker.id)}
              className={cn(
                "flex w-full items-center gap-3 rounded-[8px] px-3 py-2.5 text-left transition-colors",
                selected ? "bg-indigo-50" : "hover:bg-zinc-50",
              )}
            >
              <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-[11px] font-semibold text-indigo-700">
                {initials(worker.name)}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13px] font-medium text-zinc-900">{worker.name}</span>
                <span className="block text-xs text-zinc-500">
                  {rate!.rate} {rate!.currency} per {item.service.metricType ? "unit" : "item"}
                </span>
                <span className="block text-xs text-zinc-500">
                  <WorkloadHint workload={worker.workload} metricType={item.service.metricType} />
                </span>
              </span>
              {selected ? <CheckCircle2 aria-hidden="true" className="size-4 shrink-0 text-indigo-600" /> : null}
            </button>
          );
        })}
      </div>

      {workerId ? (
        <div className="flex items-end gap-2 border-t border-zinc-100 px-6 py-4">
          <Field label="Cost" htmlFor="assign-cost" hint="Auto-filled from their rate — always editable.">
            <Input id="assign-cost" className={FIELD} inputMode="decimal" value={cost} onChange={(event) => setCost(event.target.value)} />
          </Field>
          <Select
            value={costCurrency}
            onChange={(event) => setCostCurrency(event.target.value)}
            className={cn(FIELD, "w-24")}
          >
            {CURRENCIES.map((code) => (
              <option key={code} value={code}>
                {code}
              </option>
            ))}
          </Select>
        </div>
      ) : null}

      <div className="flex justify-end gap-2 border-t border-zinc-100 px-6 py-4">
        <Button variant="secondary" className="rounded-[8px]" onClick={onClose} disabled={pending}>
          Cancel
        </Button>
        <Button variant="accent" className="rounded-[8px]" onClick={save} disabled={pending}>
          {pending ? "Saving…" : "Save assignment"}
        </Button>
      </div>
    </Modal>
  );
}

const amount = (n: number) => (Math.round(n * 100) / 100).toFixed(2);

/** What was done and what's left on an item, in its own unit. */
function splitOf(item: OrderItemRow) {
  const start = Math.max(0, item.startingCount ?? 0);
  const now = item.currentCount ?? start;
  const required = Math.max(0, (item.targetCount ?? 0) - start);
  const done = Math.min(required, Math.max(0, now - start));
  return { now, done, required, left: Math.max(0, (item.targetCount ?? 0) - now) };
}

/**
 * The team's view of a worker who can't continue (2026-11-11, owner request):
 * who, how far they got, why, and the two ways out: reassign what's left, or
 * keep it with them.
 */
function WithdrawBanner({
  item,
  canReassign,
  onReassign,
  onOpenUpdates,
}: {
  item: OrderItemRow;
  canReassign: boolean;
  onReassign: () => void;
  onOpenUpdates: () => void;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const request = item.withdrawRequest!;
  const unit = item.service.metricType ? SERVICE_METRIC_TYPE_LABELS[item.service.metricType].toLowerCase() : null;
  const { done, required, left } = splitOf(item);

  const keep = () => {
    startTransition(async () => {
      const result = await keepWithWorkerAction({ requestId: request.id, note: "" });
      if (result.ok) {
        toast.success(result.message);
        router.refresh();
      } else {
        toast.error(result.error);
      }
    });
  };

  return (
    <div className="mt-3 rounded-[12px] bg-red-50 px-4 py-3.5 ring-1 ring-inset ring-red-200">
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
        <Ban aria-hidden="true" className="size-4 text-red-600" />
        <span className="font-semibold text-red-900">{request.authorLabel} can&apos;t continue</span>
        {unit ? (
          <span className="text-[13px] tabular-nums text-red-800">
            · {numberFormat.format(done)} of {numberFormat.format(required)} {unit} done ·{" "}
            <span className="font-semibold">{numberFormat.format(left)} left</span>
          </span>
        ) : null}
      </p>
      {request.reason ? <p className="mt-1.5 whitespace-pre-wrap text-[13px] text-red-900/80">&ldquo;{request.reason}&rdquo;</p> : null}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {canReassign ? (
          <Button variant="accent" size="sm" className="rounded-[8px] max-sm:h-10 max-sm:flex-1" onClick={onReassign}>
            <UserRound aria-hidden="true" className="size-3.5" />
            Reassign what&apos;s left
          </Button>
        ) : null}
        {canReassign ? (
          <Button variant="secondary" size="sm" className="rounded-[8px] max-sm:h-10 max-sm:flex-1" onClick={keep} disabled={pending}>
            Keep with {request.authorLabel}
          </Button>
        ) : null}
        <button type="button" onClick={onOpenUpdates} className="text-[13px] font-medium text-red-800 hover:underline">
          Open updates
        </button>
      </div>
    </div>
  );
}

/**
 * Moves what's left to another worker (2026-11-11): pick who (with their
 * current load), their cost for the remainder (from their rate, editable),
 * and what the worker who stopped is paid for their part (suggested in
 *  proportion to what they did, editable). Saving marks the old item completed at what was delivered and
 * creates the new one in one step.
 */
function ReassignRemainderDialog({ item, workers, onClose }: { item: OrderItemRow; workers: readonly OutsourcedWorkerOption[]; onClose: () => void }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  // The split is by the count, so read YouTube's latest before showing it (2026-12-28).
  const [reading, setReading] = useState(item.stats !== null);
  const [latest, setLatest] = useState(item.currentCount);
  const { now, done, required, left } = splitOf({ ...item, currentCount: latest });
  const youtube = item.stats !== null;
  useEffect(() => {
    if (!youtube) return;
    let open = true;
    void refreshOrderItemStatsAction({ itemId: item.id })
      .then((result) => {
        if (open && result.ok && result.value !== null) setLatest(result.value);
      })
      .catch(() => undefined)
      .finally(() => {
        if (open) setReading(false);
      });
    return () => {
      open = false;
    };
  }, [item.id, youtube]);
  const unit = item.service.metricType ? SERVICE_METRIC_TYPE_LABELS[item.service.metricType].toLowerCase() : null;
  const candidates = workers.filter(
    (worker) => worker.id !== item.outsourcedWorker?.id && worker.rates.some((r) => r.serviceId === item.service.id),
  );
  const [workerId, setWorkerId] = useState("");
  // Null until typed over: both amounts follow the count as it is read.
  const [typedCost, setTypedCost] = useState<string | null>(null);
  const [typedCurrency, setTypedCurrency] = useState<string | null>(null);
  const [typedPrevious, setTypedPrevious] = useState<string | null>(null);
  const rate = workers.find((w) => w.id === workerId)?.rates.find((r) => r.serviceId === item.service.id);
  const auto = computeAssignmentCost({ metricType: item.service.metricType, targetCount: item.targetCount, startingCount: now }, rate ?? null);
  const cost = typedCost ?? auto?.cost ?? "";
  const costCurrency = typedCurrency ?? auto?.currency ?? item.workerCostCurrency;
  // Suggested: the original pay in proportion to what they delivered.
  const original = Number(item.workerCost ?? 0);
  const previousCost = typedPrevious ?? (required > 0 && original > 0 ? amount((original * done) / required) : "0.00");
  const nothingLeft = unit !== null && item.targetCount !== null && left === 0;
  const [error, setError] = useState<string | null>(null);
  const [delivery, setDelivery] = useState<{ itemId: string; outcome: AssignmentMessageOutcome } | null>(null);

  const pick = (id: string) => {
    setWorkerId(id);
    setTypedCost(null);
    setTypedCurrency(null);
  };

  const save = () => {
    setError(null);
    startTransition(async () => {
      const result = await reassignRemainderAction({
        itemId: item.id,
        requestId: item.withdrawRequest?.id,
        outsourcedWorkerId: workerId,
        cost,
        costCurrency,
        previousWorkerCost: previousCost,
      });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      toast.success(result.message);
      router.refresh();
      if (result.delivery) setDelivery({ itemId: result.newItemId, outcome: result.delivery });
      else onClose();
    });
  };

  if (delivery) {
    return (
      <Modal open onClose={onClose} labelledBy="assignment-delivery-title" className={MODAL_SHELL}>
        <AssignmentDeliveryStep itemId={delivery.itemId} delivery={delivery.outcome} onDone={onClose} />
      </Modal>
    );
  }

  return (
    <Modal open onClose={onClose} labelledBy="reassign-title" className={cn(MODAL_SHELL, "max-sm:mb-0 max-sm:mt-auto max-sm:max-w-none max-sm:rounded-b-none")}>
      <div className="border-b border-zinc-100 px-6 py-5">
        <h2 id="reassign-title" className="text-[15px] font-semibold text-zinc-900">
          {item.withdrawRequest ? "Reassign what's left" : "Stop and reassign rest"}
        </h2>
        <p className="mt-0.5 text-[13px] text-zinc-500">{item.service.name}</p>
        <p className="mt-2 text-[13px] text-zinc-600">
          {item.outsourcedWorker ? `${item.outsourcedWorker.name}'s item` : "The old item"}
          {unit && done > 0
            ? " is closed as done at what they delivered. What's left becomes a new item."
            : " is cancelled, and a new item goes to the new worker."}
        </p>
        {reading ? (
          <p role="status" className="mt-2 text-xs text-zinc-500">
            Reading the latest count from YouTube…
          </p>
        ) : null}
        {nothingLeft && !reading ? (
          <p role="status" className="mt-2 text-xs font-medium text-amber-700">
            The target is reached, so there is nothing to reassign. Mark it done instead.
          </p>
        ) : null}
        {unit ? (
          <dl className="mt-3 grid grid-cols-3 gap-2 rounded-[10px] bg-zinc-50 p-3 text-center ring-1 ring-inset ring-zinc-200/70">
            <div>
              <dt className="text-xs text-zinc-500">Done by {item.outsourcedWorker?.name ?? "them"}</dt>
              <dd className="font-semibold tabular-nums text-zinc-900">{numberFormat.format(done)}</dd>
            </div>
            <div>
              <dt className="text-xs text-zinc-500">Left to do</dt>
              <dd className="font-semibold tabular-nums text-amber-700">{numberFormat.format(left)}</dd>
            </div>
            <div>
              <dt className="text-xs text-zinc-500">Target</dt>
              <dd className="font-semibold tabular-nums text-zinc-900">{numberFormat.format(item.targetCount ?? 0)}</dd>
            </div>
          </dl>
        ) : null}
      </div>

      <div className="max-h-[40vh] space-y-1 overflow-y-auto px-3 py-3">
        <p className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-wide text-zinc-500">New worker</p>
        {candidates.length === 0 ? <p className="px-3 py-2 text-[13px] text-zinc-500">No other active workers.</p> : null}
        {candidates.map((worker) => {
          const rate = worker.rates.find((r) => r.serviceId === item.service.id);
          const selected = workerId === worker.id;
          return (
            <button
              key={worker.id}
              type="button"
              onClick={() => pick(worker.id)}
              className={cn("flex w-full items-center gap-3 rounded-[8px] px-3 py-2.5 text-left transition-colors", selected ? "bg-indigo-50" : "hover:bg-zinc-50")}
            >
              <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-[11px] font-semibold text-indigo-700">{initials(worker.name)}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13px] font-medium text-zinc-900">{worker.name}</span>
                <span className="block text-xs text-zinc-500">{rate ? `${rate.rate} ${rate.currency} per unit` : "No rate set"}</span>
                <span className="block text-xs text-zinc-500">
                  <WorkloadHint workload={worker.workload} metricType={item.service.metricType} />
                </span>
              </span>
              {selected ? <CheckCircle2 aria-hidden="true" className="size-4 shrink-0 text-indigo-600" /> : null}
            </button>
          );
        })}
      </div>

      <div className="space-y-3 border-t border-zinc-100 px-6 py-4">
        {workerId ? (
          <div className="flex items-end gap-2">
            <Field label={unit ? `Their cost for ${numberFormat.format(left)} ${unit}` : "Their cost"} htmlFor="reassign-cost" hint="From their rate. Always editable.">
              <Input id="reassign-cost" className={FIELD} inputMode="decimal" value={cost} onChange={(event) => setTypedCost(event.target.value)} />
            </Field>
            <Select value={costCurrency} onChange={(event) => setTypedCurrency(event.target.value)} className={cn(FIELD, "w-24")}>
              {CURRENCIES.map((code) => (
                <option key={code} value={code}>
                  {code}
                </option>
              ))}
            </Select>
          </div>
        ) : null}
        <Field
          label={`Pay ${item.outsourcedWorker?.name ?? "the previous worker"} for their part (${item.workerCostCurrency})`}
          htmlFor="reassign-previous-cost"
          hint={`Suggested from what they did${unit ? ` (${numberFormat.format(done)} of ${numberFormat.format(required)})` : ""}. Original: ${item.workerCost ?? "0"} ${item.workerCostCurrency}.`}
        >
          <Input id="reassign-previous-cost" className={FIELD} inputMode="decimal" value={previousCost} onChange={(event) => setTypedPrevious(event.target.value)} />
        </Field>
        {error ? (
          <p role="alert" className="text-[13px] text-red-600">
            {error}
          </p>
        ) : null}
      </div>

      <div className="flex justify-end gap-2 border-t border-zinc-100 px-6 py-4">
        <Button variant="secondary" className="rounded-[8px]" onClick={onClose} disabled={pending}>
          Cancel
        </Button>
        <Button variant="accent" className="rounded-[8px]" onClick={save} disabled={pending || reading || nothingLeft || !workerId}>
          {pending ? "Saving…" : "Reassign"}
        </Button>
      </div>
    </Modal>
  );
}

/**
 * Guided cancel flow for an item an outsourced worker had already started
 * (specification-adjacent, confirmed directly 2026-09-17): the admin records
 * what's actually owed — the full cost, a reduced amount for partial work,
 * or nothing — plus a required note explaining what happened. See
 * `cancelOrderItemWithAdjustedCost` in `src/lib/orders/service.ts`.
 */
function CancelWithAdjustmentDialog({ item, onClose }: { item: OrderItemRow; onClose: () => void }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [adjustedWorkerCost, setAdjustedWorkerCost] = useState(item.workerCost ?? "");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | undefined>();

  const submit = () => {
    startTransition(async () => {
      const result = await cancelOrderItemWithAdjustedCostAction({
        itemId: item.id,
        adjustedWorkerCost,
        note,
      });
      if (result.ok) {
        toast.success(result.message);
        onClose();
        router.refresh();
      } else {
        setError(result.error);
      }
    });
  };

  return (
    <Modal open onClose={onClose} labelledBy="cancel-item-dialog-title" className={MODAL_SHELL}>
      <div className="flex items-start gap-3 border-b border-zinc-100 px-6 py-5">
        <div className="flex size-9 shrink-0 items-center justify-center rounded-[8px] bg-red-50 text-red-600">
          <XCircle aria-hidden="true" className="size-[18px]" />
        </div>
        <div>
          <h2 id="cancel-item-dialog-title" className="text-[15px] font-semibold text-zinc-900">
            Cancel &ldquo;{item.service.name}&rdquo;
          </h2>
          <p className="mt-0.5 text-[13px] text-zinc-500">
            Assigned to {item.outsourcedWorker?.name}. If they had already done some of the work, adjust
            what&apos;s owed below.
          </p>
        </div>
      </div>

      <div className="space-y-4 px-6 py-5">
        <Field
          label="Amount owed to the worker"
          htmlFor="cancel-worker-cost"
          hint={`Original: ${item.workerCost ?? "0"} ${item.workerCostCurrency}. Leave unchanged if nothing was done.`}
        >
          <Input
            id="cancel-worker-cost"
            className={FIELD}
            inputMode="decimal"
            value={adjustedWorkerCost}
            onChange={(event) => setAdjustedWorkerCost(event.target.value)}
          />
        </Field>

        <Field label="Note" htmlFor="cancel-note" hint="Required — explain what happened.">
          <Textarea id="cancel-note" className={FIELD} rows={3} value={note} onChange={(event) => setNote(event.target.value)} />
        </Field>

        {error ? (
          <p role="alert" className="text-[13px] text-red-600">
            {error}
          </p>
        ) : null}
      </div>

      <div className="flex justify-end gap-2 border-t border-zinc-100 px-6 py-4">
        <Button variant="secondary" className="rounded-[8px]" onClick={onClose} disabled={pending}>
          Back
        </Button>
        <Button variant="dangerGhost" onClick={submit} disabled={pending || !note.trim()}>
          {pending ? "Cancelling…" : "Cancel item"}
        </Button>
      </div>
    </Modal>
  );
}

/** Worker pay already paid (2026-11-18): it no longer counts in their earnings. */
function PaidBadge() {
  return (
    <span className="ml-1.5 inline-flex items-center gap-1 rounded-full bg-emerald-50 px-1.5 py-0.5 align-middle text-[11px] font-medium text-emerald-700 ring-1 ring-inset ring-emerald-200">
      <CheckCircle2 aria-hidden="true" className="size-3" />
      Paid
    </span>
  );
}


/** Whole percent delivered since the item started; 100 when nothing is required. */
function doneProgressPercent(item: { startingCount: number | null; currentCount: number | null; targetCount: number | null }): number {
  const start = Math.max(0, item.startingCount ?? 0);
  const required = Math.max(0, (item.targetCount ?? 0) - start);
  return required > 0 ? Math.min(100, Math.round((Math.max(0, (item.currentCount ?? start) - start) / required) * 100)) : 100;
}
