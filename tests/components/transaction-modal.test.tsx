import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { TransactionModal } from "@/components/transactions/TransactionModal";

describe("TransactionModal component", () => {
  const accounts = [
    {
      id: "acc-1",
      user_id: "u1",
      name: "BCA Checking",
      type: "checking" as const,
      opening_balance: 10_000_000,
      is_liquid: 1,
      is_archived: 0,
      created_at: "2026-01-01T00:00:00Z",
      current_balance: 10_000_000,
      transaction_count: 1,
    },
    {
      id: "acc-2",
      user_id: "u1",
      name: "Bibit Savings",
      type: "savings" as const,
      opening_balance: 5_000_000,
      is_liquid: 1,
      is_archived: 0,
      created_at: "2026-01-01T00:00:00Z",
      current_balance: 5_000_000,
      transaction_count: 1,
    },
  ];

  const categories = [
    {
      id: "cat-exp",
      user_id: "u1",
      name: "Groceries",
      kind: "expense" as const,
      color: "#4D8B55",
      icon: "shopping-basket",
    },
    {
      id: "cat-tr",
      user_id: "u1",
      name: "Account Transfer",
      kind: "transfer" as const,
      color: "#556861",
      icon: "arrow-left-right",
    },
  ];

  it("validates required destination account on transfers and submits valid payload", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ transaction: { id: "tx-1" } }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const onClose = vi.fn();
    const onSaved = vi.fn();

    render(
      <TransactionModal
        open={true}
        onClose={onClose}
        accounts={accounts}
        categories={categories}
        currency="IDR"
        onSaved={onSaved}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: /^transfer$/i }));
    fireEvent.change(screen.getByLabelText(/To account/i), { target: { value: "" } });
    fireEvent.change(screen.getByLabelText(/Amount/i), { target: { value: "500000" } });
    fireEvent.change(screen.getByLabelText(/Merchant or description/i), {
      target: { value: "Savings transfer" },
    });

    fireEvent.click(screen.getByRole("button", { name: /Save transaction/i }));
    expect(
      await screen.findByText(/Select a destination account for the transfer/i)
    ).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText(/To account/i), { target: { value: "acc-2" } });
    fireEvent.click(screen.getByRole("button", { name: /Save transaction/i }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    expect(onSaved).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);

    vi.unstubAllGlobals();
  });
});
